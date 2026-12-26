package al.frenchtacos.platform.pos;

import al.frenchtacos.platform.auth.StaffAccounts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.fiscal.Fiscal;
import al.frenchtacos.platform.order.OrderModel.Address;
import al.frenchtacos.platform.order.OrderModel.Order;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Veprimet e arkës. Header-i X-Device thotë cila arkë, tokeni thotë kush. */
@RestController
@RequestMapping("/api/pos")
@PreAuthorize("hasAuthority('SELL')")
class PosController {
    static final String DEVICE = "X-Device";
    /** Kush e bëri veprimin, kur arka e dërgon më vonë dhe hyrja e atij personi ka skaduar. */
    static final String ACTING_FOR = "X-Acting-For";
    private final Devices devices;
    private final Shifts shifts;
    private final Till till;
    private final Fiscal fiscal;
    private final StaffAccounts accounts;
    private final Audit audit;
    private final JdbcClient db;
    private final BusinessTime time;

    PosController(Devices devices, Shifts shifts, Till till, Fiscal fiscal, StaffAccounts accounts, Audit audit, JdbcClient db, BusinessTime time) {
        this.devices = devices;
        this.shifts = shifts;
        this.till = till;
        this.fiscal = fiscal;
        this.accounts = accounts;
        this.audit = audit;
        this.db = db;
        this.time = time;
    }

    record State(Shifts.Shift shift, int lastNumber, int lastOrdinal, int year, int fiscalWaiting, int explainOver) {}
    record OpenShift(@NotNull UUID id, @Min(0) @Max(1_000_000) int openingFloat, Instant openedAt) {}
    record EntryInput(@NotNull UUID id, @NotNull Shifts.EntryKind kind, @Min(1) @Max(10_000_000) int amount, @NotBlank @Size(max = 200) String note, Instant at) {}
    record CloseShift(@NotNull Map<Integer, Integer> denominations, @Size(max = 300) String explanation) {}

    /** Emri merret nga arka vetëm për stafin e po këtij filiali; dërguesi mbetet në historik. */
    private StaffUser author(Long id, Devices.Device till, StaffUser sender) {
        if (id == null || id == sender.id()) return sender;
        StaffUser author = accounts.byId(id).filter(a -> a.branchIds().contains(till.branchId())).orElseThrow(() -> ApiException.forbidden("branch_forbidden"));
        audit.record("till.sent_for", author.displayName(), till.branchId(), sender.id(), null, null, null);
        return author;
    }

    /** Ku mbeti arka: turni i hapur dhe numrat e fundit që njeh serveri. */
    @GetMapping("/state")
    State state(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token) {
        Devices.Device d = devices.till(token, user);
        int year = Fiscal.year(time.now());
        int lastNumber = db.sql("select number from orders where device_id = ? order by created_at desc limit 1").param(d.id()).query(Integer.class).optional().orElse(0);
        return new State(shifts.openShift(d.id()).orElse(null), lastNumber, fiscal.lastOrdinal(d.series(), year), year, fiscal.summary(new Long[] {d.branchId()}).waiting(),
            db.sql("select value::int from setting where key = 'shift.explainOver'").query(Integer.class).single());
    }

    @PostMapping("/shifts")
    Shifts.Shift open(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token, @RequestHeader(value = ACTING_FOR, required = false) Long author, @Valid @RequestBody OpenShift body) {
        Devices.Device d = devices.till(token, user);
        return shifts.open(body.id, d, body.openingFloat, body.openedAt, author(author, d, user));
    }

    @PostMapping("/shifts/{id}/entries")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void entry(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token, @RequestHeader(value = ACTING_FOR, required = false) Long author, @PathVariable UUID id, @Valid @RequestBody EntryInput body) {
        Devices.Device d = devices.till(token, user);
        shifts.entry(id, body.id, body.kind, body.amount, body.note.trim(), body.at, d, author(author, d, user));
    }

    @PostMapping("/shifts/{id}/close")
    Shifts.Report close(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token, @PathVariable UUID id, @Valid @RequestBody CloseShift body) {
        return shifts.close(id, body.denominations, body.explanation, devices.till(token, user), user);
    }

    @PostMapping("/sales")
    Till.Receipt sell(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token, @RequestHeader(value = ACTING_FOR, required = false) Long author, @Valid @RequestBody Till.Sale body) {
        Devices.Device d = devices.till(token, user);
        return till.sell(body, d, author(author, d, user));
    }

    @PostMapping("/orders/{id}/pay")
    Till.Receipt pay(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token, @RequestHeader(value = ACTING_FOR, required = false) Long author, @PathVariable UUID id, @Valid @RequestBody Till.Payment body) {
        Devices.Device d = devices.till(token, user);
        return till.take(id, body, d, author(author, d, user));
    }

    record KnownCustomer(String name, int orders, Order lastOrder, Address lastAddress) {}

    /** Kush po telefonon: vetëm porositë e këtij filiali, që një filial të mos lexojë klientët e tjetrit. */
    @GetMapping("/customer")
    KnownCustomer customer(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token, @RequestParam String phone) {
        long branch = devices.till(token, user).branchId();
        List<UUID> ids = db.sql("select id from orders where customer_phone = ? and branch_id = ? and status not in ('REJECTED','CANCELLED') order by created_at desc limit 20").params(phone, branch).query(UUID.class).list();
        if (ids.isEmpty()) return new KnownCustomer("", 0, null, null);
        List<Order> last = ids.stream().limit(5).map(id -> till.receipt(id).order()).toList();
        return new KnownCustomer(last.getFirst().customerName() == null ? "" : last.getFirst().customerName(), ids.size(), last.getFirst(), last.stream().filter(o -> o.address() != null).findFirst().map(o -> o.address()).orElse(null));
    }

    @GetMapping("/orders/{id}/receipt")
    Till.Receipt receipt(@AuthenticationPrincipal StaffUser user, @RequestHeader(DEVICE) String token, @PathVariable UUID id) {
        devices.till(token, user);
        Till.Receipt receipt = till.receipt(id);
        user.requireBranch(receipt.order().branchId());
        return receipt;
    }
}
