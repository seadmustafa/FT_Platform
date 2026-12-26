package al.frenchtacos.platform.order;

import al.frenchtacos.platform.auth.Permission;
import al.frenchtacos.platform.auth.StaffAccounts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.order.OrderModel.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/orders")
class OrderController {
    private final OrderService service;
    private final Orders orders;
    private final StaffAccounts accounts;
    private final BusinessTime time;

    OrderController(OrderService service, Orders orders, StaffAccounts accounts, BusinessTime time) {
        this.service = service;
        this.orders = orders;
        this.accounts = accounts;
        this.time = time;
    }

    record Accept(@Min(5) @Max(180) int minutes) {}
    record Reject(@NotBlank @Size(max = 40) String reason) {}
    record Cancel(@NotNull CancelReason reason, @Size(max = 300) String note, @NotNull FoodFate foodFate, long approverId, @NotBlank String approverPin) {}
    record Detail(Order order, List<Event> events) {}

    @GetMapping
    List<Order> list(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId, @RequestParam(required = false) LocalDate day,
                     @RequestParam(defaultValue = "false") boolean open, @RequestParam(required = false) Status status,
                     @RequestParam(required = false) Channel channel, @RequestParam(required = false) String q) {
        LocalDate effectiveDay = day == null && !open ? time.today() : day;
        return orders.search(new Orders.Filter(user.branchFilter(branchId), effectiveDay, open, status, channel, q));
    }

    @GetMapping("/{id}")
    Detail get(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        Order order = orders.get(id);
        user.requireBranch(order.branchId());
        return new Detail(order, orders.events(id));
    }

    @PostMapping
    @PreAuthorize("hasAuthority('SELL')")
    Order create(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody OrderInput body) {
        user.requireBranch(body.branchId());
        if (body.channel() == Channel.APP || body.channel() == Channel.WHATSAPP) throw ApiException.bad("channel_not_allowed");
        return service.place(body, user);
    }

    @PostMapping("/{id}/accept")
    @PreAuthorize("hasAuthority('ACCEPT_ORDERS')")
    Order accept(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @Valid @RequestBody Accept body) {
        return service.accept(id, body.minutes, user);
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("hasAuthority('ACCEPT_ORDERS')")
    Order reject(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @Valid @RequestBody Reject body) {
        return service.reject(id, body.reason, user);
    }

    @PostMapping("/{id}/ready")
    @PreAuthorize("hasAuthority('RUN_KITCHEN')")
    Order ready(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        return service.ready(id, user);
    }

    @PostMapping("/{id}/call")
    @PreAuthorize("hasAnyAuthority('SELL','RUN_KITCHEN')")
    Order call(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        return service.call(id, user);
    }

    @PostMapping("/{id}/complete")
    @PreAuthorize("hasAnyAuthority('SELL','RUN_KITCHEN')")
    Order complete(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        return service.complete(id, user);
    }

    @PostMapping("/{id}/cancel")
    @PreAuthorize("hasAuthority('REQUEST_CANCEL')")
    Order cancel(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @Valid @RequestBody Cancel body) {
        user.requireBranch(orders.get(id).branchId());
        if (body.reason == CancelReason.OTHER && (body.note == null || body.note.isBlank())) throw ApiException.bad("note_required");
        // PIN-i kontrollohet jashtë transaksionit, që provat e gabuara të numërohen edhe kur anulimi dështon.
        StaffUser approver = accounts.byPin(body.approverId, body.approverPin);
        if (!approver.can(Permission.APPROVE_CANCEL)) throw ApiException.forbidden("approver_not_allowed");
        return service.cancel(id, new OrderService.CancelInput(body.reason, body.note, body.foodFate), user, approver);
    }
}
