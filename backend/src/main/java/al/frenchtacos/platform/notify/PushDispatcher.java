package al.frenchtacos.platform.notify;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.JsonNode;

/** Dërgon njoftimet në radhë te telefoni përmes shërbimit push të Expo-s. */
@Component
@ConditionalOnProperty("app.push.enabled")
class PushDispatcher {
    private static final Logger log = LoggerFactory.getLogger(PushDispatcher.class);
    private final JdbcClient db;
    private final RestClient http = RestClient.create("https://exp.host");

    PushDispatcher(JdbcClient db) {
        this.db = db;
    }

    private record Queued(long id, long customerId, String title, String body, String orderId) {}

    @Scheduled(fixedDelay = 3000)
    @Transactional
    public void dispatch() {
        List<Queued> batch = db.sql("select id, customer_id, title, body, order_id::text from notification where push_state = 'QUEUED' order by id limit 90 for update skip locked").query(Queued.class).list();
        for (Queued n : batch) {
            List<String> tokens = db.sql("select token from push_token where customer_id = ?").param(n.customerId).query(String.class).list();
            String state = tokens.isEmpty() ? "SKIPPED" : send(n, tokens) ? "SENT" : "FAILED";
            db.sql("update notification set push_state = ? where id = ?").params(state, n.id).update();
        }
    }

    private boolean send(Queued n, List<String> tokens) {
        List<Map<String, Object>> messages = new ArrayList<>();
        for (String token : tokens) {
            messages.add(Map.of("to", token, "title", n.title, "body", n.body, "sound", "default", "data", n.orderId == null ? Map.of() : Map.of("orderId", n.orderId)));
        }
        try {
            JsonNode tickets = http.post().uri("/--/api/v2/push/send").body(messages).retrieve().body(JsonNode.class).path("data");
            for (int i = 0; i < tickets.size(); i++) {
                if ("DeviceNotRegistered".equals(tickets.path(i).path("details").path("error").asString(""))) {
                    db.sql("delete from push_token where token = ?").param(tokens.get(i)).update();
                }
            }
            return true;
        } catch (RestClientException e) {
            log.warn("Push failed: {}", e.getMessage());
            return false;
        }
    }
}
