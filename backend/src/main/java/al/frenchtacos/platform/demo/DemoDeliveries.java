package al.frenchtacos.platform.demo;

import al.frenchtacos.platform.common.BusinessTime;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Dërgesat e sotme të provës, me katër motoristë në turn. Sara është e lirë dhe mund ta nisë turnin në aplikacion. */
@Component
@Profile("demo")
class DemoDeliveries {
    static final String[][] COURIERS = {{"ardit", "Ardit"}, {"erion", "Erion"}, {"gent", "Gent"}, {"klea", "Klea"}, {"sara", "Sara"}};
    private static final int ON_SHIFT = 4;
    private final JdbcTemplate jdbc;
    private final BusinessTime time;

    DemoDeliveries(JdbcTemplate jdbc, BusinessTime time) {
        this.jdbc = jdbc;
        this.time = time;
    }

    private static class Rider {
        long id;
        UUID shift;
        Instant freeAt;
        int busy;
    }

    private record Row(UUID id, long branchId, String status, int total, Instant accepted, Instant ready, Instant completed) {}

    void load() {
        Instant now = time.now();
        jdbc.update("""
            update orders o set address = jsonb_build_object('street', (array['Rr. Myslym Shyri','Rr. e Durrësit','Rr. Mihal Duri','Rr. Ismail Qemali','Rr. Vaso Pasha','Rr. Sami Frashëri','Rr. e Kavajës','Rr. Budi','Rr. Ali Demi'])[1 + abs(hashtext(o.id::text)) % 9],
                'entrance', '2', 'floor', '4', 'apartment', '14', 'landmark', (array['Ngjitur me farmacinë, dera jeshile','Përballë shkollës','Mbi dyqanin e luleve','Pallati i verdhë, pas parkimit'])[1 + abs(hashtext(o.id::text)) % 4],
                'lat', b.lat + (abs(hashtext(o.id::text || 'a')) % 100 - 50) * 0.0003, 'lng', b.lng + (abs(hashtext(o.id::text || 'b')) % 100 - 50) * 0.0004)
            from branch b where b.id = o.branch_id and o.fulfilment = 'DELIVERY' and o.business_day = ?""", time.today());
        List<Rider> riders = new ArrayList<>();
        Instant opened = now.minusSeconds(4 * 3600);
        for (int i = 0; i < ON_SHIFT; i++) {
            Rider r = new Rider();
            r.id = jdbc.queryForObject("select id from staff where username = ?", Long.class, COURIERS[i][0]);
            r.shift = UUID.randomUUID();
            r.freeAt = opened;
            jdbc.update("insert into courier_shift (id, courier_id, opening_float, lat, lng, seen_at, opened_at) select ?, ?, 2000, lat, lng, ?, ? from branch where id = ?", r.shift, r.id, BusinessTime.db(now), BusinessTime.db(opened), 1 + i * 2);
            riders.add(r);
        }
        List<Row> rows = jdbc.query("select * from orders where business_day = ? and fulfilment = 'DELIVERY' and channel <> 'WOLT' and status in ('PREPARING','READY','COMPLETED') order by accepted_at",
            (rs, i) -> new Row(rs.getObject("id", UUID.class), rs.getLong("branch_id"), rs.getString("status"), rs.getInt("total"), instant(rs.getObject("accepted_at", OffsetDateTime.class)), instant(rs.getObject("ready_at", OffsetDateTime.class)), instant(rs.getObject("completed_at", OffsetDateTime.class))), time.today());
        for (Row r : rows) {
            Rider rider = r.status.equals("PREPARING") ? null : riders.stream().filter(x -> x.busy == 0 && !x.freeAt.isAfter(r.accepted)).findFirst().orElse(null);
            boolean done = r.status.equals("COMPLETED");
            Instant left = r.ready == null ? null : r.ready.plusSeconds(90).isBefore(now) ? r.ready.plusSeconds(90) : now;
            String state = done ? "DELIVERED" : rider != null ? "ON_THE_WAY" : "WAITING";
            jdbc.update("""
                insert into delivery (order_id, branch_id, state, courier_id, shift_id, distance_km, created_at, offer_from, assigned_at, picked_up_at, left_at, delivered_at)
                select o.id, o.branch_id, ?, ?, ?, 1.2 + abs(hashtext(o.id::text)) % 20 / 10.0, ?, ?, ?, ?, ?, ? from orders o where o.id = ?""", state, rider == null ? null : rider.id, rider == null ? null : rider.shift, BusinessTime.db(r.accepted), BusinessTime.db(done ? r.accepted : now),
                rider == null ? null : BusinessTime.db(r.accepted), rider == null ? null : BusinessTime.db(left), rider == null ? null : BusinessTime.db(left), done ? BusinessTime.db(r.completed) : null, r.id);
            if (rider == null) continue;
            if (!done) {
                jdbc.update("update orders set status = 'OUT_FOR_DELIVERY' where id = ?", r.id);
                rider.busy++;
                continue;
            }
            rider.freeAt = r.completed.plusSeconds(120);
            jdbc.update("update orders set payment_method = 'CASH' where id = ?", r.id);
            jdbc.update("insert into payment (id, order_id, method, amount, staff_id, courier_shift_id, at) values (?, ?, 'CASH', ?, ?, ?, ?)", UUID.randomUUID(), r.id, r.total, rider.id, rider.shift, BusinessTime.db(r.completed));
        }
        // Paratë e mbledhura para më shumë se një ore janë dorëzuar tashmë.
        jdbc.update("""
            insert into cash_handover (id, shift_id, branch_id, amount, at, received_by, received_at, received)
            select gen_random_uuid(), p.courier_shift_id, o.branch_id, sum(p.amount), max(p.at) + interval '15 minutes', (select s.id from staff s join staff_branch b on b.staff_id = s.id where b.branch_id = o.branch_id and s.role = 'MANAGER' limit 1), max(p.at) + interval '16 minutes', sum(p.amount)
            from payment p join orders o on o.id = p.order_id where p.courier_shift_id is not null and p.at < ? group by p.courier_shift_id, o.branch_id""", BusinessTime.db(now.minusSeconds(3600)));
    }

    private static Instant instant(OffsetDateTime at) {
        return at == null ? null : at.toInstant();
    }
}
