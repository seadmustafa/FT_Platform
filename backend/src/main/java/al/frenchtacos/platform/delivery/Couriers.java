package al.frenchtacos.platform.delivery;

import static al.frenchtacos.platform.common.BusinessTime.db;

import al.frenchtacos.platform.alert.Alerts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.branch.Branches.Branch;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Photos.Photo;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.delivery.Deliveries.Delivery;
import al.frenchtacos.platform.delivery.Deliveries.Shift;
import al.frenchtacos.platform.delivery.Deliveries.State;
import al.frenchtacos.platform.fiscal.Fiscal;
import al.frenchtacos.platform.order.OrderModel.*;
import al.frenchtacos.platform.order.OrderService;
import al.frenchtacos.platform.order.Orders;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Puna e motoristit: turni, hapat e çdo dërgese dhe paratë që ka me vete. */
@Service
public class Couriers {
    private final JdbcClient db;
    private final Deliveries deliveries;
    private final Dispatch dispatch;
    private final OrderService service;
    private final Orders orders;
    private final Branches branches;
    private final Fiscal fiscal;
    private final Settings settings;
    private final Alerts alerts;
    private final Audit audit;
    private final AbsentCustomer absent;
    private final al.frenchtacos.platform.pos.Shifts tills;
    private final BusinessTime time;

    Couriers(JdbcClient db, Deliveries deliveries, Dispatch dispatch, OrderService service, Orders orders, Branches branches, Fiscal fiscal, Settings settings, Alerts alerts, Audit audit, AbsentCustomer absent,
             al.frenchtacos.platform.pos.Shifts tills, BusinessTime time) {
        this.db = db;
        this.deliveries = deliveries;
        this.dispatch = dispatch;
        this.service = service;
        this.orders = orders;
        this.branches = branches;
        this.fiscal = fiscal;
        this.settings = settings;
        this.alerts = alerts;
        this.audit = audit;
        this.absent = absent;
        this.tills = tills;
        this.time = time;
    }

    public enum Step { PICKED_UP, LEFT, NO_ANSWER, DELIVERED, RETURNING, RETURNED }
    public record StepInput(@NotNull UUID id, @NotNull UUID orderId, @NotNull Step step, @NotNull Instant at) {}

    // ---------- turni ----------

    @Transactional
    public void start(UUID id, int openingFloat, StaffUser by) {
        deliveries.lock();
        if (deliveries.shift(by.id()).isPresent()) return;
        Instant now = time.now();
        if (db.sql("insert into courier_shift (id, courier_id, opening_float, seen_at, opened_at) values (?, ?, ?, ?, ?) on conflict (id) do nothing").params(id, by.id(), openingFloat, db(now), db(now)).update() > 0) {
            audit.record("courier.started", by.displayName(), null, by.id(), null, null, Map.of("float", openingFloat));
        }
    }

    /** Pushimi: turni mbetet hapur, por nuk vijnë oferta. */
    @Transactional
    public void available(boolean on, StaffUser by) {
        deliveries.lock();
        Shift shift = mine(by);
        db.sql("update courier_shift set available = ?, seen_at = ? where id = ?").params(on, db(time.now()), shift.id()).update();
        if (!on) decline(by.id());
    }

    private void decline(long courierId) {
        db.sql("update delivery_offer set answer = 'DECLINED', answered_at = ? where courier_id = ? and answer is null").params(db(time.now()), courierId).update();
    }

    public void location(double lat, double lng, StaffUser by) {
        db.sql("update courier_shift set lat = ?, lng = ?, seen_at = ? where courier_id = ? and closed_at is null").params(lat, lng, db(time.now()), by.id()).update();
    }

    @Transactional
    public void finish(StaffUser by) {
        deliveries.lock();
        Shift shift = mine(by);
        if (!deliveries.ofCourier(by.id()).isEmpty()) throw ApiException.conflict("deliveries_open");
        if (!deliveries.owed(shift.id()).isEmpty()) throw ApiException.conflict("cash_not_handed_over");
        close(shift, 0, null, by);
    }

