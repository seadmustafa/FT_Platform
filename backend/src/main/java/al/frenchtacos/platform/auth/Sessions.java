package al.frenchtacos.platform.auth;

import al.frenchtacos.platform.common.BusinessTime;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Token të rastësishëm, të ruajtur vetëm si hash. Kur dikush largohet nga puna, sesioni i mbyllet menjëherë. */
@Component
public class Sessions {
    private static final SecureRandom RANDOM = new SecureRandom();
    private final JdbcClient db;
    private final BusinessTime time;

    public Sessions(JdbcClient db, BusinessTime time) {
        this.db = db;
        this.time = time;
    }

    public String openForStaff(long staffId, Duration lifetime) {
        String token = newToken();
        db.sql("insert into auth_session (token_hash, staff_id, expires_at) values (?, ?, ?)")
            .param(hash(token)).param(staffId).param(BusinessTime.db(time.now().plus(lifetime))).update();
        return token;
    }

    public String openForCustomer(long customerId, Duration lifetime) {
        String token = newToken();
        db.sql("insert into auth_session (token_hash, customer_id, expires_at) values (?, ?, ?)")
            .param(hash(token)).param(customerId).param(BusinessTime.db(time.now().plus(lifetime))).update();
        return token;
    }

    public void close(String token) {
        db.sql("delete from auth_session where token_hash = ?").param(hash(token)).update();
    }

    public void closeAllForStaff(long staffId) {
        db.sql("delete from auth_session where staff_id = ?").param(staffId).update();
    }

    @Scheduled(cron = "0 0 4 * * *", zone = "Europe/Tirane")
    void removeExpired() {
        db.sql("delete from auth_session where expires_at < now()").update();
    }

    public static String newToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
