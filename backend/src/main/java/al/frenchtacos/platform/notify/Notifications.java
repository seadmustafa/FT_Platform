package al.frenchtacos.platform.notify;

import al.frenchtacos.platform.common.Texts;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Shton njoftimin në kutinë e klientit brenda të njëjtit transaksion; dërgimi në telefon bëhet më pas. */
@Component
public class Notifications {
    private final JdbcClient db;

    Notifications(JdbcClient db) {
        this.db = db;
    }

    public enum Kind { ORDER, OFFER, REVIEW_REPLY }

    public void add(long customerId, Kind kind, UUID orderId, Function<String, String> title, Function<String, String> body) {
        record Row(String locale, boolean push) {}
        String preference = kind == Kind.OFFER ? "offers_enabled" : "order_updates_enabled";
        List<Row> customers = db.sql("select locale, " + preference + " as push from customer where id = ? and deleted_at is null").param(customerId).query(Row.class).list();
        for (Row c : customers) {
            String locale = Texts.supported(c.locale);
            db.sql("insert into notification (customer_id, kind, title, body, order_id, push_state) values (?, ?, ?, ?, ?, ?)")
                .params(customerId, kind.name(), title.apply(locale), body.apply(locale), orderId, c.push ? "QUEUED" : "SKIPPED").update();
        }
    }
}
