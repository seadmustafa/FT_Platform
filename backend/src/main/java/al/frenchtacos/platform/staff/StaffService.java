package al.frenchtacos.platform.staff;

import al.frenchtacos.platform.auth.Permission;
import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.auth.Sessions;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StaffService {
    private final JdbcClient db;
    private final PasswordEncoder encoder;
    private final Sessions sessions;
    private final Audit audit;

    StaffService(JdbcClient db, PasswordEncoder encoder, Sessions sessions, Audit audit) {
        this.db = db;
        this.encoder = encoder;
        this.sessions = sessions;
        this.audit = audit;
    }

    public record Person(long id, String username, String displayName, Role role, boolean active, boolean hasPin, List<Long> branchIds) {}

    /** Fjalëkalimi dhe PIN-i bosh nuk ndryshojnë gjatë përditësimit. */
    public record Save(@NotBlank @Pattern(regexp = "[a-z0-9._-]{3,40}") String username, @NotBlank @Size(max = 80) String displayName, @NotNull Role role,
                       @NotNull List<Long> branchIds, @Size(min = 8, max = 72) String password, @Pattern(regexp = "\\d{4,6}") String pin, boolean active) {}

    public List<Person> list() {
        return db.sql("select s.*, coalesce((select array_agg(branch_id order by branch_id) from staff_branch where staff_id = s.id), '{}') as branches from staff s order by active desc, display_name")
            .query((rs, i) -> new Person(rs.getLong("id"), rs.getString("username"), rs.getString("display_name"), Role.valueOf(rs.getString("role")),
                rs.getBoolean("active"), rs.getString("pin_hash") != null, List.of((Long[]) rs.getArray("branches").getArray()))).list();
    }

    @Transactional
    public Person create(StaffUser actor, Save body) {
        requireBranches(body);
        if (body.password == null && body.pin == null) throw ApiException.bad("secret_required");
        long id = db.sql("insert into staff (username, display_name, role, active) values (?, ?, ?, ?) returning id")
            .param(body.username).param(body.displayName).param(body.role.name()).param(body.active).query(Long.class).single();
        saveSecretsAndBranches(id, body);
        audit.record("staff.created", body.displayName, null, actor == null ? null : actor.id(), null, null, summary(body));
        return find(id);
    }

    @Transactional
    public Person update(StaffUser actor, long id, Save body) {
        Person before = find(id);
        requireBranches(body);
        if (id == actor.id() && (!body.active || body.role != before.role)) throw ApiException.bad("cannot_demote_self");
        db.sql("update staff set username = ?, display_name = ?, role = ?, active = ? where id = ?")
            .param(body.username).param(body.displayName).param(body.role.name()).param(body.active).param(id).update();
        saveSecretsAndBranches(id, body);
        if (!body.active || body.password != null) sessions.closeAllForStaff(id);
        audit.record("staff.updated", body.displayName, null, actor.id(), null,
            Map.of("role", before.role, "active", before.active, "branches", before.branchIds), summary(body));
        return find(id);
    }

    private Person find(long id) {
        return list().stream().filter(p -> p.id == id).findFirst().orElseThrow(ApiException::notFound);
    }

    private static void requireBranches(Save body) {
        if (!body.role.permissions.contains(Permission.ALL_BRANCHES) && body.role != Role.COURIER && body.branchIds.isEmpty()) throw ApiException.bad("branch_required");
    }

    private static Map<String, Object> summary(Save body) {
        return Map.of("role", body.role, "active", body.active, "branches", body.branchIds);
    }

    private void saveSecretsAndBranches(long id, Save body) {
        if (body.password != null) db.sql("update staff set password_hash = ? where id = ?").param(encoder.encode(body.password)).param(id).update();
        if (body.pin != null) db.sql("update staff set pin_hash = ? where id = ?").param(encoder.encode(body.pin)).param(id).update();
        db.sql("delete from staff_branch where staff_id = ?").param(id).update();
        for (Long branch : body.branchIds) db.sql("insert into staff_branch values (?, ?)").param(id).param(branch).update();
    }
}
