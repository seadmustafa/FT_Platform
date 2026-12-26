package al.frenchtacos.platform.notify;

import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Dërgon njoftimet në radhë te telefoni përmes shërbimit push të Expo-s. */
@Component
@ConditionalOnProperty("app.push.enabled")
class PushDispatcher {
    private final JdbcClient db;
    private final ExpoPush expo;

    PushDispatcher(JdbcClient db, ExpoPush expo) {
        this.db = db;
        this.expo = expo;
    }

    private record Queued(long id, long customerId, String title, String body, String orderId) {}

    @Scheduled(fixedDelay = 3000)
    @Transactional
    public void dispatch() {
        List<Queued> batch = db.sql("select id, customer_id, title, body, order_id::text from notification where push_state = 'QUEUED' order by id limit 90 for update skip locked").query(Queued.class).list();
        for (Queued n : batch) {
            List<String> tokens = db.sql("select token from push_token where customer_id = ?").param(n.customerId).query(String.class).list();
            String state = tokens.isEmpty() ? "SKIPPED" : expo.send(tokens, n.title, n.body, n.orderId == null ? Map.of() : Map.of("orderId", n.orderId)) ? "SENT" : "FAILED";
            db.sql("update notification set push_state = ? where id = ?").params(state, n.id).update();
        }
    }
}
