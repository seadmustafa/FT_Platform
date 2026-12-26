package al.frenchtacos.platform.notify;

import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.JsonNode;

/** Shërbimi push i Expo-s, për aplikacionin e klientit dhe të motoristit. */
@Component
public class ExpoPush {
    private static final Logger log = LoggerFactory.getLogger(ExpoPush.class);
    private final JdbcClient db;
    private final RestClient http = RestClient.create("https://exp.host");

    ExpoPush(JdbcClient db) {
        this.db = db;
    }

    /** Telefonat që e kanë hequr aplikacionin fshihen. */
    public boolean send(List<String> tokens, String title, String body, Map<String, ?> data) {
        List<Map<String, Object>> messages = tokens.stream().map(t -> Map.of("to", t, "title", title, "body", body, "sound", "default", "priority", "high", "data", data)).toList();
        try {
            JsonNode tickets = http.post().uri("/--/api/v2/push/send").body(messages).retrieve().body(JsonNode.class).path("data");
            for (int i = 0; i < tickets.size(); i++) {
                if ("DeviceNotRegistered".equals(tickets.path(i).path("details").path("error").asString(""))) {
                    db.sql("delete from push_token where token = ?").param(tokens.get(i)).update();
                    db.sql("delete from courier_push where token = ?").param(tokens.get(i)).update();
                }
            }
            return true;
        } catch (RestClientException e) {
            log.warn("Push failed: {}", e.getMessage());
            return false;
        }
    }
}
