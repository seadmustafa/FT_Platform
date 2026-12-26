package al.frenchtacos.platform.order;

import al.frenchtacos.platform.common.Settings;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Sa zgjat një dërgesë tani. Kur motoristët janë të zënë, koha që i thuhet klientit rritet vetë. */
@Component
public class DeliveryLoad {
    private static final int EXTRA_PER_ROUND = 10;
    private final JdbcClient db;
    private final Settings settings;

    DeliveryLoad(JdbcClient db, Settings settings) {
        this.db = db;
        this.settings = settings;
    }

    /** Pa asnjë motorist në turn mbetet koha e zakonshme: filiali mund të dërgojë edhe pa këtë sistem. */
    public int minutes() {
        return settings.integer("delivery.usualMinutes") + db.sql("""
            select case when c.n = 0 then 0 else d.n / c.n end from
              (select count(*)::int as n from courier_shift where closed_at is null and available) c,
              (select count(*)::int as n from delivery where state in ('WAITING','ASSIGNED','PICKED_UP','ON_THE_WAY') and offer_from <= now()) d""").query(Integer.class).single() * EXTRA_PER_ROUND;
    }
}
