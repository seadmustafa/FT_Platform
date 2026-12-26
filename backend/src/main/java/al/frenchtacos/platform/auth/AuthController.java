package al.frenchtacos.platform.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.time.Duration;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
class AuthController {
    private final StaffAccounts accounts;
    private final Sessions sessions;
    private final JdbcClient db;

    AuthController(StaffAccounts accounts, Sessions sessions, JdbcClient db) {
        this.accounts = accounts;
        this.sessions = sessions;
        this.db = db;
    }

    record Login(@NotBlank String username, @NotBlank String password) {}
    record LoggedIn(String token, Me user) {}
    record Me(StaffUser staff, Set<Permission> permissions) {}
    record Locale(@Pattern(regexp = "[a-z]{2}") String locale) {}

    @PostMapping("/login")
    LoggedIn login(@Valid @RequestBody Login body) {
        StaffUser user = accounts.byPassword(body.username, body.password);
        return new LoggedIn(sessions.openForStaff(user.id(), Duration.ofDays(14)), me(user));
    }

    @GetMapping("/me")
    Me me(@AuthenticationPrincipal StaffUser user) {
        return new Me(user, user.role().permissions);
    }

    @PutMapping("/locale")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void locale(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody Locale body) {
        db.sql("update staff set locale = ? where id = ?").param(body.locale).param(user.id()).update();
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request) {
        sessions.close(TokenFilter.token(request));
    }
}