    /** Kur telefoni humbi ose paratë nuk dalin: përgjegjësi e mbyll turnin, dërgesat kthehen në radhë dhe mungesa mbetet e shkruar. */
    @Transactional
    public void finishFor(UUID shiftId, String note, StaffUser by) {
        deliveries.lock();
        Shift shift = deliveries.shifts().stream().filter(s -> s.id().equals(shiftId)).findFirst().orElseThrow(ApiException::notFound);
        Map<Long, Integer> owed = deliveries.owed(shiftId);
        List<Delivery> open = deliveries.ofCourier(shift.courierId());
        owed.keySet().forEach(by::requireBranch);
        open.forEach(d -> by.requireBranch(d.branchId()));
        for (Delivery d : open) {
            if (d.state() == State.ASSIGNED || d.state() == State.PICKED_UP) dispatch.release(d.orderId());
            else db.sql("update delivery set state = 'RETURNED', returned_at = ? where order_id = ?").params(db(time.now()), d.orderId()).update();
        }
        int missing = owed.values().stream().mapToInt(Integer::intValue).sum();
        close(shift, missing, note, by);
        owed.forEach((branch, amount) -> alerts.raise("courier:" + shiftId + ":" + branch, Alerts.Kind.COURIER_CASH, branch, Map.of("difference", -amount, "person", shift.name())));
    }

    private void close(Shift shift, int missing, String note, StaffUser by) {
        decline(shift.courierId());
        db.sql("update courier_shift set closed_at = ?, closed_by = ?, missing = ?, note = ?, lat = null, lng = null, available = false where id = ?").params(db(time.now()), by.id(), missing, note, shift.id()).update();
        audit.record("courier.finished", shift.name(), null, by.id(), null, null, missing == 0 ? Map.of() : Map.of("difference", -missing, "note", note == null ? "" : note));
    }

    private Shift mine(StaffUser by) {
        return deliveries.shift(by.id()).orElseThrow(() -> ApiException.conflict("courier_off_duty"));
    }

    // ---------- hapat e dërgesës ----------

    /**
     * Hapat vijnë me orën e telefonit dhe ndonjëherë me vonesë, sepse puna vazhdon edhe pa sinjal. I njëjti hap mund të vijë dy herë.
     * Një hap që nuk përshtatet më ruhet prapë, që të mos humbasë çfarë ndodhi te dera.
     */
    @Transactional
    public void step(StepInput in, StaffUser by) {
        Order order = service.lock(in.orderId, null);
        deliveries.lock();
        if (db.sql("select exists (select 1 from delivery_event where id = ?)").param(in.id).query(Boolean.class).single()) return;
        Delivery d = deliveries.find(in.orderId).orElseThrow(ApiException::notFound);
        boolean mine = d.courierId() != null && d.courierId() == by.id();
        if (!mine && !db.sql("select exists (select 1 from delivery_offer where order_id = ? and courier_id = ? and answer = 'ACCEPTED')").params(in.orderId, by.id()).query(Boolean.class).single()) throw ApiException.forbidden("not_your_delivery");
        Instant now = time.now();
        Instant at = in.at.isAfter(now) || in.at.isBefore(now.minus(Duration.ofDays(2))) ? now : in.at;
        boolean done = mine && switch (in.step) {
            case PICKED_UP -> pickUp(d, order, at, by);
            case LEFT -> leave(d, order, at, by);
            case NO_ANSWER -> noAnswer(d, order, at);
            case DELIVERED -> deliver(d, order, at, by);
            case RETURNING -> turnBack(d, at);
            case RETURNED -> comeBack(d, order, at, by);
        };
        db.sql("insert into delivery_event (id, order_id, courier_id, kind, at, received_at, ignored) values (?, ?, ?, ?, ?, ?, ?)").params(in.id, in.orderId, by.id(), in.step.name(), db(at), db(now), !done).update();
        // Paratë mund të jenë marrë për një porosi që sistemi nuk e quan më të dorëzueshme. Këtë e sqaron një njeri.
        if (!done && in.step == Step.DELIVERED && d.state() != State.DELIVERED) {
            alerts.raise("problem:" + order.id(), Alerts.Kind.DELIVERY_PROBLEM, order.branchId(), Map.of("number", order.number(), "person", by.displayName(), "total", order.total()));
        }
    }

