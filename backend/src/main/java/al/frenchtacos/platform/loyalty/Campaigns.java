package al.frenchtacos.platform.loyalty;

import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.notify.Notifications;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Ofertat: kush i merr, çfarë marrin dhe kur. Askush nuk merr më shumë se një ofertë brenda ditëve të caktuara. */
@Service
public class Campaigns {
    private final JdbcClient db;
    private final Json json;
    private final Settings settings;
    private final Notifications notifications;

    Campaigns(JdbcClient db, Json json, Settings settings, Notifications notifications) {
        this.db = db;
        this.json = json;
        this.settings = settings;
        this.notifications = notifications;
    }

    public enum Audience { INACTIVE_30_DAYS, WEEKLY, BIRTHDAY_MONTH, EVERYONE, CODE }
    public record Input(@NotNull Map<String, String> title, @NotNull Map<String, String> body, @NotNull Audience audience, @NotNull Coupons.Kind kind, @Min(0) int value, Long productId,
                        Long requiredCategoryId, @Min(0) int minSubtotal, @Pattern(regexp = "[A-Z0-9]{3,20}") String code, @NotNull Instant sendAt, @NotNull @Future Instant validUntil) {}
    public record Campaign(long id, Map<String, String> title, Map<String, String> body, Audience audience, Coupons.Kind kind, int value, Long productId, Long requiredCategoryId, int minSubtotal,
                           String code, Instant sendAt, Instant validUntil, Instant sentAt, int recipients, int used, int discountGiven) {}
    public record AudienceSize(Audience audience, int total, int reachable) {}

    public List<Campaign> list() {
        return db.sql("""
                select c.*, count(o.id) as used, coalesce(sum(o.discount), 0) as given from campaign c
                left join coupon k on k.campaign_id = c.id left join orders o on o.id = k.used_order_id group by c.id order by c.id desc limit 100""")
            .query((rs, i) -> new Campaign(rs.getLong("id"), json.text(rs, "title"), json.text(rs, "body"), Audience.valueOf(rs.getString("audience")), Coupons.Kind.valueOf(rs.getString("kind")), rs.getInt("value"),
                Rows.id(rs, "product_id"), Rows.id(rs, "required_category_id"), rs.getInt("min_subtotal"), rs.getString("code"), Rows.instant(rs, "send_at"), Rows.instant(rs, "valid_until"),
                Rows.instant(rs, "sent_at"), rs.getInt("recipients"), rs.getInt("used"), rs.getInt("given"))).list();
    }

    /** Sa klientë ka çdo grup dhe sa prej tyre e marrin vërtet, pasi hiqen ata që i kanë fikur ofertat ose sapo morën një. */
    public List<AudienceSize> sizes() {
        return java.util.stream.Stream.of(Audience.values()).filter(a -> a != Audience.CODE).map(a -> new AudienceSize(a, count(a, false), count(a, true))).toList();
    }

    private int count(Audience audience, boolean reachable) {
        return db.sql("select count(*) from customer c where " + filter(audience) + (reachable ? REACHABLE : "")).param("days", settings.integer("offers.daysBetween")).query(Integer.class).single();
    }

    private static final String REACHABLE = """
        \sand c.offers_enabled and not exists (select 1 from notification n where n.customer_id = c.id and n.kind = 'OFFER' and n.created_at > now() - make_interval(days => :days))""";

    private static String filter(Audience audience) {
        return "c.deleted_at is null and :days is not null and " + switch (audience) {
            case INACTIVE_30_DAYS -> "exists (select 1 from orders o where o.customer_id = c.id) and not exists (select 1 from orders o where o.customer_id = c.id and o.created_at > now() - interval '30 days')";
            case WEEKLY -> "(select count(*) from orders o where o.customer_id = c.id and o.status = 'COMPLETED' and o.created_at > now() - interval '28 days') >= 4";
            case BIRTHDAY_MONTH -> "extract(month from c.birthday) = extract(month from now() at time zone 'Europe/Tirane')";
            case EVERYONE -> "true";
            case CODE -> "false";
        };
    }

    @Transactional
    public long create(Input in, Long staffId) {
        if (in.title.getOrDefault("sq", "").isBlank() || in.body.getOrDefault("sq", "").isBlank()) throw ApiException.bad("albanian_name_required");
        long id = db.sql("""
                insert into campaign (title, body, audience, kind, value, product_id, required_category_id, min_subtotal, code, send_at, valid_until, created_by)
                values (cast(? as jsonb), cast(? as jsonb), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning id""")
            .params(json.write(in.title), json.write(in.body), in.audience.name(), in.kind.name(), in.value, in.productId, in.requiredCategoryId, in.minSubtotal, in.code, BusinessTime.db(in.sendAt),
                BusinessTime.db(in.validUntil), staffId).query(Long.class).single();
        return id;
    }

    @Scheduled(fixedDelayString = "${app.offers.check-every:20s}", initialDelayString = "${app.offers.check-every:20s}")
    @Transactional
    public void sendDue() {
        for (Long id : db.sql("select id from campaign where sent_at is null and send_at <= now() order by id for update skip locked").query(Long.class).list()) send(list().stream().filter(c -> c.id == id).findFirst().orElseThrow());
    }

    private void send(Campaign campaign) {
        List<Long> recipients = campaign.audience == Audience.CODE ? List.of()
            : db.sql("select c.id from customer c where " + filter(campaign.audience) + REACHABLE).param("days", settings.integer("offers.daysBetween")).query(Long.class).list();
        for (Long customer : recipients) {
            grant(campaign, customer);
            notifications.add(customer, Notifications.Kind.OFFER, null, l -> text(campaign.title, l), l -> text(campaign.body, l));
        }
        db.sql("update campaign set sent_at = now(), recipients = ? where id = ?").params(recipients.size(), campaign.id).update();
    }

    @Transactional
    public void claimCode(long customerId, String code) {
        Campaign campaign = list().stream().filter(c -> code.trim().equalsIgnoreCase(c.code) && c.validUntil.isAfter(Instant.now()) && !c.sendAt.isAfter(Instant.now())).findFirst().orElseThrow(() -> ApiException.bad("code_unknown"));
        if (grant(campaign, customerId) == 0) throw ApiException.conflict("code_already_used");
    }

    private int grant(Campaign c, long customerId) {
        return db.sql("""
                insert into coupon (customer_id, campaign_id, title, body, kind, value, product_id, required_category_id, min_subtotal, valid_until)
                select :customer, id, title, body, kind, value, product_id, required_category_id, min_subtotal, valid_until from campaign where id = :id on conflict (customer_id, campaign_id) do nothing""")
            .param("customer", customerId).param("id", c.id).update();
    }

    private static String text(Map<String, String> values, String locale) {
        String value = values.get(locale);
        return value == null || value.isBlank() ? values.get("sq") : value;
    }
}
