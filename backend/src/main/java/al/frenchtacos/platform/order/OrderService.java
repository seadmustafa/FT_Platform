package al.frenchtacos.platform.order;

import al.frenchtacos.platform.auth.Permission;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.catalog.Catalog;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.customer.CustomerUser;
import al.frenchtacos.platform.loyalty.Coupons;
import al.frenchtacos.platform.order.OrderModel.*;
import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** I vetmi vend ku krijohen dhe lëvizin porositë, për çdo kanal. */
@Service
public class OrderService {
    /** Kanalet ku stafi e pranon porosinë para se të hyjë në kuzhinë. */
    private static final Set<Channel> NEEDS_ACCEPTANCE = EnumSet.of(Channel.APP, Channel.WHATSAPP);
    private final JdbcClient db;
    private final Json json;
    private final Orders orders;
    private final Catalog catalog;
    private final Coupons coupons;
    private final Branches branches;
    private final Settings settings;
    private final Audit audit;
    private final BusinessTime time;
    private final ApplicationEventPublisher events;
    private final DeliveryLoad load;

    OrderService(JdbcClient db, Json json, Orders orders, Catalog catalog, Coupons coupons, Branches branches, Settings settings, Audit audit, BusinessTime time, ApplicationEventPublisher events, DeliveryLoad load) {
        this.db = db;
        this.json = json;
        this.orders = orders;
        this.catalog = catalog;
        this.coupons = coupons;
        this.branches = branches;
        this.settings = settings;
        this.audit = audit;
        this.time = time;
        this.events = events;
        this.load = load;
    }

    /** Publikohet brenda transaksionit sa herë ndryshon gjendja e një porosie. */
    public record StatusChanged(Order order, Status from) {}

    /** Shuma e shportës para se të dërgohet. */
    public record Quote(List<PricedLine> lines, int subtotal, int discount, int deliveryFee, int total) {}

    @Transactional
    public Quote quote(OrderInput in, Long customerId) {
        Catalog.Menu menu = catalog.menu(in.branchId());
        List<PricedLine> lines = Pricing.price(menu, in.lines());
        int subtotal = lines.stream().mapToInt(PricedLine::total).sum();
        int discount = in.couponId() == null ? 0 : coupons.discount(in.couponId(), customerId, lines, menu);
        int fee = in.fulfilment() == Fulfilment.DELIVERY ? settings.integer("delivery.fee") : 0;
        return new Quote(lines, subtotal, discount, fee, subtotal - discount + fee);
    }

    public Order place(OrderInput in, StaffUser by) {
        return place(in, by, null);
    }

