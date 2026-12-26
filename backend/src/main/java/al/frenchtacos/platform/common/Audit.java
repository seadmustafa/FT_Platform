package al.frenchtacos.platform.common;

import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Historiku i veprimeve. Tabela pranon vetëm shtime; ndryshimin dhe fshirjen i ndalon vetë baza. */
@Component
public class Audit {
    private final JdbcClient db;
    private final Json json;

    public Audit(JdbcClient db, Json json) {
        this.db = db;
        this.json = json;
    }

    public void record(String action, String subject, Long branchId, Long staffId, Long approvedBy, Map<String, ?> before, Map<String, ?> after) {
        db.sql("""
                insert into audit_log (action, subject, branch_id, staff_id, approved_by, before, after)
                values (:action, :subject, :branch, :staff, :approved, cast(:before as jsonb), cast(:after as jsonb))""")
            .param("action", action).param("subject", subject).param("branch", branchId).param("staff", staffId)
            .param("approved", approvedBy).param("before", json.write(before)).param("after", json.write(after))
            .update();
    }
}
