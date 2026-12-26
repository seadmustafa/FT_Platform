package al.frenchtacos.platform.loyalty;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.notify.Notifications;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** Klientët, ofertat dhe vlerësimet në panel. */
@RestController
@RequestMapping("/api/crm")
class CrmController {
    private final JdbcClient db;
    private final Json json;
    private final Campaigns campaigns;
    private final Audit audit;
    private final Notifications notifications;
    private final Texts texts;

    CrmController(JdbcClient db, Json json, Campaigns campaigns, Audit audit, Notifications notifications, Texts texts) {
        this.db = db;
        this.json = json;
        this.campaigns = campaigns;
        this.audit = audit;
        this.notifications = notifications;
        this.texts = texts;
    }

    record CustomerRow(long id, String name, String phone, int orders, int spent, int points, Instant lastOrderAt) {}
    record ReviewRow(UUID orderId, int number, String branch, String customer, int food, Integer delivery, List<String> tags, String comment, String reply, String repliedBy, Instant at) {}
    record ReplyInput(@NotBlank @Size(max = 500) String reply) {}
    record RewardRow(long id, long productId, Map<String, String> name, int price, int points, boolean active) {}
    record RewardInput(long productId, @Min(1) int points, boolean active) {}

    @GetMapping("/customers")
    @PreAuthorize("hasAuthority('MANAGE_OFFERS')")
    List<CustomerRow> customers(@RequestParam(defaultValue = "") String q) {
        String digits = q.replaceAll("\\D", "");
        return db.sql("""
                select c.id, c.name, c.phone, count(o.id) filter (where o.status = 'COMPLETED') as orders, coalesce(sum(o.total) filter (where o.status = 'COMPLETED'), 0) as spent,
                  (select coalesce(sum(delta), 0) from points_entry where customer_id = c.id) as points, max(o.created_at) as last_order_at
                from customer c left join orders o on o.customer_id = c.id
                where c.deleted_at is null and (:q = '' or c.name ilike '%' || :q || '%' or :digits <> '' and c.phone like '%' || :digits || '%')
                group by c.id order by last_order_at desc nulls last limit 200""").param("q", q.trim()).param("digits", digits)
            .query((rs, i) -> new CustomerRow(rs.getLong("id"), rs.getString("name"), rs.getString("phone"), rs.getInt("orders"), rs.getInt("spent"), rs.getInt("points"), Rows.instant(rs, "last_order_at"))).list();
    }

    @GetMapping("/campaigns")
    @PreAuthorize("hasAuthority('MANAGE_OFFERS')")
    List<Campaigns.Campaign> campaigns() {
        return campaigns.list();
    }

    @GetMapping("/audiences")
    @PreAuthorize("hasAuthority('MANAGE_OFFERS')")
    List<Campaigns.AudienceSize> audiences() {
        return campaigns.sizes();
    }

    @PostMapping("/campaigns")
    @PreAuthorize("hasAuthority('MANAGE_OFFERS')")
    @Transactional
    public Map<String, Long> create(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody Campaigns.Input body) {
        long id = campaigns.create(body, user.id());
        audit.record("campaign.created", body.title().get("sq"), null, user.id(), null, null, Map.of("audience", body.audience(), "sendAt", body.sendAt()));
        return Map.of("id", id);
    }

    @GetMapping("/rewards")
    @PreAuthorize("hasAuthority('MANAGE_OFFERS')")
    List<RewardRow> rewards() {
        return db.sql("select r.*, p.name, price_at(p.id, null, now()) as price from reward r join product p on p.id = r.product_id order by r.points")
            .query((rs, i) -> new RewardRow(rs.getLong("id"), rs.getLong("product_id"), json.text(rs, "name"), rs.getInt("price"), rs.getInt("points"), rs.getBoolean("active"))).list();
    }

    @PutMapping("/rewards/{id}")
    @PreAuthorize("hasAuthority('MANAGE_OFFERS')")
    List<RewardRow> updateReward(@PathVariable long id, @Valid @RequestBody RewardInput body) {
        db.sql("update reward set product_id = ?, points = ?, active = ? where id = ?").params(body.productId, body.points, body.active, id).update();
        return rewards();
    }

    @PostMapping("/rewards")
    @PreAuthorize("hasAuthority('MANAGE_OFFERS')")
    List<RewardRow> addReward(@Valid @RequestBody RewardInput body) {
        db.sql("insert into reward (product_id, points, active) values (?, ?, ?)").params(body.productId, body.points, body.active).update();
        return rewards();
    }

    @GetMapping("/reviews")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    List<ReviewRow> reviews(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId) {
        return db.sql("""
                select r.*, o.number, b.name as branch, c.name as customer, s.display_name as replier from review r join orders o on o.id = r.order_id join branch b on b.id = o.branch_id
                join customer c on c.id = r.customer_id left join staff s on s.id = r.replied_by where cast(:branches as bigint[]) is null or b.id = any(:branches) order by r.created_at desc limit 200""")
            .param("branches", user.branchFilter(branchId))
            .query((rs, i) -> new ReviewRow(rs.getObject("order_id", UUID.class), rs.getInt("number"), rs.getString("branch"), rs.getString("customer"), rs.getInt("food"), Rows.integer(rs, "delivery"),
                List.of((String[]) rs.getArray("tags").getArray()), rs.getString("comment"), rs.getString("reply"), rs.getString("replier"), Rows.instant(rs, "created_at"))).list();
    }

    @PostMapping("/reviews/{orderId}/reply")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void reply(@AuthenticationPrincipal StaffUser user, @PathVariable UUID orderId, @Valid @RequestBody ReplyInput body) {
        record Target(long branchId, long customerId) {}
        Target target = db.sql("select o.branch_id, r.customer_id from review r join orders o on o.id = r.order_id where r.order_id = ? for update of r").param(orderId).query(Target.class).optional().orElseThrow(ApiException::notFound);
        user.requireBranch(target.branchId);
        db.sql("update review set reply = ?, replied_by = ?, replied_at = now() where order_id = ?").params(body.reply.trim(), user.id(), orderId).update();
        notifications.add(target.customerId, Notifications.Kind.REVIEW_REPLY, orderId, l -> texts.get(l, "review.reply.title"), l -> body.reply.trim());
    }
}
