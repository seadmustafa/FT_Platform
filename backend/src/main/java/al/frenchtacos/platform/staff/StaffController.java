package al.frenchtacos.platform.staff;

import al.frenchtacos.platform.auth.Permission;
import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.auth.StaffUser;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import jakarta.validation.Valid;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/staff")
class StaffController {
    private final StaffService service;
    private final JdbcClient db;

    StaffController(StaffService service, JdbcClient db) {
        this.service = service;
        this.db = db;
    }

    record Approver(long id, String displayName, Role role) {}

    @GetMapping
    @PreAuthorize("hasAuthority('MANAGE_STAFF')")
    List<StaffService.Person> list() {
        return service.list();
    }

    @GetMapping("/roles")
    Map<Role, Set<Permission>> roles() {
        Map<Role, Set<Permission>> roles = new LinkedHashMap<>();
        for (Role role : Role.values()) roles.put(role, role.permissions);
        return roles;
    }

    @PostMapping
    @PreAuthorize("hasAuthority('MANAGE_STAFF')")
    StaffService.Person create(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody StaffService.Save body) {
        return service.create(user, body);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('MANAGE_STAFF')")
    StaffService.Person update(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody StaffService.Save body) {
        return service.update(user, id, body);
    }

    /** Kush mund të miratojë një anulim në këtë filial. */
    @GetMapping("/approvers")
    List<Approver> approvers(@AuthenticationPrincipal StaffUser user, @RequestParam long branchId) {
        user.requireBranch(branchId);
        return db.sql("""
                select id, display_name, role from staff s
                where active and pin_hash is not null and (role = 'HQ' or role in ('MANAGER','OWNER')
                  and exists (select 1 from staff_branch where staff_id = s.id and branch_id = ?))
                order by array_position(array['MANAGER','OWNER','HQ'], role), display_name""")
            .param(branchId).query((rs, i) -> new Approver(rs.getLong(1), rs.getString(2), Role.valueOf(rs.getString(3)))).list();
    }
}
