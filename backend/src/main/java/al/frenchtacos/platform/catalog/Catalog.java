package al.frenchtacos.platform.catalog;

import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Leximi i menusë: një emër për të gjitha filialet, me çmimin dhe gjendjen e filialit të kërkuar. */
@Component
public class Catalog {
    private final JdbcClient db;
    private final Json json;
    private final BusinessTime time;

    public Catalog(JdbcClient db, Json json, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.time = time;
    }

    public record Category(long id, String code, Map<String, String> name) {}
    public record Option(long id, String code, Map<String, String> name, int price) {}
    public record OptionGroup(long id, String code, Map<String, String> name, String kind, List<Option> options) {}
    public record GroupLink(long groupId, int min, int max) {}
    public record Product(long id, long categoryId, String code, Map<String, String> name, Map<String, String> description, String art,
                          int price, boolean available, double vatRate, List<GroupLink> groups) {}
    public record Menu(long branchId, List<Category> categories, List<OptionGroup> optionGroups, List<Product> products) {}

    public Menu menu(long branchId) {
        Instant now = time.now();
        Map<Long, List<GroupLink>> links = links();
        List<Product> products = db.sql("""
                select p.*, price_at(p.id, :branch, :now) as price, on_sale(p.id, :branch, :now) as available
                from product p left join branch_product bp on bp.product_id = p.id and bp.branch_id = :branch
                where p.active and coalesce(bp.enabled, true) and price_at(p.id, :branch, :now) is not null order by p.position, p.id""")
            .param("branch", branchId).param("now", BusinessTime.db(now))
            .query((rs, i) -> new Product(rs.getLong("id"), rs.getLong("category_id"), rs.getString("code"), json.text(rs, "name"), json.text(rs, "description"),
                rs.getString("art"), rs.getInt("price"), rs.getBoolean("available"), rs.getDouble("vat_rate"), links.getOrDefault(rs.getLong("id"), List.of()))).list();
        return new Menu(branchId, categories(), optionGroups(), products);
    }

    public List<Category> categories() {
        return db.sql("select * from category order by position, id")
            .query((rs, i) -> new Category(rs.getLong("id"), rs.getString("code"), json.text(rs, "name"))).list();
    }

    public List<OptionGroup> optionGroups() {
        record Row(long groupId, Option option) {}
        List<Row> options = db.sql("select * from option_item where active order by position, id")
            .query((rs, i) -> new Row(rs.getLong("group_id"), new Option(rs.getLong("id"), rs.getString("code"), json.text(rs, "name"), rs.getInt("price")))).list();
        return db.sql("select * from option_group order by id").query((rs, i) -> {
            long id = rs.getLong("id");
            return new OptionGroup(id, rs.getString("code"), json.text(rs, "name"), rs.getString("kind"), options.stream().filter(o -> o.groupId == id).map(Row::option).toList());
        }).list();
    }

    Map<Long, List<GroupLink>> links() {
        record Row(long productId, GroupLink link) {}
        Map<Long, List<GroupLink>> links = new LinkedHashMap<>();
        db.sql("select * from product_option_group order by product_id, position")
            .query((rs, i) -> new Row(rs.getLong("product_id"), new GroupLink(rs.getLong("group_id"), rs.getInt("min_choices"), rs.getInt("max_choices")))).list()
            .forEach(r -> links.computeIfAbsent(r.productId, k -> new java.util.ArrayList<>()).add(r.link));
        return links;
    }

    // ---------- pamja e qendrës ----------

    public record BranchState(long branchId, int price, boolean ownPrice, boolean enabled, boolean available, Instant soldOutUntil) {}
    public record PriceRow(Long branchId, Integer price, Instant effectiveAt, String by) {}
    public record AdminProduct(long id, long categoryId, String code, Map<String, String> name, Map<String, String> description, String art, double vatRate,
                               boolean active, Integer price, List<GroupLink> groups, List<BranchState> branches, List<PriceRow> prices) {}

    /** Filialet kufizohen te ato që sheh personi; null = të gjitha. */
    public List<AdminProduct> admin(Long[] branches) {
        record StateRow(long productId, BranchState state) {}
        record PriceEntry(long productId, PriceRow row) {}
        Map<Long, List<GroupLink>> links = links();
        List<StateRow> states = db.sql("""
                select p.id as product_id, b.id as branch_id, coalesce(price_at(p.id, b.id, now()), 0) as price,
                  (select price from product_price x where x.product_id = p.id and x.branch_id = b.id and x.effective_at <= now() order by effective_at desc, id desc limit 1) is not null as own_price,
                  coalesce(bp.enabled, true) as enabled, on_sale(p.id, b.id, now()) as available, case when bp.sold_out_until > now() then bp.sold_out_until end as sold_out_until
                from product p cross join branch b left join branch_product bp on bp.product_id = p.id and bp.branch_id = b.id
                where b.active and (cast(:branches as bigint[]) is null or b.id = any(:branches)) order by b.id""")
            .param("branches", branches)
            .query((rs, i) -> new StateRow(rs.getLong("product_id"), new BranchState(rs.getLong("branch_id"), rs.getInt("price"), rs.getBoolean("own_price"),
                rs.getBoolean("enabled"), rs.getBoolean("available"), Rows.instant(rs, "sold_out_until")))).list();
        List<PriceEntry> prices = db.sql("""
                select pp.*, s.display_name from product_price pp left join staff s on s.id = pp.created_by
                where pp.branch_id is null or cast(:branches as bigint[]) is null or pp.branch_id = any(:branches) order by effective_at desc, pp.id desc""")
            .param("branches", branches)
            .query((rs, i) -> new PriceEntry(rs.getLong("product_id"), new PriceRow(Rows.id(rs, "branch_id"), Rows.integer(rs, "price"), Rows.instant(rs, "effective_at"), rs.getString("display_name")))).list();
        Map<Long, List<StateRow>> stateOf = states.stream().collect(java.util.stream.Collectors.groupingBy(StateRow::productId));
        Map<Long, List<PriceEntry>> pricesOf = prices.stream().collect(java.util.stream.Collectors.groupingBy(PriceEntry::productId));
        return db.sql("select p.*, price_at(p.id, null, now()) as price from product p order by p.position, p.id").query((rs, i) -> {
            long id = rs.getLong("id");
            return new AdminProduct(id, rs.getLong("category_id"), rs.getString("code"), json.text(rs, "name"), json.text(rs, "description"), rs.getString("art"),
                rs.getDouble("vat_rate"), rs.getBoolean("active"), Rows.integer(rs, "price"), links.getOrDefault(id, List.of()),
                stateOf.getOrDefault(id, List.of()).stream().map(StateRow::state).toList(), pricesOf.getOrDefault(id, List.of()).stream().map(PriceEntry::row).toList());
        }).list();
    }
}