    private boolean pickUp(Delivery d, Order order, Instant at, StaffUser by) {
        if (d.state() != State.ASSIGNED || order.status() == Status.CANCELLED) return false;
        // Motoristi e ka në dorë, pra është gati, edhe nëse kuzhina harroi ta shënojë.
        if (order.status() == Status.PREPARING) service.ready(order.id(), null);
        db.sql("update delivery set state = 'PICKED_UP', picked_up_at = ? where order_id = ?").params(db(at), order.id()).update();
        return true;
    }

    private boolean leave(Delivery d, Order order, Instant at, StaffUser by) {
        if (d.state() == State.ASSIGNED && !pickUp(d, order, at, by)) return false;
        if (d.state() != State.ASSIGNED && d.state() != State.PICKED_UP) return false;
        db.sql("update delivery set state = 'ON_THE_WAY', left_at = ? where order_id = ?").params(db(at), order.id()).update();
        if (orders.get(order.id()).status() == Status.READY) service.leave(order.id(), by);
        return true;
    }

    private boolean noAnswer(Delivery d, Order order, Instant at) {
        if (d.state() != State.ON_THE_WAY) return false;
        if (d.noAnswerAt() == null) db.sql("update delivery set no_answer_at = ?, no_answer_via = ? where order_id = ?").params(db(at), absent.tell(order), order.id()).update();
        return true;
    }

    private boolean deliver(Delivery d, Order order, Instant at, StaffUser by) {
        if (order.status() == Status.CANCELLED || d.state() == State.DELIVERED || d.state() == State.RETURNED) return false;
        if (d.leftAt() == null) leave(d, order, at, by);
        if (order.paidAt() == null) {
            db.sql("insert into payment (id, order_id, method, amount, staff_id, courier_shift_id, at) values (?, ?, 'CASH', ?, ?, ?, ?)").params(UUID.randomUUID(), order.id(), order.total(), by.id(), d.shiftId(), db(at)).update();
            db.sql("update orders set paid_at = ?, payment_method = 'CASH' where id = ?").params(db(at), order.id()).update();
            fiscal.delivered(orders.get(order.id()));
        }
        db.sql("update delivery set state = 'DELIVERED', delivered_at = ? where order_id = ?").params(db(at), order.id()).update();
        if (orders.get(order.id()).status() != Status.COMPLETED) service.complete(order.id(), null);
        return true;
    }

    private boolean turnBack(Delivery d, Instant at) {
        if (d.state() == State.RETURNING) return true;
        if (d.state() != State.ON_THE_WAY) return false;
        if (d.noAnswerAt() == null || at.isBefore(d.noAnswerAt().plus(Duration.ofMinutes(settings.integer("delivery.waitMinutes"))))) throw ApiException.conflict("wait_for_customer");
        db.sql("update delivery set state = 'RETURNING' where order_id = ?").param(d.orderId()).update();
        return true;
    }

    private boolean comeBack(Delivery d, Order order, Instant at, StaffUser by) {
        if (d.state() != State.RETURNING) return false;
        boolean cancelled = order.status() == Status.CANCELLED;
        db.sql("update delivery set state = ?, returned_at = ? where order_id = ?").params(cancelled ? "CANCELLED" : "RETURNED", db(at), order.id()).update();
        if (!cancelled) alerts.raise("returned:" + order.id() + ":" + at.getEpochSecond(), Alerts.Kind.DELIVERY_RETURNED, order.branchId(), Map.of("number", order.number(), "person", by.displayName()));
        return true;
    }

