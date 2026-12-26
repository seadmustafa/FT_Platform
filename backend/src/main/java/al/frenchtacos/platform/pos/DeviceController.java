package al.frenchtacos.platform.pos;

import al.frenchtacos.platform.auth.Permission;
import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.auth.Sessions;
import al.frenchtacos.platform.auth.StaffAccounts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.fiscal.Fiscal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
class DeviceController {
    /** Një turn i gjatë; të nesërmen personi e shkruan PIN-in përsëri. */
    private static final Duration SESSION = Duration.ofHours(18);
    private final Devices devices;
    private final Shifts shifts;
    private final StaffAccounts accounts;
    private final Sessions sessions;
    private final Branches branches;
    private final Fiscal fiscal;
    private final JdbcClient db;

    DeviceController(Devices devices, Shifts shifts, StaffAccounts accounts, Sessions sessions, Branches branches, Fiscal fiscal, JdbcClient db) {
        this.devices = devices;
        this.shifts = shifts;
        this.accounts = accounts;
        this.sessions = sessions;
        this.branches = branches;
        this.fiscal = fiscal;
        this.db = db;
    }

    record Pair(long branchId, @NotNull Devices.Kind kind, @NotBlank @Size(max = 40) String name) {}
    record Pin(long staffId, @NotBlank String pin) {}
    record Person(long id, String displayName, Role role) {}
    record Info(Devices.Device device, Branches.Branch branch, String nipt, String company, List<Person> staff) {}
    record Me(StaffUser staff, Set<Permission> permissions) {}
    record LoggedIn(String token, Me user) {}
    record Called(int number, Instant calledAt) {}
    record Hall(List<Called> ready, List<Integer> preparing, Integer averageMinutes) {}

    // ---------- nga përgjegjësi ----------

    @PostMapping("/api/devices")
    @PreAuthorize("hasAnyAuthority('EDIT_SETTINGS','SET_AVAILABILITY')")
    Devices.Paired pair(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody Pair body) {
        user.requireBranch(body.branchId);
        return devices.pair(body.branchId, body.kind, body.name.trim(), user);
    }

    @GetMapping("/api/devices")
    @PreAuthorize("hasAnyAuthority('EDIT_SETTINGS','SET_AVAILABILITY')")
    List<Devices.Device> list(@AuthenticationPrincipal StaffUser user) {
        return devices.list(user.branchFilter(null));
    }

    @DeleteMapping("/api/devices/{id}")
    @PreAuthorize("hasAnyAuthority('EDIT_SETTINGS','SET_AVAILABILITY')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unpair(@AuthenticationPrincipal StaffUser user, @PathVariable long id) {
        devices.unpair(id, user);
    }

    @GetMapping("/api/shifts")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    List<Shifts.Shift> shifts(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId) {
        return shifts.list(user.branchFilter(branchId));
    }

    @GetMapping("/api/shifts/{id}")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    Shifts.Report shift(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        Shifts.Report report = shifts.report(id);
        user.requireBranch(report.shift().branchId());
        return report;
    }

    record CloseFromPanel(@Min(0) @Max(10_000_000) int counted, @NotBlank @Size(max = 300) String explanation) {}

    @PostMapping("/api/shifts/{id}/close")
    @PreAuthorize("hasAuthority('VIEW_REVENUE') and hasAuthority('SET_AVAILABILITY')")
    Shifts.Report closeShift(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @Valid @RequestBody CloseFromPanel body) {
        return shifts.closeFromPanel(id, body.counted, body.explanation.trim(), user);
    }

    // ---------- nga vetë pajisja, para se të hyjë dikush ----------

    @GetMapping("/api/public/device")
    Info info(@RequestHeader(PosController.DEVICE) String token) {
        Devices.Device d = devices.byToken(token);
        // Ekrani i sallës është në sy të të gjithëve dhe nuk ka pse t'i dijë emrat.
        List<Person> staff = d.kind() == Devices.Kind.HALL ? List.of() : db.sql("""
                select id, display_name, role from staff s where active and pin_hash is not null and role = any(?)
                  and exists (select 1 from staff_branch where staff_id = s.id and branch_id = ?) order by array_position(array['CASHIER','MANAGER','KITCHEN'], role), display_name""")
            .params(d.kind() == Devices.Kind.TILL ? new String[] {"CASHIER", "MANAGER"} : new String[] {"KITCHEN", "MANAGER"}, d.branchId()).query((rs, i) -> new Person(rs.getLong(1), rs.getString(2), Role.valueOf(rs.getString(3)))).list();
        String company = db.sql("select e.name from branch b join legal_entity e on e.id = b.legal_entity_id where b.id = ?").param(d.branchId()).query(String.class).single();
        return new Info(d, branches.get(d.branchId()), fiscal.nipt(d.branchId()), company, staff);
    }

    @PostMapping("/api/public/device/pin")
    LoggedIn pin(@RequestHeader(PosController.DEVICE) String token, @Valid @RequestBody Pin body) {
        Devices.Device d = devices.byToken(token);
        StaffUser user = accounts.byPin(body.staffId, body.pin);
        // Hyrja me PIN vlen vetëm për stafin e këtij filiali; qendra dhe pronarët hyjnë me fjalëkalim.
        if (d.kind() == Devices.Kind.HALL || !user.branchIds().contains(d.branchId()) || !Set.of(Role.CASHIER, Role.KITCHEN, Role.MANAGER).contains(user.role())) throw ApiException.forbidden("branch_forbidden");
        return new LoggedIn(sessions.openForStaff(user.id(), SESSION), new Me(user, user.role().permissions));
    }

    @GetMapping("/api/public/device/hall")
    Hall hall(@RequestHeader(PosController.DEVICE) String token) {
        long branch = devices.byToken(token).branchId();
        List<Called> ready = db.sql("""
                select number, coalesce(called_at, ready_at) as called_at from orders where branch_id = ? and status = 'READY' and fulfilment <> 'DELIVERY' and channel <> 'WOLT' and ready_at > now() - interval '3 hours'
                order by coalesce(called_at, ready_at) desc limit 12""").param(branch).query((rs, i) -> new Called(rs.getInt(1), Rows.instant(rs, "called_at"))).list();
        List<Integer> preparing = db.sql("""
                select number from orders where branch_id = ? and status = 'PREPARING' and fulfilment <> 'DELIVERY' and channel <> 'WOLT' and accepted_at > now() - interval '3 hours' order by accepted_at limit 18""").param(branch).query(Integer.class).list();
        Integer average = db.sql("select round(extract(epoch from avg(ready_at - accepted_at)) / 60)::int from orders where branch_id = ? and ready_at > now() - interval '1 hour'").param(branch)
            .query((rs, i) -> Rows.integer(rs, "round")).optional().orElse(null);
        return new Hall(ready, preparing, average);
    }
}
