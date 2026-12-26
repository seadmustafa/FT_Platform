package al.frenchtacos.platform.finance;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.fiscal.Fiscal;
import al.frenchtacos.platform.order.OrderModel.Order;
import al.frenchtacos.platform.order.OrderModel.Status;
import al.frenchtacos.platform.order.OrderService;
import al.frenchtacos.platform.pos.Shifts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;

/** Fatura me NIPT-in e blerësit: për një porosi të papaguar, ose për rreshta të shkruar me dorë. */
@Service
public class Invoices {
    private static final Set<Double> RATES = Set.of(0.0, 6.0, 10.0, 20.0);
    private final JdbcClient db;
    private final Json json;
    private final OrderService orders;
    private final Shifts shifts;
    private final Fiscal fiscal;
    private final Audit audit;
    private final BusinessTime time;

    Invoices(JdbcClient db, Json json, OrderService orders, Shifts shifts, Fiscal fiscal, Audit audit, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.orders = orders;
        this.shifts = shifts;
        this.fiscal = fiscal;
        this.audit = audit;
        this.time = time;
    }

    public enum Payment { CASH, BANK }
    public record Buyer(@NotNull @Pattern(regexp = "[A-Z][0-9]{8}[A-Z]") String nipt, @NotBlank @Size(max = 120) String name, @Size(max = 160) String address) {}
    public record Line(@NotBlank @Size(max = 120) String description, @Min(1) @Max(10_000) int quantity, @Min(1) @Max(1_000_000) int unitPrice, double vatRate) {}
    public record Input(@NotNull UUID id, long branchId, UUID orderId, @NotNull @Valid Buyer buyer, @NotNull @Size(max = 40) List<@Valid Line> lines, @NotNull Payment payment) {}
    public record Invoice(UUID id, long branchId, String branch, Integer orderNumber, Buyer buyer, List<Line> lines, Payment payment, int total, String by, Instant at, List<Fiscal.Document> documents) {}

