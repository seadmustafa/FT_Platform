package al.frenchtacos.platform.delivery;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Photos.Photo;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.order.Orders;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Dërgesat në panel, dhe marrja e parave nga motoristi në panel ose në arkë. */
@RestController
@RequestMapping("/api/deliveries")
class DeliveryController {
    private final Board board;
    private final Dispatch dispatch;
    private final Couriers couriers;
    private final Orders orders;
    private final Settings settings;
    private final JdbcClient db;

    DeliveryController(Board board, Dispatch dispatch, Couriers couriers, Orders orders, Settings settings, JdbcClient db) {
        this.board = board;
        this.dispatch = dispatch;
        this.couriers = couriers;
        this.orders = orders;
        this.settings = settings;
        this.db = db;
    }

    record Assign(long courierId) {}
    record Receive(@Min(0) @Max(10_000_000) int counted) {}
    record Finish(@NotBlank @Size(max = 300) String note) {}

    @GetMapping
    @PreAuthorize("hasAuthority('DISPATCH')")
    Board.View view(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId) {
        return board.view(user, branchId, settings.integer("delivery.maxMinutes"), settings.integer("delivery.offerSeconds"));
    }

    @PostMapping("/{orderId}/assign")
    @PreAuthorize("hasAuthority('DISPATCH')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void assign(@AuthenticationPrincipal StaffUser user, @PathVariable UUID orderId, @RequestBody Assign body) {
        dispatch.assign(orderId, body.courierId, user);
    }

    @PostMapping("/{orderId}/again")
    @PreAuthorize("hasAuthority('DISPATCH')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void again(@AuthenticationPrincipal StaffUser user, @PathVariable UUID orderId) {
        dispatch.again(orderId, user);
    }

    @GetMapping("/{orderId}/photo")
    @PreAuthorize("hasAuthority('DISPATCH')")
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal StaffUser user, @PathVariable UUID orderId) {
        user.requireBranch(orders.get(orderId).branchId());
        Photo photo = db.sql("select type, data from delivery_photo where order_id = ?").param(orderId).query((rs, i) -> new Photo(rs.getString("type"), rs.getBytes("data"))).optional().orElseThrow(ApiException::notFound);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(photo.type())).header("X-Content-Type-Options", "nosniff").body(photo.data());
    }

    @PostMapping("/shifts/{id}/finish")
    @PreAuthorize("hasAuthority('DISPATCH')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void finish(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @Valid @RequestBody Finish body) {
        couriers.finishFor(id, body.note.trim(), user);
    }

    @GetMapping("/handovers")
    @PreAuthorize("hasAnyAuthority('SELL','DISPATCH')")
    List<Couriers.Handover> handovers(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId) {
        return couriers.handovers(user.branchFilter(branchId));
    }

    @PostMapping("/handovers/{id}/receive")
    @PreAuthorize("hasAnyAuthority('SELL','DISPATCH')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void receive(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @Valid @RequestBody Receive body) {
        couriers.receive(id, body.counted, user);
    }
}
