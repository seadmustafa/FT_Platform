package al.frenchtacos.platform.alert;

import al.frenchtacos.platform.auth.Permission;
import al.frenchtacos.platform.auth.StaffAccounts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.order.OrderModel.Order;
import al.frenchtacos.platform.order.OrderModel.Status;
import al.frenchtacos.platform.order.OrderService;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;

/** Ngjarjet që meritojnë vëmendjen e përgjegjësit. Çdo person zgjedh vetë çfarë i vjen dhe nga cila shumë e lart. */
@Service
public class Alerts {
    private static final Logger log = LoggerFactory.getLogger(Alerts.class);
    private final JdbcClient db;
    private final Json json;
    private final Texts texts;
    private final Settings settings;
    private final StaffAccounts accounts;
    private final Branches branches;
    private final WebPush push;
    private final BusinessTime time;

    Alerts(JdbcClient db, Json json, Texts texts, Settings settings, StaffAccounts accounts, Branches branches, WebPush push, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.texts = texts;
        this.settings = settings;
        this.accounts = accounts;
        this.branches = branches;
        this.push = push;
        this.time = time;
    }

    public enum Kind { CANCELLATION, TILL_OFFLINE, CASH_DIFFERENCE, STOCK_LOW, STOCK_MISSING, PRICE_UP, LOW_REVIEW, FISCAL_LATE, WEEKLY_REPORT, NEW_ORDER, DELIVERY_WAITING, DELIVERY_RETURNED, DELIVERY_PROBLEM, COURIER_CASH }
    public record Alert(long id, Kind kind, Long branchId, String branch, String title, String body, Instant at, boolean unread) {}
    public record Preference(int cancelOver, Set<Kind> muted) {}
    public record Inbox(List<Alert> alerts, int unread, Preference preference) {}
    private record Row(long id, Kind kind, Long branchId, String branch, Map<String, Object> data, Instant at) {}

    /** I njëjti çelës njoftohet vetëm një herë, sado herë të kontrollohet. */
    public void raise(String key, Kind kind, Long branchId, Map<String, ?> data) {
        db.sql("insert into alert (key, kind, branch_id, data, at) values (?, ?, ?, cast(? as jsonb), ?) on conflict (key) do nothing").params(key, kind.name(), branchId, json.write(data), BusinessTime.db(time.now())).update();
    }

    @EventListener
    void onStatus(OrderService.StatusChanged event) {
        Order order = event.order();
        if (order.status() == Status.CANCELLED) {
            raise("cancel:" + order.id(), Kind.CANCELLATION, order.branchId(), Map.of("number", order.number(), "total", order.total(), "person", order.cancellation().requestedBy()));
        }
        // Një rresht për çdo porosi ruhet vetëm kur dikush e ka kërkuar.
        if (event.from() == null && db.sql("select exists (select 1 from alert_preference where not 'NEW_ORDER' = any(muted))").query(Boolean.class).single()) {
            raise("order:" + order.id(), Kind.NEW_ORDER, order.branchId(), Map.of("number", order.number(), "total", order.total()));
        }
    }

    // ---------- kontrollet me orar ----------

    @Scheduled(fixedDelayString = "${app.alerts.check-every:60s}", initialDelayString = "${app.alerts.check-every:60s}")
    public void check() {
        Instant now = time.now();
        offlineTills(now);
        lowStock(now);
        db.sql("select f.branch_id, min(f.issued_at) as oldest, count(*) as n from fiscal_document f where f.state = 'QUEUED' and f.issued_at < ? group by 1").param(BusinessTime.db(now.minus(Duration.ofHours(24)))).query(rs -> {
            raise("fiscal:" + rs.getLong("branch_id") + ":" + time.today(), Kind.FISCAL_LATE, rs.getLong("branch_id"), Map.of("count", rs.getInt("n")));
        });
        db.sql("select r.order_id, r.food, r.comment, o.number, o.branch_id from review r join orders o on o.id = r.order_id where r.food <= 2 and r.created_at > ?").param(BusinessTime.db(now.minus(Duration.ofDays(1)))).query(rs -> {
            raise("review:" + rs.getString("order_id"), Kind.LOW_REVIEW, rs.getLong("branch_id"), Map.of("number", rs.getInt("number"), "stars", rs.getInt("food")));
        });
    }

