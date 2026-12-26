package al.frenchtacos.platform.delivery;

import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.notify.ExpoPush;
import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Zgjon telefonin e motoristit për çdo ofertë dhe për çdo porosi që i cakton dikush. */
@Component
@ConditionalOnProperty("app.push.enabled")
class CourierPush {
    private final JdbcClient db;
    private final ExpoPush expo;
    private final Texts texts;

    CourierPush(JdbcClient db, ExpoPush expo, Texts texts) {
        this.db = db;
        this.expo = expo;
        this.texts = texts;
    }

    private record Fresh(long id, long courierId, String locale, int number, String branch, String street, boolean assigned) {}

    @Scheduled(fixedDelay = 1000)
    public void send() {
        List<Fresh> fresh = db.sql("""
            select f.id, f.courier_id, s.locale, o.number, b.name as branch, o.address->>'street' as street, f.assigned_by is not null as assigned from delivery_offer f
              join staff s on s.id = f.courier_id join orders o on o.id = f.order_id join branch b on b.id = o.branch_id where not f.pushed order by f.id limit 50""").query(Fresh.class).list();
        for (Fresh f : fresh) {
            // Shënohet para dërgimit: një ofertë e vonuar nuk vlen më.
            db.sql("update delivery_offer set pushed = true where id = ?").param(f.id).update();
            List<String> tokens = db.sql("select token from courier_push where staff_id = ?").param(f.courierId).query(String.class).list();
            String key = f.assigned ? "courier.assigned" : "courier.offer";
            if (!tokens.isEmpty()) expo.send(tokens, texts.get(f.locale, key + ".title", String.valueOf(f.number)), texts.get(f.locale, key + ".body", f.branch, f.street), Map.of());
        }
    }
}
