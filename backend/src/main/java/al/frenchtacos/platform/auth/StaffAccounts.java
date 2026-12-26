package al.frenchtacos.platform.auth;

import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Rows;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** Leximi i llogarive dhe kontrolli i fjalëkalimit ose PIN-it, me bllokim pas pesë provash të gabuara. */
@Component
public class StaffAccounts {
    private static final int MAX_ATTEMPTS = 5;
    private static final Duration LOCK = Duration.ofMinutes(5);
    private static final String SELECT = """
        select s.*, coalesce((select array_agg(branch_id order by branch_id) from staff_branch where staff_id = s.id), '{}') as branches
        from staff s
        """;
    private final JdbcClient db;
    private final PasswordEncoder encoder;
    private final BusinessTime time;
    private final String dummyHash;

    public StaffAccounts(JdbcClient db, PasswordEncoder encoder, BusinessTime time) {
        this.db = db;
        this.encoder = encoder;
        this.time = time;
        this.dummyHash = encoder.encode("no-such-user");
    }

    public Optional<StaffUser> byToken(String token) {
        return db.sql(SELECT + " join auth_session a on a.staff_id = s.id where a.token_hash = ? and a.expires_at > now() and s.active")
            .param(Sessions.hash(token)).query(StaffAccounts::user).optional();
    }

    public Optional<StaffUser> byId(long id) {
        return db.sql(SELECT + " where s.id = ?").param(id).query(StaffAccounts::user).optional();
    }

    public Optional<StaffUser> active(long id) {
        return db.sql(SELECT + " where s.id = ? and s.active").param(id).query(StaffAccounts::user).optional();
    }

    public StaffUser byPassword(String username, String password) {
        Secret account = db.sql(SELECT + " where s.username = ? and s.active").param(username.trim().toLowerCase())
            .query((rs, i) -> secret(rs, "password_hash")).optional().orElse(null);
        if (account == null) {
            // E njëjta kohë përgjigjeje edhe kur përdoruesi nuk ekziston.
            encoder.matches(password, dummyHash);
            throw ApiException.unauthorized("bad_credentials");
        }
        return verify(account, password, "bad_credentials");
    }

    public StaffUser byPin(long staffId, String pin) {
        Secret account = db.sql(SELECT + " where s.id = ? and s.active").param(staffId)
            .query((rs, i) -> secret(rs, "pin_hash")).optional().orElseThrow(() -> ApiException.unauthorized("bad_pin"));
        return verify(account, pin, "bad_pin");
    }

    private StaffUser verify(Secret account, String secret, String error) {
        if (account.lockedUntil != null && account.lockedUntil.isAfter(time.now())) throw ApiException.unauthorized("locked");
        if (account.hash == null || !encoder.matches(secret, account.hash)) {
            registerFailure(account.user.id());
            throw ApiException.unauthorized(error);
        }
        if (account.failedAttempts > 0) {
            db.sql("update staff set failed_attempts = 0, locked_until = null where id = ?").param(account.user.id()).update();
        }
        return account.user;
    }

    private void registerFailure(long id) {
        db.sql("""
                update staff set failed_attempts = case when failed_attempts + 1 >= :max then 0 else failed_attempts + 1 end,
                  locked_until = case when failed_attempts + 1 >= :max then cast(:until as timestamptz) else locked_until end
                where id = :id""")
            .param("max", MAX_ATTEMPTS).param("until", BusinessTime.db(time.now().plus(LOCK))).param("id", id).update();
    }

    private record Secret(StaffUser user, String hash, int failedAttempts, Instant lockedUntil) {}

    private static Secret secret(ResultSet rs, String column) throws SQLException {
        return new Secret(user(rs, 0), rs.getString(column), rs.getInt("failed_attempts"), Rows.instant(rs, "locked_until"));
    }

    static StaffUser user(ResultSet rs, int row) throws SQLException {
        Array branches = rs.getArray("branches");
        return new StaffUser(rs.getLong("id"), rs.getString("username"), rs.getString("display_name"),
            Role.valueOf(rs.getString("role")), rs.getString("locale"), List.of((Long[]) branches.getArray()));
    }
}