    @Transactional
    public void photo(UUID orderId, byte[] data, StaffUser by) {
        Photo photo = Photo.of(data);
        if (deliveries.find(orderId).filter(d -> d.courierId() != null && d.courierId() == by.id()).isEmpty()) throw ApiException.forbidden("not_your_delivery");
        db.sql("insert into delivery_photo (order_id, type, data, at) values (?, ?, ?, ?) on conflict (order_id) do update set type = excluded.type, data = excluded.data, at = excluded.at").params(orderId, photo.type(), photo.data(), db(time.now())).update();
    }

    // ---------- paratë ----------

    /** Motoristi jep zarfin e një filiali. Paratë kalojnë te arka vetëm kur dikush i filialit i merr. */
    @Transactional
    public void handOver(UUID id, long branchId, StaffUser by) {
        deliveries.lock();
        Shift shift = mine(by);
        int amount = deliveries.owed(shift.id()).getOrDefault(branchId, 0);
        if (db.sql("select exists (select 1 from cash_handover where id = ? or shift_id = ? and branch_id = ? and received_at is null)").params(id, shift.id(), branchId).query(Boolean.class).single()) return;
        if (amount <= 0) throw ApiException.conflict("nothing_to_hand_over");
        db.sql("insert into cash_handover (id, shift_id, branch_id, amount, at) values (?, ?, ?, ?, ?)").params(id, shift.id(), branchId, amount, db(time.now())).update();
    }

    public record Handover(UUID id, long branchId, String branch, String courier, int amount, Instant at, String receivedBy, Instant receivedAt, Integer received) {}

    /** Shuma që u numërua hyn në sirtarin e arkës; çfarë mungon mbetet te motoristi. */
    @Transactional
    public void receive(UUID id, int counted, StaffUser by) {
        deliveries.lock();
        Handover h = handovers(null).stream().filter(x -> x.id.equals(id)).findFirst().orElseThrow(ApiException::notFound);
        by.requireBranch(h.branchId);
        if (h.receivedAt != null) return;
        if (counted > h.amount) throw ApiException.bad("more_than_owed", Map.of("total", h.amount));
        if (counted > 0) tills.entryFromPanel(h.branchId, UUID.randomUUID(), al.frenchtacos.platform.pos.Shifts.EntryKind.ADD, counted, h.courier, by);
        db.sql("update cash_handover set received_by = ?, received_at = ?, received = ? where id = ?").params(by.id(), db(time.now()), counted, id).update();
        audit.record("courier.cash", h.courier, h.branchId, by.id(), null, null, counted == h.amount ? Map.of("amount", counted) : Map.of("amount", counted, "difference", counted - h.amount));
        if (counted != h.amount) alerts.raise("handover:" + id, Alerts.Kind.COURIER_CASH, h.branchId, Map.of("difference", counted - h.amount, "person", h.courier));
    }

    public List<Handover> handovers(Long[] branchFilter) {
        return db.sql("""
                select h.*, b.name as branch, c.display_name as courier, r.display_name as receiver from cash_handover h join courier_shift t on t.id = h.shift_id join staff c on c.id = t.courier_id
                  join branch b on b.id = h.branch_id left join staff r on r.id = h.received_by
                where (cast(:branches as bigint[]) is null or h.branch_id = any(:branches)) and (h.received_at is null or h.at > now() - interval '1 day') order by h.at desc""").param("branches", branchFilter)
            .query((rs, i) -> new Handover(rs.getObject("id", UUID.class), rs.getLong("branch_id"), rs.getString("branch"), rs.getString("courier"), rs.getInt("amount"), Rows.instant(rs, "at"), rs.getString("receiver"), Rows.instant(rs, "received_at"), Rows.integer(rs, "received"))).list();
    }

