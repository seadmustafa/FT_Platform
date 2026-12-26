package al.frenchtacos.platform.pos;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.fiscal.Fiscal;
import al.frenchtacos.platform.order.OrderModel.*;
import al.frenchtacos.platform.order.OrderService;
import al.frenchtacos.platform.order.Orders;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Shitjet dhe pagesat e arkës. Arka i shkruan të parat te vetja dhe pastaj i dërgon, me internet ose pa të, ndaj e njëjta
 * shitje mund të vijë dy herë. Çdo gjë njihet nga ID-ja që i ka dhënë arka.
 */
@Service
public class Till {
    private final JdbcClient db;
    private final OrderService service;
    private final Orders orders;
    private final Shifts shifts;
    private final Fiscal fiscal;
    private final Audit audit;
    private final BusinessTime time;

    Till(JdbcClient db, OrderService service, Orders orders, Shifts shifts, Fiscal fiscal, Audit audit, BusinessTime time) {
        this.db = db;
        this.service = service;
        this.orders = orders;
        this.shifts = shifts;
        this.fiscal = fiscal;
        this.audit = audit;
        this.time = time;
    }

    public enum Method { CASH, CARD_TERMINAL }
    public record PaymentInput(@NotNull UUID id, @NotNull Method method, @Min(1) int amount) {}
    public record IssuedInput(@NotNull UUID id, @Min(1) int ordinal, @NotNull Instant issuedAt) {}
    public record Sale(@NotNull UUID id, @NotNull UUID shiftId, @Min(1) int number, @NotNull Fulfilment fulfilment, @NotEmpty @Size(max = 40) List<@Valid SoldLine> lines,
                       @Size(max = 80) String customerName, @Size(max = 300) String note, @NotEmpty @Size(max = 4) List<@Valid PaymentInput> payments, @Min(0) Integer cashTendered,
                       @NotNull @Valid IssuedInput fiscal, @NotNull Instant at, boolean offline) {}
    public record Payment(@NotNull UUID shiftId, @NotEmpty @Size(max = 4) List<@Valid PaymentInput> payments, @Min(0) Integer cashTendered, @NotNull @Valid IssuedInput fiscal) {}
    public record Receipt(Order order, List<Fiscal.Document> documents) {}

    /** Shitja ka ndodhur dhe klienti e ka kuponin: ruhet siç është, dhe çdo dallim me menunë e sotme shënohet në historik. */
    @Transactional
    public Receipt sell(Sale in, Devices.Device till, StaffUser by) {
        if (orders.find(in.id).isPresent()) return receipt(in.id);
        requireRecent(in.at);
        requireRecent(in.fiscal.issuedAt);
        if (in.number < till.numberFrom() || in.number > till.numberTo()) throw ApiException.bad("invalid_fields");
        shifts.lockOpen(in.shiftId, till);
        Order order = service.record(in.id, till.branchId(), till.id(), in.number, in.fulfilment, in.lines, in.customerName, in.note, method(in.payments), in.cashTendered, in.at, in.offline, by);
        pay(order, in.shiftId, in.payments, in.fiscal, till, by);
        int today = service.menuTotal(till.branchId(), in.lines);
        if (today != order.subtotal()) {
            audit.record("sale.price_difference", String.valueOf(order.number()), till.branchId(), by.id(), null, today < 0 ? null : Map.of("total", today), Map.of("total", order.subtotal(), "offline", in.offline));
        }
        return receipt(order.id());
    }

    /** Pagesa në arkë e një porosie nga aplikacioni, WhatsApp-i ose telefoni. */
    @Transactional
    public Receipt take(UUID orderId, Payment in, Devices.Device till, StaffUser by) {
        Order order = service.lock(orderId, by);
        if (order.paidAt() != null) {
            boolean same = db.sql("select exists (select 1 from payment where id = ? and order_id = ?)").params(in.payments.getFirst().id, orderId).query(Boolean.class).single();
            if (same) return receipt(orderId);
            throw ApiException.conflict("already_paid");
        }
        if (order.branchId() != till.branchId()) throw ApiException.forbidden("branch_forbidden");
        OrderService.require(order, Status.PREPARING, Status.READY, Status.OUT_FOR_DELIVERY, Status.COMPLETED);
        requireRecent(in.fiscal.issuedAt);
        shifts.lockOpen(in.shiftId, till);
        db.sql("update orders set payment_method = ?, cash_tendered = ? where id = ?").params(method(in.payments).name(), in.cashTendered, orderId).update();
        pay(order, in.shiftId, in.payments, in.fiscal, till, by);
        return receipt(orderId);
    }

    private void pay(Order order, UUID shiftId, List<PaymentInput> payments, IssuedInput issued, Devices.Device till, StaffUser by) {
        if (payments.stream().mapToInt(PaymentInput::amount).sum() != order.total()) throw ApiException.bad("payment_mismatch", Map.of("total", order.total()));
        for (PaymentInput p : payments) {
            db.sql("insert into payment (id, order_id, shift_id, method, amount, staff_id, at) values (?, ?, ?, ?, ?, ?, ?)").params(p.id, order.id(), shiftId, p.method.name(), p.amount, by.id(), BusinessTime.db(issued.issuedAt)).update();
        }
        db.sql("update orders set paid_at = ? where id = ?").params(BusinessTime.db(issued.issuedAt), order.id()).update();
        fiscal.sale(orders.get(order.id()), till.series(), new Fiscal.Issued(issued.id, issued.ordinal, issued.issuedAt));
    }

    private static al.frenchtacos.platform.order.OrderModel.Payment method(List<PaymentInput> payments) {
        long kinds = payments.stream().map(PaymentInput::method).distinct().count();
        return kinds > 1 ? al.frenchtacos.platform.order.OrderModel.Payment.MIXED : al.frenchtacos.platform.order.OrderModel.Payment.valueOf(payments.getFirst().method.name());
    }

    private void requireRecent(Instant at) {
        Instant now = time.now();
        if (at.isAfter(now.plus(Duration.ofMinutes(10))) || at.isBefore(now.minus(Duration.ofDays(14)))) throw ApiException.bad("device_clock_wrong");
    }

    public Receipt receipt(UUID orderId) {
        return new Receipt(orders.get(orderId), fiscal.ofOrder(orderId));
    }

    /** Anulimi i një porosie të paguar kthen lekët nga turni që është hapur tani dhe lëshon dokumentin korrigjues. */
    @EventListener
    void onStatus(OrderService.StatusChanged event) {
        Order order = event.order();
        if (order.status() != Status.CANCELLED || order.paidAt() == null) return;
        record Paid(UUID shiftId, String method, int amount) {}
        List<Paid> paid = db.sql("select shift_id, method, sum(amount)::int as amount from payment where order_id = ? group by shift_id, method having sum(amount) > 0").param(order.id()).query(Paid.class).list();
        for (Paid p : paid) {
            // Turni i shitjes nëse është ende hapur, përndryshe ai i hapur tani në filial.
            UUID shift = p.method.equals("BANK") ? null : db.sql("select id from shift where branch_id = ? and closed_at is null order by (id is not distinct from ?) desc, opened_at desc limit 1").params(order.branchId(), p.shiftId).query(UUID.class).optional().orElse(null);
            db.sql("insert into payment (id, order_id, shift_id, method, amount, at) values (?, ?, ?, ?, ?, ?)").params(UUID.randomUUID(), order.id(), shift, p.method, -p.amount, BusinessTime.db(time.now())).update();
        }
        fiscal.correction(order);
    }
}
