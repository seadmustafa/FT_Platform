package al.frenchtacos.platform.delivery;

import al.frenchtacos.platform.common.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Leximi i dërgesave dhe i turneve të motoristëve. */
@Component
class Deliveries {
    private final JdbcClient db;

    Deliveries(JdbcClient db) {
        this.db = db;
    }

    enum State { WAITING, ASSIGNED, PICKED_UP, ON_THE_WAY, RETURNING, RETURNED, DELIVERED, CANCELLED }
    record Delivery(UUID orderId, long branchId, State state, Long courierId, UUID shiftId, Double distanceKm, Instant createdAt, Instant offerFrom, Instant assignedAt, Instant pickedUpAt, Instant leftAt,
                    Instant noAnswerAt, String noAnswerVia, Instant returnedAt, Instant deliveredAt) {}
    record Shift(UUID id, long courierId, String name, int openingFloat, boolean available, Double lat, Double lng, Instant seenAt, Instant openedAt) {}

    /** Vendimet për dërgesat merren një nga një, që dy motoristë të mos marrin të njëjtën porosi. Porosia bllokohet gjithmonë para kësaj. */
    void lock() {
        db.sql("select pg_advisory_xact_lock(hashtextextended('delivery', 0))").query(rs -> {});
    }

    Optional<Delivery> find(UUID orderId) {
        return db.sql("select * from delivery where order_id = ?").param(orderId).query(Deliveries::map).optional();
    }

    List<Delivery> open() {
        return db.sql("select * from delivery where state not in ('DELIVERED','CANCELLED') order by offer_from").query(Deliveries::map).list();
    }

    List<Delivery> since(Instant from) {
        return db.sql("select * from delivery where created_at >= ? or state not in ('DELIVERED','CANCELLED') order by created_at").param(al.frenchtacos.platform.common.BusinessTime.db(from)).query(Deliveries::map).list();
    }

    /** Ajo që motoristi ka tani në duar, sipas radhës së orës së premtuar. */
    List<Delivery> ofCourier(long courierId) {
        return db.sql("""
            select d.* from delivery d join orders o on o.id = d.order_id where d.courier_id = ? and d.state in ('ASSIGNED','PICKED_UP','ON_THE_WAY','RETURNING')
            order by coalesce(o.promised_at, d.assigned_at), o.number""").param(courierId).query(Deliveries::map).list();
    }

    List<Shift> shifts() {
        return db.sql("select h.*, s.display_name from courier_shift h join staff s on s.id = h.courier_id where h.closed_at is null order by h.opened_at").query(Deliveries::shift).list();
    }

    Optional<Shift> shift(long courierId) {
        return shifts().stream().filter(s -> s.courierId == courierId).findFirst();
    }

    /** Sa i detyrohet motoristi çdo filiali: ajo që mblodhi, pa ato që filiali i ka marrë. */
    Map<Long, Integer> owed(UUID shiftId) {
        Map<Long, Integer> owed = new TreeMap<>();
        db.sql("select o.branch_id, sum(p.amount)::int as total from payment p join orders o on o.id = p.order_id where p.courier_shift_id = ? group by 1").param(shiftId)
            .query(rs -> { owed.put(rs.getLong("branch_id"), rs.getInt("total")); });
        db.sql("select branch_id, sum(received)::int as total from cash_handover where shift_id = ? and received_at is not null group by 1").param(shiftId)
            .query(rs -> { owed.merge(rs.getLong("branch_id"), -rs.getInt("total"), Integer::sum); });
        owed.values().removeIf(v -> v == 0);
        return owed;
    }

    private static Shift shift(ResultSet rs, int row) throws SQLException {
        return new Shift(rs.getObject("id", UUID.class), rs.getLong("courier_id"), rs.getString("display_name"), rs.getInt("opening_float"), rs.getBoolean("available"), (Double) rs.getObject("lat"), (Double) rs.getObject("lng"),
            Rows.instant(rs, "seen_at"), Rows.instant(rs, "opened_at"));
    }

    private static Delivery map(ResultSet rs, int row) throws SQLException {
        return new Delivery(rs.getObject("order_id", UUID.class), rs.getLong("branch_id"), State.valueOf(rs.getString("state")), Rows.id(rs, "courier_id"), rs.getObject("shift_id", UUID.class), (Double) rs.getObject("distance_km"),
            Rows.instant(rs, "created_at"), Rows.instant(rs, "offer_from"), Rows.instant(rs, "assigned_at"), Rows.instant(rs, "picked_up_at"), Rows.instant(rs, "left_at"), Rows.instant(rs, "no_answer_at"), rs.getString("no_answer_via"),
            Rows.instant(rs, "returned_at"), Rows.instant(rs, "delivered_at"));
    }
}