    // ---------- pamja e telefonit ----------

    public record Place(long id, String name, String address, String phone, Double lat, Double lng) {}
    public record Offer(long id, UUID orderId, Place branch, double kmToBranch, Instant readyAt, String street, Double km, int collect, Instant expiresAt) {}
    public record Item(Map<String, String> name, int quantity, List<Map<String, String>> drinks, boolean drink) {}
    /** "collect" është shuma që merret te dera: zero kur porosia është paguar. */
    public record Job(UUID orderId, int number, State state, boolean ready, boolean cancelled, Place branch, Double km, Address address, String customer, String phone, String note, List<Item> items, int collect, Integer cashTendered,
                      Instant readyAt, Instant promisedAt, Instant leftAt, Instant noAnswerAt, String noAnswerVia, boolean photo) {}
    public record Done(UUID orderId, int number, long branchId, String street, int amount, Instant at) {}
    public record Envelope(long branchId, String branch, int amount, boolean handedOver, String receivedBy) {}
    public record Waiting(String branch, int count) {}
    public record View(Instant now, Instant since, boolean onDuty, boolean available, int openingFloat, int cash, int cashLimit, int waitMinutes, int offerSeconds, Offer offer, List<Job> jobs, List<Done> done, List<Envelope> envelopes, List<Waiting> waiting) {}

    @Transactional(readOnly = true)
    public View view(StaffUser by) {
        Instant now = time.now();
        Shift shift = deliveries.shift(by.id()).orElse(null);
        int limit = settings.integer("delivery.cashLimit");
        int wait = settings.integer("delivery.waitMinutes");
        int seconds = settings.integer("delivery.offerSeconds");
        if (shift == null) return new View(now, null, false, false, 0, 0, limit, wait, seconds, null, List.of(), List.of(), List.of(), List.of());
        Map<Long, Branch> places = new TreeMap<>();
        branches.all().forEach(b -> places.put(b.id(), b));
        List<Job> jobs = deliveries.ofCourier(by.id()).stream().map(d -> job(d, places.get(d.branchId()), now)).toList();
        List<Done> done = db.sql("""
                select o.id, o.number, o.branch_id, o.address->>'street' as street, d.delivered_at, coalesce((select sum(amount) from payment p where p.order_id = o.id and p.courier_shift_id = d.shift_id), 0)::int as amount
                from delivery d join orders o on o.id = d.order_id where d.shift_id = ? and d.state = 'DELIVERED' order by d.delivered_at desc""").param(shift.id())
            .query((rs, i) -> new Done(rs.getObject("id", UUID.class), rs.getInt("number"), rs.getLong("branch_id"), rs.getString("street"), rs.getInt("amount"), Rows.instant(rs, "delivered_at"))).list();
        Map<Long, Integer> owed = deliveries.owed(shift.id());
        List<Waiting> waiting = db.sql("select b.name as branch, count(*)::int as count from delivery d join branch b on b.id = d.branch_id where d.state = 'WAITING' and d.offer_from <= ? group by 1 order by 2 desc").param(db(now)).query(Waiting.class).list();
        return new View(now, shift.openedAt(), true, shift.available(), shift.openingFloat(), owed.values().stream().mapToInt(Integer::intValue).sum(), limit, wait, seconds, offer(by, shift, places, now), jobs, done, envelopes(shift, owed, places), waiting);
    }