    @Transactional
    public Invoice issue(Input in, StaffUser by) {
        by.requireBranch(in.branchId);
        db.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))").param(in.id.toString()).query(rs -> {});
        Optional<Invoice> existing = find(in.id);
        if (existing.isPresent()) {
            by.requireBranch(existing.get().branchId);
            return existing.get();
        }
        Order order = in.orderId == null ? null : orders.lock(in.orderId, by);
        List<Line> lines = in.lines;
        if (order != null) {
            if (order.branchId() != in.branchId) throw ApiException.forbidden("branch_forbidden");
            if (order.paidAt() != null) throw ApiException.conflict("already_paid");
            OrderService.require(order, Status.PREPARING, Status.READY, Status.OUT_FOR_DELIVERY, Status.COMPLETED);
            lines = order.lines().stream().map(l -> new Line(l.name().get("sq"), l.quantity(), l.unitPrice(), l.vatRate())).toList();
        }
        if (lines.isEmpty() || lines.stream().anyMatch(l -> !RATES.contains(l.vatRate))) throw ApiException.bad("invalid_fields");
        long sum = lines.stream().mapToLong(l -> (long) l.quantity * l.unitPrice).sum();
        if (sum > 100_000_000) throw ApiException.bad("invalid_fields");
        int total = order == null ? (int) sum : order.total();
        if (total == 0) throw ApiException.bad("invalid_fields");
        db.sql("insert into buyer (nipt, name, address) values (?, ?, ?) on conflict (nipt) do update set name = excluded.name, address = excluded.address").params(in.buyer.nipt, in.buyer.name.trim(), in.buyer.address == null ? "" : in.buyer.address.trim()).update();
        db.sql("insert into invoice (id, branch_id, order_id, buyer, lines, payment, total, staff_id, at) values (?, ?, ?, cast(? as jsonb), cast(? as jsonb), ?, ?, ?, ?)")
            .params(in.id, in.branchId, in.orderId, json.write(in.buyer), json.write(lines), in.payment.name(), total, by.id(), BusinessTime.db(time.now())).update();
        if (order == null) {
            if (in.payment == Payment.CASH) shifts.entryFromPanel(in.branchId, in.id, Shifts.EntryKind.ADD, total, in.buyer.name.trim(), by);
        } else {
            db.sql("insert into payment (id, order_id, shift_id, method, amount, staff_id, at) values (?, ?, ?, ?, ?, ?, ?)")
                .params(in.id, order.id(), in.payment == Payment.CASH ? shifts.openInBranch(in.branchId) : null, in.payment.name(), total, by.id(), BusinessTime.db(time.now())).update();
            db.sql("update orders set paid_at = ?, payment_method = ? where id = ?").params(BusinessTime.db(time.now()), in.payment.name(), order.id()).update();
        }
        Fiscal.Document document = fiscal.invoice(in.branchId, in.id, order, total, vat(lines));
        audit.record("invoice.issued", in.buyer.name.trim(), in.branchId, by.id(), null, null, Map.of("total", total, "document", document.series() + "/" + document.ordinal()));
        return find(in.id).orElseThrow();
    }

    /** Fatura e lëshuar nuk ndryshon. Korrigjimi e nxjerr zero dhe pastaj lëshohet një e re. */
    @Transactional
    public Invoice correct(UUID id, String reason, StaffUser by) {
        Invoice invoice = find(id).orElseThrow(ApiException::notFound);
        by.requireBranch(invoice.branchId);
        // Fatura e një porosie korrigjohet duke anuluar porosinë, që të kthehen edhe paratë, pikët dhe malli.
        if (invoice.orderNumber != null) throw ApiException.bad("cancel_order_instead");
        db.sql("select 1 from invoice where id = ? for update").param(id).query(Integer.class).single();
        Fiscal.Document document = fiscal.correctInvoice(id);
        if (invoice.payment == Payment.CASH) shifts.entryFromPanel(invoice.branchId, UUID.randomUUID(), Shifts.EntryKind.DROP, invoice.total, reason, by);
        audit.record("invoice.corrected", invoice.buyer.name, invoice.branchId, by.id(), null, Map.of("total", invoice.total), Map.of("total", 0, "document", document.series() + "/" + document.ordinal(), "note", reason));
        return find(id).orElseThrow();
    }

    static List<Fiscal.Vat> vat(List<Line> lines) {
        Map<Double, Integer> gross = new TreeMap<>();
        lines.forEach(l -> gross.merge(l.vatRate, l.quantity * l.unitPrice, Integer::sum));
        return gross.entrySet().stream().map(e -> {
            int net = (int) Math.round(e.getValue() / (1 + e.getKey() / 100));
            return new Fiscal.Vat(e.getKey(), net, e.getValue() - net);
        }).toList();
    }

    public Optional<Buyer> buyer(String nipt) {
        return db.sql("select nipt, name, address from buyer where nipt = ?").param(nipt).query(Buyer.class).optional();
    }

    public Optional<Invoice> find(UUID id) {
        return read("where n.id = :id", id, null).stream().findFirst();
    }

    public List<Invoice> list(Long[] branches) {
        return read("where cast(:branches as bigint[]) is null or n.branch_id = any(:branches) order by n.at desc limit 100", null, branches);
    }

    private List<Invoice> read(String where, UUID id, Long[] branches) {
        return db.sql("select n.*, b.name as branch, o.number, s.display_name from invoice n join branch b on b.id = n.branch_id join staff s on s.id = n.staff_id left join orders o on o.id = n.order_id " + where).param("id", id).param("branches", branches)
            .query((rs, i) -> new Invoice(rs.getObject("id", UUID.class), rs.getLong("branch_id"), rs.getString("branch"), Rows.integer(rs, "number"), json.read(rs.getString("buyer"), Buyer.class), json.read(rs.getString("lines"), new TypeReference<List<Line>>() {}),
                Payment.valueOf(rs.getString("payment")), rs.getInt("total"), rs.getString("display_name"), Rows.instant(rs, "at"), fiscal.ofInvoice(rs.getObject("id", UUID.class)))).list();
    }
}
