package al.frenchtacos.platform.stock;

import al.frenchtacos.platform.alert.Alerts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.order.OrderModel.*;
import al.frenchtacos.platform.order.OrderService;
import al.frenchtacos.platform.stock.Recipes.Ingredient;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Magazina e çdo filiali. Çdo lëvizje është një rresht i ri; gjendja del nga shuma e tyre. */
@Service
public class Stock {
    private final JdbcClient db;
    private final Json json;
    private final Recipes recipes;
    private final Settings settings;
    private final Audit audit;
    private final Alerts alerts;
    private final BusinessTime time;

    Stock(JdbcClient db, Json json, Recipes recipes, Settings settings, Audit audit, Alerts alerts, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.recipes = recipes;
        this.settings = settings;
        this.audit = audit;
        this.alerts = alerts;
        this.time = time;
    }

    private record Entry(long branchId, String kind, UUID orderId, UUID documentId, String reason, String note, Long staffId, Instant at) {}

    /** Shkruan gjithmonë sipas radhës së përbërësve, që dy porosi njëkohësisht të mos bllokojnë njëra-tjetrën. */
    private void write(Entry e, Map<Long, Double> quantities, Map<Long, Ingredient> ingredients) {
        new TreeMap<>(quantities).forEach((id, quantity) -> {
            if (quantity == 0) return;
            db.sql("insert into stock_entry (branch_id, ingredient_id, kind, quantity, value, order_id, document_id, reason, note, staff_id, at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                .params(e.branchId, id, e.kind, quantity, ingredients.get(id).value(quantity), e.orderId, e.documentId, e.reason, e.note, e.staffId, BusinessTime.db(e.at)).update();
        });
    }

    // ---------- shitjet ----------

    @EventListener
    void onStatus(OrderService.StatusChanged event) {
        Order order = event.order();
        if (order.status() == Status.PREPARING) sell(order);
        if (order.status() == Status.CANCELLED) cancel(order);
    }

    private void sell(Order order) {
        Recipes.Book book = recipes.book();
        Map<Long, Double> total = new TreeMap<>();
        int line = 1;
        for (PricedLine l : order.lines()) {
            Recipes.Usage usage = book.usage(l.productId(), l.options().stream().map(ChosenOption::id).toList(), l.quantity());
            usage.quantities().forEach((id, q) -> total.merge(id, q, Double::sum));
            db.sql("insert into item_cost (order_id, line, cost, complete) values (?, ?, ?, ?) on conflict do nothing").params(order.id(), line++, book.cost(usage), usage.complete()).update();
        }
        if (total.isEmpty()) return;
        Instant at = order.offline() ? order.createdAt() : time.now();
        total.replaceAll((id, q) -> -q);
        write(new Entry(order.branchId(), "SALE", order.id(), null, null, null, null, at), total, book.ingredients);
        // Një shitje pa internet që mbërrin pas numërimit është përfshirë tashmë në numërim.
        Map<Long, Double> late = new TreeMap<>();
        db.sql("select ingredient_id from stock_level where branch_id = ? and counted_at > ?").params(order.branchId(), BusinessTime.db(at)).query(Long.class).list().forEach(id -> {
            if (total.containsKey(id)) late.put(id, -total.get(id));
        });
        write(new Entry(order.branchId(), "COUNT", order.id(), null, "LATE_SALE", null, null, at), late, book.ingredients);
    }

    /** Ushqimi që nuk u gatua kthehet në magazinë; ai që u hodh ose u dhurua regjistrohet si humbje. */
    private void cancel(Order order) {
        Map<Long, Ingredient> ingredients = byId();
        Map<Long, Double> used = new TreeMap<>();
        db.sql("select ingredient_id, -sum(quantity) as quantity from stock_entry where order_id = ? and kind in ('SALE','RETURN') group by 1").param(order.id()).query(rs -> {
            used.put(rs.getLong("ingredient_id"), rs.getDouble("quantity"));
        });
        if (used.isEmpty()) return;
        write(new Entry(order.branchId(), "RETURN", order.id(), null, null, null, null, time.now()), used, ingredients);
        FoodFate fate = order.cancellation().foodFate();
        if (fate == FoodFate.NOT_COOKED) return;
        used.replaceAll((id, q) -> -q);
        write(new Entry(order.branchId(), "WASTE", order.id(), null, fate == FoodFate.DISCARDED ? "CANCELLED" : "GIVEN_AWAY", null, null, time.now()), used, ingredients);
    }

    // ---------- hyrje, humbje, transferim ----------

    public record DeliveryLine(long ingredientId, @DecimalMin("0.001") @DecimalMax("10000000") double quantity, @DecimalMin("0") @DecimalMax("1000000") double price) {}
    public record DeliveryInput(@NotNull UUID id, long branchId, @NotBlank @Size(max = 80) String supplier, @Size(max = 40) String invoiceNo, @NotEmpty @Size(max = 80) List<@Valid DeliveryLine> lines) {}
    public record Quantity(long ingredientId, @DecimalMin("0.001") @DecimalMax("10000000") double quantity) {}
    public enum WasteReason { EXPIRED, DROPPED, BURNT, STAFF_MEAL, OTHER }
    public record WasteInput(@NotNull UUID id, long branchId, @NotNull WasteReason reason, @Size(max = 200) String note, @NotEmpty @Size(max = 40) List<@Valid Quantity> lines) {}
    public record TransferInput(@NotNull UUID id, long fromBranchId, long toBranchId, @NotEmpty @Size(max = 40) List<@Valid Quantity> lines) {}

    @Transactional
    public void deliver(DeliveryInput in, StaffUser by) {
        by.requireBranch(in.branchId);
        Map<Long, Ingredient> ingredients = known(in.lines, DeliveryLine::ingredientId);
        double total = in.lines.stream().mapToDouble(l -> l.quantity * l.price / ingredients.get(l.ingredientId).unit().per).sum();
        if (db.sql("insert into delivery_note (id, branch_id, supplier, invoice_no, total, staff_id, at) values (?, ?, ?, ?, ?, ?, ?) on conflict do nothing")
            .params(in.id, in.branchId, in.supplier.trim(), in.invoiceNo == null ? "" : in.invoiceNo.trim(), total, by.id(), BusinessTime.db(time.now())).update() == 0) return;
        Map<Long, Double> quantities = new TreeMap<>();
        for (DeliveryLine l : in.lines) {
            db.sql("insert into delivery_line (delivery_id, ingredient_id, quantity, price) values (?, ?, ?, ?)").params(in.id, l.ingredientId, l.quantity, l.price).update();
            quantities.put(l.ingredientId, l.quantity);
            Ingredient i = ingredients.get(l.ingredientId);
            if (i.cost() != null && i.cost() > 0 && l.price > i.cost() * 1.1) {
                alerts.raise("price:" + in.id + ":" + i.id(), Alerts.Kind.PRICE_UP, in.branchId, Map.of("name", i.name(), "percent", Math.round((l.price / i.cost() - 1) * 100), "supplier", in.supplier));
            }
        }
        write(new Entry(in.branchId, "DELIVERY", null, in.id, null, null, by.id(), time.now()), quantities, ingredients);
        audit.record("stock.delivery", in.supplier, in.branchId, by.id(), null, null, Map.of("lines", in.lines.size(), "total", Math.round(total)));
    }

    @Transactional
    public void waste(WasteInput in, StaffUser by) {
        by.requireBranch(in.branchId);
        if (in.reason == WasteReason.OTHER && (in.note == null || in.note.isBlank())) throw ApiException.bad("explanation_required");
        Map<Long, Ingredient> ingredients = known(in.lines, Quantity::ingredientId);
        if (repeated(in.id)) return;
        Map<Long, Double> quantities = new TreeMap<>();
        in.lines.forEach(l -> quantities.put(l.ingredientId, -l.quantity));
        write(new Entry(in.branchId, "WASTE", null, in.id, in.reason.name(), in.note, by.id(), time.now()), quantities, ingredients);
        double value = in.lines.stream().mapToDouble(l -> ingredients.get(l.ingredientId).value(l.quantity)).sum();
        audit.record("stock.waste", ingredients.get(in.lines.getFirst().ingredientId).name().get("sq"), in.branchId, by.id(), null, null, Map.of("lines", in.lines.size(), "total", Math.round(value), "reason", in.reason));
    }

    @Transactional
    public void send(TransferInput in, StaffUser by) {
        by.requireBranch(in.fromBranchId);
        if (in.fromBranchId == in.toBranchId) throw ApiException.bad("invalid_fields");
        String to = db.sql("select name from branch where id = ? and active").param(in.toBranchId).query(String.class).optional().orElseThrow(ApiException::notFound);
        Map<Long, Ingredient> ingredients = known(in.lines, Quantity::ingredientId);
        if (db.sql("insert into stock_transfer (id, from_branch_id, to_branch_id, sent_by, sent_at) values (?, ?, ?, ?, ?) on conflict do nothing").params(in.id, in.fromBranchId, in.toBranchId, by.id(), BusinessTime.db(time.now())).update() == 0) return;
        Map<Long, Double> quantities = new TreeMap<>();
        for (Quantity l : in.lines) {
            db.sql("insert into stock_transfer_line (transfer_id, ingredient_id, quantity, value) values (?, ?, ?, ?)").params(in.id, l.ingredientId, l.quantity, ingredients.get(l.ingredientId).value(l.quantity)).update();
            quantities.put(l.ingredientId, -l.quantity);
        }
        write(new Entry(in.fromBranchId, "TRANSFER_OUT", null, in.id, null, null, by.id(), time.now()), quantities, ingredients);
        audit.record("stock.sent", to, in.fromBranchId, by.id(), null, null, Map.of("lines", in.lines.size()));
    }

    /** Malli hyn te filiali tjetër vetëm kur dikush atje e pranon. */
    @Transactional
    public void receive(UUID id, StaffUser by) {
        Transfer transfer = transfers("where t.id = ? for update of t", id).stream().findFirst().orElseThrow(ApiException::notFound);
        by.requireBranch(transfer.toBranchId);
        if (transfer.receivedAt != null) return;
        db.sql("update stock_transfer set received_by = ?, received_at = ? where id = ?").params(by.id(), BusinessTime.db(time.now()), id).update();
        Map<Long, Double> quantities = new TreeMap<>();
        transfer.lines.forEach(l -> quantities.put(l.ingredientId, l.quantity));
        write(new Entry(transfer.toBranchId, "TRANSFER_IN", null, id, null, null, by.id(), time.now()), quantities, byId());
        audit.record("stock.received", transfer.from, transfer.toBranchId, by.id(), null, null, Map.of("lines", transfer.lines.size()));
    }

    // ---------- numërimi ----------

    public record CountLine(long ingredientId, @DecimalMin("0") @DecimalMax("10000000") double counted, @Size(max = 200) String explanation) {}
    public record CountInput(@NotNull UUID id, long branchId, @NotEmpty @Size(max = 300) List<@Valid CountLine> lines) {}

    /** Diferenca mbi kufirin kërkon shpjegim. Pas numërimit gjendja është ajo që u numërua. */
    @Transactional
    public void count(CountInput in, StaffUser by) {
        by.requireBranch(in.branchId);
        Map<Long, Ingredient> ingredients = known(in.lines, CountLine::ingredientId);
        if (db.sql("insert into stock_count (id, branch_id, staff_id, at) values (?, ?, ?, ?) on conflict do nothing").params(in.id, in.branchId, by.id(), BusinessTime.db(time.now())).update() == 0) return;
        List<CountLine> lines = in.lines.stream().sorted(Comparator.comparingLong(CountLine::ingredientId)).toList();
        Map<Long, Double> differences = new TreeMap<>();
        List<Long> unexplained = new ArrayList<>();
        double lost = 0;
        for (CountLine l : lines) {
            db.sql("insert into stock_level (branch_id, ingredient_id) values (?, ?) on conflict do nothing").params(in.branchId, l.ingredientId).update();
            record Level(double quantity, boolean counted) {}
            Level level = db.sql("select quantity, counted_at is not null as counted from stock_level where branch_id = ? and ingredient_id = ? for update").params(in.branchId, l.ingredientId).query(Level.class).single();
            double difference = l.counted - level.quantity;
            // Numërimi i parë vendos gjendjen fillestare, ndaj nuk ka çfarë të shpjegohet.
            boolean large = level.counted && Math.abs(difference) > Math.abs(level.quantity) * settings.integer("stock.explainOver") / 100.0;
            if (large && (l.explanation == null || l.explanation.isBlank())) unexplained.add(l.ingredientId);
            db.sql("insert into stock_count_line (count_id, ingredient_id, expected, counted, explanation) values (?, ?, ?, ?, ?)").params(in.id, l.ingredientId, level.counted ? level.quantity : l.counted, l.counted, l.explanation).update();
            differences.put(l.ingredientId, difference);
            if (level.counted) lost += Math.min(0, ingredients.get(l.ingredientId).value(difference));
        }
        if (!unexplained.isEmpty()) throw ApiException.bad("explanation_required", Map.of("ingredientIds", unexplained));
        Map<Long, Double> opening = new TreeMap<>();
        db.sql("select ingredient_id from stock_level where branch_id = ? and counted_at is null").param(in.branchId).query(Long.class).list().forEach(id -> {
            if (differences.containsKey(id)) opening.put(id, differences.remove(id));
        });
        write(new Entry(in.branchId, "COUNT", null, in.id, "OPENING", null, by.id(), time.now()), opening, ingredients);
        write(new Entry(in.branchId, "COUNT", null, in.id, null, null, by.id(), time.now()), differences, ingredients);
        db.sql("update stock_level set counted_at = ? where branch_id = ? and ingredient_id = any(?)").params(BusinessTime.db(time.now()), in.branchId, lines.stream().map(CountLine::ingredientId).toArray(Long[]::new)).update();
        audit.record("stock.counted", String.valueOf(lines.size()), in.branchId, by.id(), null, null, Map.of("lost", Math.round(-lost)));
        if (lost < -1000) alerts.raise("count:" + in.id, Alerts.Kind.STOCK_MISSING, in.branchId, Map.of("total", Math.round(-lost), "person", by.displayName()));
    }

    private boolean repeated(UUID documentId) {
        db.sql("select pg_advisory_xact_lock(hashtextextended(?, 2))").param(documentId.toString()).query(rs -> {});
        return db.sql("select exists (select 1 from stock_entry where document_id = ?)").param(documentId).query(Boolean.class).single();
    }

    private Map<Long, Ingredient> byId() {
        Map<Long, Ingredient> result = new HashMap<>();
        recipes.ingredients().forEach(i -> result.put(i.id(), i));
        return result;
    }

    private <T> Map<Long, Ingredient> known(List<T> lines, Function<T, Long> id) {
        Map<Long, Ingredient> ingredients = byId();
        List<Long> ids = lines.stream().map(id).toList();
        if (ids.stream().distinct().count() != ids.size() || !ingredients.keySet().containsAll(ids)) throw ApiException.bad("invalid_fields");
        return ingredients;
    }

    // ---------- pamjet ----------

    /** Sa porcione të produktit më të shitur mbulon sasia që mungon ose që ka mbetur. */
    public record Portion(Map<String, String> product, double each) {}
    public record Item(Ingredient ingredient, double quantity, Instant countedAt, double perDay, Double daysLeft, double toOrder, Portion portion) {}
    public record TransferLine(long ingredientId, double quantity) {}
    public record Transfer(UUID id, long fromBranchId, String from, long toBranchId, String to, String sentBy, Instant sentAt, Instant receivedAt, double value, List<TransferLine> lines) {}
    public record Movement(Instant at, String kind, long ingredientId, double quantity, double value, String reason, String note, String by, Integer orderNumber) {}
    public record Overview(long branchId, int explainOver, List<Item> items, List<Transfer> incoming, List<Transfer> recentTransfers) {}

    public Overview overview(long branchId) {
        record Row(double quantity, Instant countedAt, double perDay) {}
        Map<Long, Row> levels = new HashMap<>();
        Instant now = time.now();
        db.sql("""
                select l.*, coalesce((select -sum(e.quantity) from stock_entry e where e.branch_id = l.branch_id and e.ingredient_id = l.ingredient_id and e.at > :since and e.kind in ('SALE','RETURN','WASTE')), 0) as used,
                  greatest(1, least(28, extract(epoch from :now - (select min(e.at) from stock_entry e where e.branch_id = l.branch_id and e.kind = 'SALE')) / 86400)) as days
                from stock_level l where l.branch_id = :branch""")
            .param("branch", branchId).param("now", BusinessTime.db(now)).param("since", BusinessTime.db(now.minus(Duration.ofDays(28)))).query(rs -> {
                levels.put(rs.getLong("ingredient_id"), new Row(rs.getDouble("quantity"), Rows.instant(rs, "counted_at"), Math.max(0, rs.getDouble("used") / Math.max(1, rs.getDouble("days")))));
            });
        Map<Long, Portion> portions = portions(branchId, now);
        int cover = settings.integer("stock.coverDays");
        List<Item> items = recipes.ingredients().stream().filter(Ingredient::active).map(i -> {
            Row row = levels.getOrDefault(i.id(), new Row(0, null, 0));
            double need = row.perDay * cover - Math.max(0, row.quantity);
            return new Item(i, row.quantity, row.countedAt, row.perDay, row.perDay == 0 ? null : Math.max(0, row.quantity) / row.perDay, need <= 0 ? 0 : Math.ceil(need / i.pack()) * i.pack(), portions.get(i.id()));
        }).toList();
        return new Overview(branchId, settings.integer("stock.explainOver"), items, transfers("where t.to_branch_id = ? and t.received_at is null order by t.sent_at", branchId),
            transfers("where t.from_branch_id = ? or (t.to_branch_id = ? and t.received_at is not null) order by t.sent_at desc limit 20", branchId, branchId));
    }

    private Map<Long, Portion> portions(long branchId, Instant now) {
        Recipes.Book book = recipes.book();
        Map<Long, Portion> result = new HashMap<>();
        db.sql("select i.product_id from order_item i join orders o on o.id = i.order_id where o.branch_id = ? and o.created_at > ? group by 1 order by sum(i.quantity) desc").params(branchId, BusinessTime.db(now.minus(Duration.ofDays(28)))).query(Long.class).list()
            .forEach(product -> book.usage(product, List.of(), 1).quantities().forEach((ingredient, q) -> result.putIfAbsent(ingredient, new Portion(book.productNames().get(product), q))));
        return result;
    }

    private List<Transfer> transfers(String where, Object... params) {
        return db.sql("select t.*, f.name as from_name, d.name as to_name, s.display_name, (select sum(value) from stock_transfer_line where transfer_id = t.id) as value from stock_transfer t join branch f on f.id = t.from_branch_id join branch d on d.id = t.to_branch_id join staff s on s.id = t.sent_by " + where)
            .params(params).query((rs, i) -> {
                UUID id = rs.getObject("id", UUID.class);
                return new Transfer(id, rs.getLong("from_branch_id"), rs.getString("from_name"), rs.getLong("to_branch_id"), rs.getString("to_name"), rs.getString("display_name"), Rows.instant(rs, "sent_at"), Rows.instant(rs, "received_at"), rs.getDouble("value"),
                    db.sql("select ingredient_id, quantity from stock_transfer_line where transfer_id = ?").param(id).query(TransferLine.class).list());
            }).list();
    }

    public List<Movement> movements(long branchId, Long ingredientId, String kind) {
        return db.sql("""
                select e.*, coalesce(e.note, c.explanation) as remark, s.display_name, o.number from stock_entry e left join staff s on s.id = e.staff_id left join orders o on o.id = e.order_id
                left join stock_count_line c on c.count_id = e.document_id and c.ingredient_id = e.ingredient_id
                where e.branch_id = :branch and (cast(:ingredient as bigint) is null or e.ingredient_id = :ingredient) and (cast(:kind as text) is null or e.kind = :kind) order by e.at desc, e.id desc limit 100""")
            .param("branch", branchId).param("ingredient", ingredientId).param("kind", kind)
            .query((rs, i) -> new Movement(Rows.instant(rs, "at"), rs.getString("kind"), rs.getLong("ingredient_id"), rs.getDouble("quantity"), rs.getDouble("value"), rs.getString("reason"), rs.getString("remark"), rs.getString("display_name"), Rows.integer(rs, "number"))).list();
    }
}
