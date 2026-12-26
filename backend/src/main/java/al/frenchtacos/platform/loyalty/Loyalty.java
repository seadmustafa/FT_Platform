package al.frenchtacos.platform.loyalty;

import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.notify.Notifications;
import al.frenchtacos.platform.order.OrderModel.Fulfilment;
import al.frenchtacos.platform.order.OrderModel.Order;
import al.frenchtacos.platform.order.OrderModel.Status;
import al.frenchtacos.platform.order.OrderService.StatusChanged;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Pikët, shpërblimet dhe njoftimet që lidhen me rrjedhën e porosisë. */
@Service
public class Loyalty {
    private static final DateTimeFormatter HOUR = DateTimeFormatter.ofPattern("HH:mm").withZone(BusinessTime.TIRANA);
    private final JdbcClient db;
    private final Json json;
    private final Settings settings;
    private final Coupons coupons;
    private final Notifications notifications;
    private final Texts texts;
    private final BusinessTime time;

    Loyalty(JdbcClient db, Json json, Settings settings, Coupons coupons, Notifications notifications, Texts texts, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.settings = settings;
        this.coupons = coupons;
        this.notifications = notifications;
        this.texts = texts;
        this.time = time;
    }

    public record Reward(long id, long productId, Map<String, String> name, String art, int points) {}
    public record Entry(int delta, String reason, Integer orderNumber, Instant at) {}

    public int balance(long customerId) {
        return db.sql("select coalesce(sum(delta), 0) from points_entry where customer_id = ?").param(customerId).query(Integer.class).single();
    }

    public List<Entry> history(long customerId) {
        return db.sql("select e.delta, e.reason, o.number, e.at from points_entry e left join orders o on o.id = e.order_id where e.customer_id = ? order by e.id desc limit 30").param(customerId)
            .query((rs, i) -> new Entry(rs.getInt("delta"), rs.getString("reason"), Rows.integer(rs, "number"), Rows.instant(rs, "at"))).list();
    }

    public List<Reward> rewards() {
        return db.sql("select r.id, r.product_id, r.points, p.name, p.art from reward r join product p on p.id = r.product_id where r.active and p.active order by r.points")
            .query((rs, i) -> new Reward(rs.getLong("id"), rs.getLong("product_id"), json.text(rs, "name"), rs.getString("art"), rs.getInt("points"))).list();
    }

    /** Këmben pikët me një kupon që vlen 30 ditë. */
    @Transactional
    public void redeem(long customerId, long rewardId) {
        db.sql("select 1 from customer where id = ? for update").param(customerId).query(Integer.class).single();
        Reward reward = rewards().stream().filter(r -> r.id == rewardId).findFirst().orElseThrow(ApiException::notFound);
        if (balance(customerId) < reward.points) throw ApiException.bad("not_enough_points");
        db.sql("insert into points_entry (customer_id, delta, reason) values (?, ?, 'REDEEMED')").params(customerId, -reward.points).update();
        Map<String, String> title = texts.all(l -> texts.get(l, "reward.title", reward.name.getOrDefault(l, reward.name.get("sq"))));
        Map<String, String> body = texts.all(l -> texts.get(l, "reward.body", reward.points));
        db.sql("insert into coupon (customer_id, reward_id, title, body, kind, product_id, valid_until) values (?, ?, cast(? as jsonb), cast(? as jsonb), 'FREE_PRODUCT', ?, ?)")
            .params(customerId, rewardId, json.write(title), json.write(body), reward.productId, BusinessTime.db(time.now().plus(Duration.ofDays(30)))).update();
    }

    @EventListener
    void onStatus(StatusChanged event) {
        Order order = event.order();
        if (order.customerId() == null) return;
        if (order.status() == Status.COMPLETED) earn(order);
        if (order.status() == Status.CANCELLED || order.status() == Status.REJECTED) {
            coupons.release(order.id());
            reverse(order);
        }
        announce(order);
    }

    private void earn(Order order) {
        int points = (order.subtotal() - order.discount()) / settings.integer("points.lekPerPoint");
        if (points <= 0) return;
        db.sql("insert into points_entry (customer_id, order_id, delta, reason) values (?, ?, ?, 'EARNED')").params(order.customerId(), order.id(), points).update();
        int balance = balance(order.customerId());
        notifications.add(order.customerId(), Notifications.Kind.ORDER, order.id(), l -> texts.get(l, "order.points.title", points), l -> texts.get(l, "order.points.body", Texts.lek(balance)));
    }

    private void reverse(Order order) {
        db.sql("insert into points_entry (customer_id, order_id, delta, reason) select customer_id, order_id, -delta, 'REVERSED' from points_entry where order_id = ? and reason = 'EARNED'").param(order.id()).update();
    }

    private void announce(Order order) {
        String key = switch (order.status()) {
            case PREPARING -> "order.accepted";
            case READY -> order.fulfilment() == Fulfilment.DELIVERY ? null : "order.ready";
            case OUT_FOR_DELIVERY -> "order.out";
            case REJECTED -> "order.rejected";
            case CANCELLED -> "order.cancelled";
            default -> null;
        };
        if (key == null) return;
        String branch = db.sql("select name from branch where id = ?").param(order.branchId()).query(String.class).single();
        String at = order.promisedAt() == null ? "" : HOUR.format(order.promisedAt());
        notifications.add(order.customerId(), Notifications.Kind.ORDER, order.id(), l -> texts.get(l, key + ".title", String.valueOf(order.number())),
            l -> texts.get(l, key + ".body", String.valueOf(order.number()), at, branch, Texts.lek(order.total()), order.rejectReason() == null ? "" : texts.get(l, "reject." + order.rejectReason())));
    }
}
