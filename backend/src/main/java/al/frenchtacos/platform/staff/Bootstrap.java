package al.frenchtacos.platform.staff;

import al.frenchtacos.platform.auth.Role;
import java.util.List;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Krijon personin e parë të qendrës në një bazë bosh. */
@Component
@Order(1)
class Bootstrap implements ApplicationRunner {
    private final StaffService staff;
    private final JdbcClient db;
    private final String username;
    private final String password;

    Bootstrap(StaffService staff, JdbcClient db, @Value("${app.bootstrap.username}") String username, @Value("${app.bootstrap.password}") String password) {
        this.staff = staff;
        this.db = db;
        this.username = username;
        this.password = password;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (username.isBlank() || db.sql("select exists (select 1 from staff)").query(Boolean.class).single()) return;
        staff.create(null, new StaffService.Save(username, username, Role.HQ, List.of(), password, null, true));
        LoggerFactory.getLogger(Bootstrap.class).info("Created first HQ user '{}'", username);
    }
}
