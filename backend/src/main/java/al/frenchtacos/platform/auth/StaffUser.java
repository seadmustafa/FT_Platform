package al.frenchtacos.platform.auth;

import al.frenchtacos.platform.common.ApiException;
import java.util.List;

/** Personi i stafit që ka bërë kërkesën. */
public record StaffUser(long id, String username, String displayName, Role role, String locale, List<Long> branchIds) {
    public boolean can(Permission permission) {
        return role.permissions.contains(permission);
    }

    public boolean sees(long branchId) {
        return can(Permission.ALL_BRANCHES) || branchIds.contains(branchId);
    }

    public void requireBranch(long branchId) {
        if (!sees(branchId)) throw ApiException.forbidden("branch_forbidden");
    }

    /** Filtri për SQL: null = të gjitha filialet. */
    public Long[] branchFilter(Long requested) {
        if (requested != null) {
            requireBranch(requested);
            return new Long[] {requested};
        }
        return can(Permission.ALL_BRANCHES) ? null : branchIds.toArray(Long[]::new);
    }
}
