package al.frenchtacos.platform.pos;

import al.frenchtacos.platform.auth.Sessions;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Arkat, ekranet e kuzhinës dhe të sallës. Pajisja lidhet një herë nga përgjegjësi; pastaj stafi hyn vetëm me PIN. */
@Component
public class Devices {
    public enum Kind { TILL, KITCHEN, HALL }
    public record Device(long id, long branchId, Kind kind, String name, String series, Integer numberFrom, Integer numberTo, boolean active, Instant lastSeenAt) {}
    public record Paired(String token, Device device) {}

    /** Dy arka për filial, secila me numrat e veta, që edhe pa internet të mos thirret i njëjti numër dy herë. */
    private static final int[][] NUMBERS = {{1, 29}, {30, 59}};
    private final JdbcClient db;
    private final Audit audit;

    Devices(JdbcClient db, Audit audit) {
        this.db = db;
        this.audit = audit;
    }

    @Transactional
    public Paired pair(long branchId, Kind kind, String name, StaffUser by) {
        db.sql("select 1 from branch where id = ? for update").param(branchId).query(Integer.class).optional().orElseThrow(ApiException::notFound);
        String series = null;
        int[] numbers = null;
        if (kind == Kind.TILL) {
            List<Integer> taken = db.sql("select number_from from device where branch_id = ? and kind = 'TILL' and token_hash is not null").param(branchId).query(Integer.class).list();
            for (int[] band : NUMBERS) if (numbers == null && !taken.contains(band[0])) numbers = band;
            if (numbers == null) throw ApiException.conflict("too_many_tills");
            // Seria rritet gjithmonë: një arkë e zëvendësuar nuk e vazhdon numërimin e së vjetrës.
            series = db.sql("select b.code || '-' || (select count(*) + 1 from device d where d.branch_id = b.id and d.kind = 'TILL') from branch b where b.id = ?").param(branchId).query(String.class).single();
        }
        String token = Sessions.newToken();
        long id = db.sql("insert into device (branch_id, kind, name, series, number_from, number_to, token_hash, created_by) values (?, ?, ?, ?, ?, ?, ?, ?) returning id")
            .params(branchId, kind.name(), name, series, numbers == null ? null : numbers[0], numbers == null ? null : numbers[1], Sessions.hash(token), by.id()).query(Long.class).single();
        audit.record("device.paired", name, branchId, by.id(), null, null, Map.of("kind", kind));
        return new Paired(token, db.sql("select * from device where id = ?").param(id).query(Devices::map).single());
    }

    public Device byToken(String token) {
        if (token == null || token.isBlank()) throw ApiException.unauthorized("device_unknown");
        return db.sql("update device set last_seen_at = now() where token_hash = ? returning *").param(Sessions.hash(token)).query(Devices::map).optional().orElseThrow(() -> ApiException.unauthorized("device_unknown"));
    }

    public Device till(String token, StaffUser user) {
        Device device = byToken(token);
        if (device.kind != Kind.TILL) throw ApiException.forbidden("device_unknown");
        user.requireBranch(device.branchId);
        return device;
    }

    public List<Device> list(Long[] branches) {
        return db.sql("select * from device where token_hash is not null and (cast(:branches as bigint[]) is null or branch_id = any(:branches)) order by branch_id, kind, id").param("branches", branches).query(Devices::map).list();
    }

    @Transactional
    public void unpair(long id, StaffUser by) {
        Device device = db.sql("select * from device where id = ? and token_hash is not null for update").param(id).query(Devices::map).optional().orElseThrow(ApiException::notFound);
        by.requireBranch(device.branchId);
        if (db.sql("select exists (select 1 from shift where device_id = ? and closed_at is null)").param(id).query(Boolean.class).single()) throw ApiException.conflict("shift_open");
        db.sql("update device set token_hash = null where id = ?").param(id).update();
        audit.record("device.removed", device.name, device.branchId, by.id(), null, Map.of("kind", device.kind), null);
    }

    private static Device map(ResultSet rs, int row) throws SQLException {
        return new Device(rs.getLong("id"), rs.getLong("branch_id"), Kind.valueOf(rs.getString("kind")), rs.getString("name"), rs.getString("series"), Rows.integer(rs, "number_from"), Rows.integer(rs, "number_to"),
            rs.getString("token_hash") != null, Rows.instant(rs, "last_seen_at"));
    }
}
