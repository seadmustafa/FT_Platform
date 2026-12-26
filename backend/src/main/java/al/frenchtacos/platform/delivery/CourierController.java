package al.frenchtacos.platform.delivery;

import al.frenchtacos.platform.auth.StaffUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** Aplikacioni i motoristit. Çdo veprim kthen pamjen e re, që telefoni të mos ketë nevojë të pyesë prapë. */
@RestController
@RequestMapping("/api/courier")
@PreAuthorize("hasAuthority('DELIVER')")
class CourierController {
    private final Couriers couriers;
    private final Dispatch dispatch;
    private final JdbcClient db;

    CourierController(Couriers couriers, Dispatch dispatch, JdbcClient db) {
        this.couriers = couriers;
        this.dispatch = dispatch;
        this.db = db;
    }

    record Start(@NotNull UUID id, @Min(0) @Max(100_000) int openingFloat) {}
    record Available(boolean available) {}
    record Location(@DecimalMin("-90") @DecimalMax("90") double lat, @DecimalMin("-180") @DecimalMax("180") double lng) {}
    record HandOver(@NotNull UUID id, long branchId) {}
    record Push(@NotBlank @Size(max = 200) String token) {}

    @GetMapping
    Couriers.View view(@AuthenticationPrincipal StaffUser user) {
        return couriers.view(user);
    }

    @PostMapping("/start")
    Couriers.View start(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody Start body) {
        couriers.start(body.id, body.openingFloat, user);
        return couriers.view(user);
    }

    @PostMapping("/finish")
    Couriers.View finish(@AuthenticationPrincipal StaffUser user) {
        couriers.finish(user);
        return couriers.view(user);
    }

    @PutMapping("/available")
    Couriers.View available(@AuthenticationPrincipal StaffUser user, @RequestBody Available body) {
        couriers.available(body.available, user);
        return couriers.view(user);
    }

    @PutMapping("/location")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void location(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody Location body) {
        couriers.location(body.lat, body.lng, user);
    }

    @PostMapping("/offers/{id}/accept")
    Couriers.View accept(@AuthenticationPrincipal StaffUser user, @PathVariable long id) {
        dispatch.answer(id, true, user);
        return couriers.view(user);
    }

    @PostMapping("/offers/{id}/decline")
    Couriers.View decline(@AuthenticationPrincipal StaffUser user, @PathVariable long id) {
        dispatch.answer(id, false, user);
        return couriers.view(user);
    }

    @PostMapping("/steps")
    Couriers.View step(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody Couriers.StepInput body) {
        couriers.step(body, user);
        return couriers.view(user);
    }

    @PostMapping("/deliveries/{orderId}/photo")
    Couriers.View photo(@AuthenticationPrincipal StaffUser user, @PathVariable UUID orderId, @RequestParam MultipartFile file) throws IOException {
        couriers.photo(orderId, file.getBytes(), user);
        return couriers.view(user);
    }

    @PostMapping("/handovers")
    Couriers.View handOver(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody HandOver body) {
        couriers.handOver(body.id, body.branchId, user);
        return couriers.view(user);
    }

    @PostMapping("/push")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void push(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody Push body) {
        db.sql("insert into courier_push (token, staff_id) values (?, ?) on conflict (token) do update set staff_id = excluded.staff_id").params(body.token, user.id()).update();
    }

    @DeleteMapping("/push/{token}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void forget(@AuthenticationPrincipal StaffUser user, @PathVariable String token) {
        db.sql("delete from courier_push where token = ? and staff_id = ?").params(token, user.id()).update();
    }
}