    @Transactional
    public Order place(OrderInput in, StaffUser by, CustomerUser customer) {
        UUID id = in.id() == null ? UUID.randomUUID() : in.id();
        // E njëjta porosi e dërguar dy herë (rrjet i dobët) kthen porosinë e parë.
        db.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))").param(id.toString()).query(rs -> {});
        Optional<Order> existing = orders.find(id);
        if (existing.isPresent()) {
            if (existing.get().branchId() != in.branchId()) throw ApiException.conflict("already_exists");
            return existing.get();
        }
        if (in.fulfilment() == Fulfilment.DELIVERY && (in.address() == null || in.customerPhone() == null || in.customerPhone().isBlank())) {
            throw ApiException.bad("delivery_details_required");
        }
        Instant now = time.now();
        Branches.Branch branch = branches.get(in.branchId());
        if (!branch.active()) throw ApiException.bad("branch_closed");
        if (customer != null) requireOrderable(branch, in, now);

        Quote quote = quote(in, customer == null ? null : customer.id());
        int total = quote.total;
        if (in.cashTendered() != null && in.cashTendered() < total) throw ApiException.bad("cash_too_low", Map.of("total", total));

        Status status = NEEDS_ACCEPTANCE.contains(in.channel()) ? Status.PENDING : Status.PREPARING;
        int number = nextNumber(in.branchId(), in.channel());
        db.sql("""
                insert into orders (id, branch_id, number, business_day, channel, fulfilment, status, customer_name, customer_phone, address, note,
                  subtotal, discount, delivery_fee, total, payment_method, cash_tendered, created_by, customer_id, scheduled_for, created_at, accepted_at)
                values (:id, :branch, :number, :day, :channel, :fulfilment, :status, :name, :phone, cast(:address as jsonb), :note,
                  :subtotal, :discount, :fee, :total, :payment, :tendered, :by, :customer, cast(:scheduled as timestamptz), :now, cast(:accepted as timestamptz))""")
            .param("id", id).param("branch", in.branchId()).param("number", number).param("day", BusinessTime.dayOf(now)).param("channel", in.channel().name())
            .param("fulfilment", in.fulfilment().name()).param("status", status.name()).param("name", in.customerName()).param("phone", in.customerPhone())
            .param("address", json.write(in.address())).param("note", in.note()).param("subtotal", quote.subtotal).param("discount", quote.discount).param("fee", quote.deliveryFee).param("total", total)
            .param("payment", (in.paymentMethod() == null ? Payment.CASH : in.paymentMethod()).name()).param("tendered", in.cashTendered())
            .param("by", by == null ? null : by.id()).param("customer", customer == null ? null : customer.id()).param("scheduled", Orders.ts(in.scheduledFor()))
            .param("now", Orders.ts(now)).param("accepted", status == Status.PENDING ? null : Orders.ts(now)).update();
        if (in.couponId() != null) coupons.use(in.couponId(), id);
        saveLines(id, quote.lines);
        return changed(id, null, status, by, Map.of());
    }

    private void saveLines(UUID id, List<PricedLine> lines) {
        int line = 1;
        for (PricedLine l : lines) {
            db.sql("insert into order_item (order_id, line, product_id, name, quantity, unit_price, vat_rate, options, note) values (?, ?, ?, cast(? as jsonb), ?, ?, ?, cast(? as jsonb), ?)")
                .params(id, line++, l.productId(), json.write(l.name()), l.quantity(), l.unitPrice(), l.vatRate(), json.write(l.options()), l.note()).update();
        }
    }

    /** Regjistron një shitje që arka e ka mbyllur tashmë. Numri, ora dhe çmimet janë ato të kuponit që mori klienti. */
    @Transactional
    public Order record(UUID id, long branchId, long deviceId, int number, Fulfilment fulfilment, List<SoldLine> lines, String customerName, String note, Payment method, Integer tendered, Instant at, boolean offline, StaffUser by) {
        if (fulfilment == Fulfilment.DELIVERY) throw ApiException.bad("delivery_details_required");
        List<PricedLine> sold = lines.stream().map(this::sold).toList();
        int total = sold.stream().mapToInt(PricedLine::total).sum();
        db.sql("""
                insert into orders (id, branch_id, number, business_day, channel, fulfilment, status, customer_name, note, subtotal, total, payment_method, cash_tendered, created_by, device_id, offline, created_at, accepted_at)
                values (?, ?, ?, ?, 'COUNTER', ?, 'PREPARING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""")
            .params(id, branchId, number, BusinessTime.dayOf(at), fulfilment.name(), customerName, note, total, total, method.name(), tendered, by.id(), deviceId, offline, Orders.ts(at), Orders.ts(at)).update();
        saveLines(id, sold);
        return changed(id, null, Status.PREPARING, by, offline ? Map.of("offline", true) : Map.of());
    }

    private PricedLine sold(SoldLine line) {
        List<ChosenOption> options = db.sql("select i.*, g.code as group_code, g.kind from option_item i join option_group g on g.id = i.group_id where i.id = any(?) order by g.id, i.position").param(line.optionIds().toArray(Long[]::new))
            .query((rs, i) -> new ChosenOption(rs.getLong("id"), rs.getString("group_code"), rs.getString("kind"), json.text(rs, "name"), rs.getInt("price"))).list();
        return db.sql("select id, name, vat_rate from product where id = ?").param(line.productId())
            .query((rs, i) -> new PricedLine(rs.getLong("id"), json.text(rs, "name"), line.quantity(), line.unitPrice(), rs.getDouble("vat_rate"), options, line.note() == null || line.note().isBlank() ? null : line.note().trim()))
            .optional().orElseThrow(() -> ApiException.bad("product_not_on_menu", Map.of("productId", line.productId())));
    }

    /** Sa do të kushtonin të njëjtat rreshta me menunë e tanishme; -1 kur diçka nuk shitet më. */
    public int menuTotal(long branchId, List<SoldLine> lines) {
        try {
            return Pricing.price(catalog.menu(branchId), lines.stream().map(l -> new LineInput(l.productId(), l.quantity(), l.optionIds(), l.note())).toList()).stream().mapToInt(PricedLine::total).sum();
        } catch (ApiException e) {
            return -1;
        }
    }

    /** Hedh gabim kur filiali, ora ose adresa nuk lejojnë një porosi nga klienti. Nuk ndryshon asgjë. */
    public void check(OrderInput in) {
        requireOrderable(branches.get(in.branchId()), in, time.now());
    }

    /** Klienti porosit vetëm kur filiali është hapur, ose për një orë kur do të jetë hapur, dhe brenda zonës së dërgesës. */
    private void requireOrderable(Branches.Branch branch, OrderInput in, Instant now) {
        if (!branch.active() || !branch.onlineOrdering()) throw ApiException.bad("branch_closed");
        Instant at = in.scheduledFor() == null ? now : in.scheduledFor();
        if (in.scheduledFor() != null && (at.isBefore(now.plus(Duration.ofMinutes(20))) || at.isAfter(now.plus(Duration.ofDays(2))))) throw ApiException.bad("time_not_available");
        if (!Branches.opening(branch, at).open()) throw ApiException.bad("branch_closed");
        Address a = in.address();
        if (in.fulfilment() == Fulfilment.DELIVERY && a.lat() != null && a.lng() != null && branch.lat() != null
            && Branches.distanceKm(branch, a.lat(), a.lng()) > settings.get("delivery.radiusKm", Double.class)) throw ApiException.bad("address_too_far");
        if (in.fulfilment() == Fulfilment.DELIVERY && in.scheduledFor() == null && load.minutes() > settings.integer("delivery.maxMinutes")) throw ApiException.bad("couriers_busy");
    }

    /**
     * Numrat 1-59 janë për arkën, 60-99 për porositë nga larg. Kështu arka mund të japë numra edhe pa internet,
     * pa u përplasur me porositë që vijnë ndërkohë nga aplikacioni ose WhatsApp.
     */
    private int nextNumber(long branchId, Channel channel) {
        boolean counter = channel == Channel.COUNTER;
        int from = counter ? 1 : 60;
        int to = counter ? 59 : 99;
        int number = db.sql("""
                insert into order_counter values (:branch, :band, :from)
                on conflict (branch_id, band) do update set last_number = case when order_counter.last_number >= :to then :from else order_counter.last_number + 1 end
                returning last_number""")
            .param("branch", branchId).param("band", counter ? "COUNTER" : "REMOTE").param("from", from).param("to", to).query(Integer.class).single();
        Set<Integer> busy = Set.copyOf(db.sql("select distinct number from orders where branch_id = ? and status in ('PENDING','PREPARING','READY','OUT_FOR_DELIVERY') and created_at > now() - interval '1 day'")
            .param(branchId).query(Integer.class).list());
        int free = number;
        for (int i = 0; i <= to - from && busy.contains(free); i++) free = free >= to ? from : free + 1;
        if (free != number) {
            db.sql("update order_counter set last_number = ? where branch_id = ? and band = ?").params(free, branchId, counter ? "COUNTER" : "REMOTE").update();
        }
        return free;
    }

    @Transactional
    public Order accept(UUID id, int minutes, StaffUser by) {
        Order order = lock(id, by);
        require(order, Status.PENDING);
        Instant now = time.now();
        db.sql("update orders set status = 'PREPARING', accepted_at = ?, promised_at = ? where id = ?")
            .params(Orders.ts(now), Orders.ts(order.scheduledFor() != null ? order.scheduledFor() : now.plus(Duration.ofMinutes(minutes))), id).update();
        return changed(id, order.status(), Status.PREPARING, by, Map.of("minutes", minutes));
    }

    @Transactional
    public Order reject(UUID id, String reason, StaffUser by) {
        Order order = lock(id, by);
        require(order, Status.PENDING);
        db.sql("update orders set status = 'REJECTED', reject_reason = ? where id = ?").params(reason, id).update();
        audit.record("order.rejected", String.valueOf(order.number()), order.branchId(), by == null ? null : by.id(), null, null, Map.of("reason", reason, "total", order.total()));
        return changed(id, order.status(), Status.REJECTED, by, Map.of("reason", reason));
    }

    @Transactional
    public Order ready(UUID id, StaffUser by) {
        Order order = lock(id, by);
        require(order, Status.PREPARING);
        db.sql("update orders set status = 'READY', ready_at = :now, called_at = :now where id = :id").param("now", Orders.ts(time.now())).param("id", id).update();
        return changed(id, order.status(), Status.READY, by, Map.of());
    }

    /** Thërret numrin edhe një herë në ekranin e sallës. */
    @Transactional
    public Order call(UUID id, StaffUser by) {
        require(lock(id, by), Status.READY);
        db.sql("update orders set called_at = ? where id = ?").params(Orders.ts(time.now()), id).update();
        return orders.get(id);
    }

    /** Porosia doli nga filiali me motoristin. */
    @Transactional
    public Order leave(UUID id, StaffUser courier) {
        Order order = lock(id, null);
        require(order, Status.READY);
        db.sql("update orders set status = 'OUT_FOR_DELIVERY' where id = ?").param(id).update();
        return changed(id, order.status(), Status.OUT_FOR_DELIVERY, courier, Map.of());
    }

    @Transactional
    public Order complete(UUID id, StaffUser by) {
        Order order = lock(id, by);
        require(order, Status.READY, Status.OUT_FOR_DELIVERY);
        db.sql("update orders set status = 'COMPLETED', completed_at = ? where id = ?").params(Orders.ts(time.now()), id).update();
        return changed(id, order.status(), Status.COMPLETED, by, Map.of());
    }

    public record CancelInput(CancelReason reason, String note, FoodFate foodFate) {}

    /** Anulimi mban porosinë, shton një dokument korrigjues dhe emrat e atij që kërkoi e atij që miratoi. */
    @Transactional
    public Order cancel(UUID id, CancelInput in, StaffUser requester, StaffUser approver) {
        Order order = lock(id, requester);
        if (order.status() == Status.CANCELLED || order.status() == Status.REJECTED) throw ApiException.conflict("order_closed");
        if (!approver.can(Permission.APPROVE_CANCEL) || !approver.sees(order.branchId())) throw ApiException.forbidden("approver_not_allowed");
        boolean twoPeople = settings.flag("cancel.alwaysTwoPeople") || order.total() > settings.integer("cancel.secondPersonOver");
        if (twoPeople && approver.id() == requester.id()) throw ApiException.bad("second_person_required");

        String document = order.number() + "-K";
        db.sql("insert into order_cancellation (order_id, document_no, reason, note, food_fate, refund, requested_by, approved_by, at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .params(id, document, in.reason.name(), in.note, in.foodFate.name(), order.total(), requester.id(), approver.id(), Orders.ts(time.now())).update();
        db.sql("update orders set status = 'CANCELLED' where id = ?").param(id).update();
        audit.record("order.cancelled", String.valueOf(order.number()), order.branchId(), requester.id(), approver.id(),
            Map.of("total", order.total(), "status", order.status()), Map.of("total", 0, "document", document, "reason", in.reason));
        return changed(id, order.status(), Status.CANCELLED, requester, Map.of("reason", in.reason, "document", document));
    }

    public Order lock(UUID id, StaffUser by) {
        db.sql("select 1 from orders where id = ? for update").param(id).query(Integer.class).optional().orElseThrow(ApiException::notFound);
        Order order = orders.get(id);
        if (by != null) by.requireBranch(order.branchId());
        return order;
    }

    public static void require(Order order, Status... allowed) {
        if (!List.of(allowed).contains(order.status())) {
            throw new ApiException(org.springframework.http.HttpStatus.CONFLICT, "wrong_status", Map.of("status", order.status()));
        }
    }

    /** Shënon kalimin në historik dhe njofton pjesët e tjera. Thirret pas çdo ndryshimi të gjendjes. */
    public Order changed(UUID id, Status from, Status to, StaffUser by, Map<String, ?> detail) {
        db.sql("insert into order_event (order_id, from_status, to_status, staff_id, detail, at) values (?, ?, ?, ?, cast(? as jsonb), ?)")
            .params(id, from == null ? null : from.name(), to.name(), by == null ? null : by.id(), json.write(detail), Orders.ts(time.now())).update();
        Order order = orders.get(id);
        events.publishEvent(new StatusChanged(order, from));
        return order;
    }
}
