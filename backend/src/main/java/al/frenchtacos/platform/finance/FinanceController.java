package al.frenchtacos.platform.finance;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Photos.Photo;
import al.frenchtacos.platform.common.BusinessTime;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
@PreAuthorize("hasAuthority('ADD_EXPENSES')")
class FinanceController {
    private final Expenses expenses;
    private final Invoices invoices;
    private final BusinessTime time;

    FinanceController(Expenses expenses, Invoices invoices, BusinessTime time) {
        this.expenses = expenses;
        this.invoices = invoices;
        this.time = time;
    }

    record Classify(@NotNull Expenses.Category category) {}
    record Reason(@NotBlank @Size(max = 200) String reason) {}

    @GetMapping("/expenses")
    List<Expenses.Expense> expenses(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId, @RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate to) {
        return expenses.list(user.branchFilter(branchId), from == null ? time.today().minusDays(30) : from, to == null ? time.today().plusDays(31) : to);
    }

    @PostMapping("/expenses")
    Expenses.Expense add(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Expenses.Input in) {
        return expenses.add(in, user);
    }

    @PutMapping("/expenses/{id}/category")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void classify(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @RequestBody @Valid Classify in) {
        expenses.classify(id, in.category, user);
    }

    @PostMapping("/expenses/{id}/void")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        expenses.cancel(id, user);
    }

    @PostMapping("/expenses/{id}/photo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void photo(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @RequestParam MultipartFile file) throws IOException {
        expenses.photo(id, file.getBytes(), user);
    }

    @GetMapping("/expenses/{id}/photo")
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        Photo photo = expenses.photo(id, user);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(photo.type())).header("X-Content-Type-Options", "nosniff").body(photo.data());
    }

    @GetMapping("/invoices")
    List<Invoices.Invoice> invoices(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId) {
        return invoices.list(user.branchFilter(branchId));
    }

    @PostMapping("/invoices")
    Invoices.Invoice issue(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Invoices.Input in) {
        return invoices.issue(in, user);
    }

    @PostMapping("/invoices/{id}/correct")
    Invoices.Invoice correct(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id, @RequestBody @Valid Reason in) {
        return invoices.correct(id, in.reason, user);
    }

    /** Blerësit që kanë marrë faturë më parë. Një regjistër publik i NIPT-eve nuk është lidhur ende. */
    @GetMapping("/buyers/{nipt}")
    Invoices.Buyer buyer(@PathVariable String nipt) {
        return invoices.buyer(nipt).orElseThrow(ApiException::notFound);
    }
}
