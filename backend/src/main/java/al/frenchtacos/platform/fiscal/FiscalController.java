package al.frenchtacos.platform.fiscal;

import al.frenchtacos.platform.auth.StaffUser;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/fiscal")
@PreAuthorize("hasAuthority('VIEW_REVENUE')")
class FiscalController {
    private final Fiscal fiscal;

    FiscalController(Fiscal fiscal) {
        this.fiscal = fiscal;
    }

    @GetMapping("/documents")
    List<Fiscal.Document> list(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId, @RequestParam(defaultValue = "false") boolean waiting) {
        return fiscal.list(user.branchFilter(branchId), waiting);
    }

    @GetMapping("/summary")
    Fiscal.Summary summary(@AuthenticationPrincipal StaffUser user) {
        return fiscal.summary(user.branchFilter(null));
    }
}