    /** Vetëm arkat që kanë punuar sot dhe vetëm kur filiali është i hapur. */
    private void offlineTills(Instant now) {
        int minutes = settings.integer("alert.offlineMinutes");
        record Till(long id, long branchId, String name, Instant seen) {}
        List<Till> silent = db.sql("select id, branch_id, name, last_seen_at from device where kind = 'TILL' and token_hash is not null and last_seen_at between ? and ?")
            .params(BusinessTime.db(BusinessTime.startOf(time.today())), BusinessTime.db(now.minus(Duration.ofMinutes(minutes))))
            .query((rs, i) -> new Till(rs.getLong("id"), rs.getLong("branch_id"), rs.getString("name"), Rows.instant(rs, "last_seen_at"))).list();
        for (Till till : silent) {
            if (Branches.opening(branches.get(till.branchId), now).open()) {
                raise("offline:" + till.id + ":" + till.seen.getEpochSecond(), Kind.TILL_OFFLINE, till.branchId, Map.of("device", till.name, "minutes", minutes));
            }
        }
    }

    /** Një artikull kryesor që nuk mjafton as për sot, një herë në ditë. */
    private void lowStock(Instant now) {
        db.sql("""
                select l.branch_id, i.id, i.name from stock_level l join ingredient i on i.id = l.ingredient_id and i.daily and i.active
                  join lateral (select -sum(quantity) / 7 as per_day from stock_entry e where e.branch_id = l.branch_id and e.ingredient_id = l.ingredient_id and e.kind in ('SALE','RETURN') and e.at > :since) u on true
                where l.counted_at is not null and u.per_day > 0 and l.quantity < u.per_day""").param("since", BusinessTime.db(now.minus(Duration.ofDays(7)))).query(rs -> {
            raise("low:" + rs.getLong("branch_id") + ":" + rs.getLong("id") + ":" + time.today(), Kind.STOCK_LOW, rs.getLong("branch_id"), Map.of("name", json.text(rs, "name")));
        });
    }

    @Scheduled(cron = "0 0 9 * * MON", zone = "Europe/Tirane")
    public void weeklyReport() {
        LocalDate week = time.today().minusWeeks(1);
        raise("week:" + week, Kind.WEEKLY_REPORT, null, Map.of());
    }

    // ---------- leximi ----------

    public Inbox inbox(StaffUser user, String locale) {
        Preference preference = preference(user.id());
        long read = db.sql("select read_until from alert_preference where staff_id = ?").param(user.id()).query(Long.class).optional().orElse(0L);
        List<Alert> alerts = visible(user, preference, 0, 60).stream().map(r -> text(r, locale, r.id > read)).toList();
        return new Inbox(alerts, (int) alerts.stream().filter(Alert::unread).count(), preference);
    }

    private List<Row> visible(StaffUser user, Preference preference, long after, int limit) {
        return db.sql("""
                select a.*, b.name as branch from alert a left join branch b on b.id = a.branch_id
                where a.id > :after and (cast(:branches as bigint[]) is null or a.branch_id is null or a.branch_id = any(:branches)) and not a.kind = any(:muted)
                  and (a.kind <> 'CANCELLATION' or (a.data->>'total')::int >= :over) order by a.id desc limit :limit""")
            .param("after", after).param("branches", user.branchFilter(null)).param("muted", preference.muted.stream().map(Kind::name).toArray(String[]::new)).param("over", preference.cancelOver).param("limit", limit)
            .query((rs, i) -> new Row(rs.getLong("id"), Kind.valueOf(rs.getString("kind")), Rows.id(rs, "branch_id"), rs.getString("branch"), json.read(rs.getString("data"), new TypeReference<Map<String, Object>>() {}), Rows.instant(rs, "at"))).list();
    }