    private List<Envelope> envelopes(Shift shift, Map<Long, Integer> owed, Map<Long, Branch> places) {
        record Given(long branchId, String receiver, boolean waiting) {}
        List<Given> given = db.sql("select h.branch_id, r.display_name as receiver, h.received_at is null as waiting from cash_handover h left join staff r on r.id = h.received_by where h.shift_id = ? order by h.at desc").param(shift.id()).query(Given.class).list();
        List<Envelope> envelopes = new ArrayList<>();
        owed.forEach((branch, amount) -> envelopes.add(new Envelope(branch, places.get(branch).name(), amount, given.stream().anyMatch(g -> g.branchId == branch && g.waiting), null)));
        given.stream().filter(g -> !g.waiting && !owed.containsKey(g.branchId)).map(Given::branchId).distinct()
            .forEach(b -> envelopes.add(new Envelope(b, places.get(b).name(), 0, true, given.stream().filter(g -> g.branchId == b).findFirst().orElseThrow().receiver)));
        return envelopes;
    }

    private Offer offer(StaffUser by, Shift shift, Map<Long, Branch> places, Instant now) {
        record Row(long id, UUID orderId, Instant expiresAt) {}
        return db.sql("select id, order_id, expires_at from delivery_offer where courier_id = ? and answer is null and expires_at > ?").params(by.id(), db(now))
            .query((rs, i) -> new Row(rs.getLong("id"), rs.getObject("order_id", UUID.class), Rows.instant(rs, "expires_at"))).optional().map(r -> {
                Order order = orders.get(r.orderId);
                Branch branch = places.get(order.branchId());
                Delivery d = deliveries.find(r.orderId).orElseThrow();
                return new Offer(r.id, order.id(), place(branch), dispatch.kmTo(branch, shift, now), readyAt(order, now), order.address().street(), d.distanceKm(), collect(order), r.expiresAt);
            }).orElse(null);
    }

    private Job job(Delivery d, Branch branch, Instant now) {
        Order o = orders.get(d.orderId());
        Map<Long, String> categories = new TreeMap<>();
        db.sql("select p.id, c.code from product p join category c on c.id = p.category_id where p.id = any(?)").param(o.lines().stream().map(PricedLine::productId).toArray(Long[]::new)).query(rs -> { categories.put(rs.getLong("id"), rs.getString("code")); });
        List<Item> items = o.lines().stream().map(l -> new Item(l.name(), l.quantity(), l.options().stream().filter(c -> c.group().equals("drink")).map(ChosenOption::name).toList(), "drinks".equals(categories.get(l.productId())))).toList();
        boolean photo = db.sql("select exists (select 1 from delivery_photo where order_id = ?)").param(o.id()).query(Boolean.class).single();
        return new Job(o.id(), o.number(), d.state(), o.status() != Status.PREPARING, o.status() == Status.CANCELLED, place(branch), d.distanceKm(), o.address(), o.customerName(), o.customerPhone(), o.note(), items, collect(o), o.cashTendered(),
            readyAt(o, now), o.promisedAt(), d.leftAt(), d.noAnswerAt(), d.noAnswerVia(), photo);
    }

    private static int collect(Order order) {
        return order.paidAt() == null ? order.total() : 0;
    }

    private static Place place(Branch b) {
        return new Place(b.id(), b.name(), b.address(), b.phone(), b.lat(), b.lng());
    }

    /** Kur pritet të jetë gati: sipas kohës që i është dashur kuzhinës për porositë e fundit. */
    Instant readyAt(Order order, Instant now) {
        if (order.readyAt() != null) return order.readyAt();
        double minutes = db.sql("select coalesce(avg(extract(epoch from ready_at - accepted_at) / 60), 12)::float8 from (select ready_at, accepted_at from orders where branch_id = ? and ready_at > ? order by ready_at desc limit 20) o")
            .params(order.branchId(), db(now.minus(Duration.ofHours(4)))).query(Double.class).single();
        Instant from = order.scheduledFor() != null ? order.scheduledFor().minus(Duration.ofMinutes(settings.integer("delivery.leadMinutes"))) : order.acceptedAt() == null ? order.createdAt() : order.acceptedAt();
        Instant at = from.plusSeconds((long) (minutes * 60));
        return at.isBefore(now) ? now : at;
    }
}
