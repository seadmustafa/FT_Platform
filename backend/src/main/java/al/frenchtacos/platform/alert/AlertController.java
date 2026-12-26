package al.frenchtacos.platform.alert;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.Texts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/alerts")
@PreAuthorize("hasAuthority('VIEW_REVENUE')")
class AlertController {
    private final Alerts alerts;
    private final WebPush push;

    AlertController(Alerts alerts, WebPush push) {
        this.alerts = alerts;
        this.push = push;
    }

    record PreferenceInput(@Min(0) @Max(1_000_000) int cancelOver, @NotNull Set<Alerts.Kind> muted) {}
    record PushInput(@NotBlank @Size(max = 1000) String endpoint, @NotBlank @Size(max = 200) String p256dh, @NotBlank @Size(max = 60) String auth, String locale) {}
    record Endpoint(@NotBlank String endpoint) {}

    @GetMapping
    Alerts.Inbox inbox(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) String locale) {
        return alerts.inbox(user, Texts.supported(locale));
    }

    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void read(@AuthenticationPrincipal StaffUser user) {
        alerts.read(user.id());
    }

    @PutMapping("/preference")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void preference(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid PreferenceInput in) {
        alerts.save(user.id(), new Alerts.Preference(in.cancelOver, in.muted));
    }

    @GetMapping("/push")
    Map<String, String> key() {
        return Map.of("key", push.publicKey());
    }

    @PostMapping("/push")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void subscribe(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid PushInput in) {
        push.subscribe(new WebPush.Subscription(in.endpoint, user.id(), in.p256dh, in.auth, Texts.supported(in.locale)));
    }

    @PostMapping("/push/off")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unsubscribe(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Endpoint in) {
        push.unsubscribe(in.endpoint, user.id());
    }
}