    private Alert text(Row r, String locale, boolean unread) {
        Object[] args = switch (r.kind) {
            case CANCELLATION -> new Object[] {r.data.get("number"), lek(r.data.get("total")), r.data.get("person")};
            case TILL_OFFLINE -> new Object[] {r.data.get("device"), r.data.get("minutes")};
            case CASH_DIFFERENCE -> new Object[] {lek(r.data.get("difference")), r.data.get("person")};
            case STOCK_LOW -> new Object[] {name(r.data.get("name"), locale)};
            case STOCK_MISSING -> new Object[] {lek(r.data.get("total")), r.data.get("person")};
            case PRICE_UP -> new Object[] {name(r.data.get("name"), locale), String.valueOf(r.data.get("percent")), r.data.get("supplier")};
            case LOW_REVIEW -> new Object[] {r.data.get("number"), r.data.get("stars")};
            case FISCAL_LATE -> new Object[] {r.data.get("count")};
            case NEW_ORDER -> new Object[] {r.data.get("number"), lek(r.data.get("total"))};
            case DELIVERY_WAITING -> new Object[] {r.data.get("number"), r.data.get("minutes")};
            case DELIVERY_RETURNED -> new Object[] {r.data.get("number"), r.data.get("person")};
            case DELIVERY_PROBLEM -> new Object[] {r.data.get("number"), r.data.get("person"), lek(r.data.get("total"))};
            case COURIER_CASH -> new Object[] {lek(r.data.get("difference")), r.data.get("person")};
            case WEEKLY_REPORT -> new Object[0];
        };
        String key = "alert." + r.kind.name();
        return new Alert(r.id, r.kind, r.branchId, r.branch, texts.get(locale, key + ".title", args), texts.get(locale, key + ".body", args), r.at, unread);
    }

    private static String lek(Object value) {
        return Texts.lek(((Number) value).intValue());
    }

    private static Object name(Object value, String locale) {
        Map<?, ?> name = (Map<?, ?>) value;
        return name.get(locale) == null ? name.get("sq") : name.get(locale);
    }

    public Preference preference(long staffId) {
        return db.sql("select * from alert_preference where staff_id = ?").param(staffId)
            .query((rs, i) -> new Preference(rs.getInt("cancel_over"), Arrays.stream((String[]) rs.getArray("muted").getArray()).map(Kind::valueOf).collect(java.util.stream.Collectors.toSet()))).optional().orElse(new Preference(1000, Set.of(Kind.NEW_ORDER)));
    }

    public void save(long staffId, Preference preference) {
        db.sql("insert into alert_preference (staff_id, cancel_over, muted) values (:id, :over, :muted) on conflict (staff_id) do update set cancel_over = :over, muted = :muted")
            .param("id", staffId).param("over", preference.cancelOver).param("muted", preference.muted.stream().map(Kind::name).toArray(String[]::new)).update();
    }

    public void read(long staffId) {
        db.sql("insert into alert_preference (staff_id, read_until) select ?, coalesce(max(id), 0) from alert on conflict (staff_id) do update set read_until = excluded.read_until").param(staffId).update();
    }

    // ---------- dërgimi në telefon ----------

    @Scheduled(fixedDelayString = "${app.alerts.push-every:3s}")
    public void deliver() {
        List<Long> waiting = db.sql("select id from alert where not pushed order by id limit 50").query(Long.class).list();
        if (waiting.isEmpty()) return;
        // Shënohen para se të dërgohen: një njoftim i humbur është më mirë se i njëjti njoftim pa fund.
        db.sql("update alert set pushed = true where id = any(?)").param(waiting.toArray(Long[]::new)).update();
        Map<StaffUser, List<WebPush.Subscription>> people = new LinkedHashMap<>();
        for (WebPush.Subscription s : push.subscriptions()) {
            accounts.active(s.staffId()).filter(u -> u.can(Permission.VIEW_REVENUE)).ifPresent(u -> people.computeIfAbsent(u, k -> new java.util.ArrayList<>()).add(s));
        }
        people.forEach((user, subscriptions) -> {
            for (Row row : visible(user, preference(user.id()), waiting.getFirst() - 1, 50)) {
                if (!waiting.contains(row.id)) continue;
                for (WebPush.Subscription s : subscriptions) {
                    Alert alert = text(row, s.locale(), true);
                    try {
                        push.send(s, json.write(Map.of("title", alert.title, "body", (alert.branch == null ? "" : alert.branch + ". ") + alert.body)));
                    } catch (RuntimeException e) {
                        log.warn("Alert {} not pushed: {}", row.id, e.getMessage());
                    }
                }
            }
        });
    }
}
