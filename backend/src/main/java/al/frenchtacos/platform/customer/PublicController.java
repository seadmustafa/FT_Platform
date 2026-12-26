package al.frenchtacos.platform.customer;

import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.catalog.Catalog;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.order.DeliveryLoad;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

/** Çfarë sheh klienti pa u regjistruar: filialet, menuja dhe hyrja me kod. */
@RestController
@RequestMapping("/api/public")
class PublicController {
    private static final String PHONE = "\\+\\d{8,15}";
    private final Branches branches;
    private final Catalog catalog;
    private final Settings settings;
    private final CustomerAccounts accounts;
    private final BusinessTime time;
    private final DeliveryLoad load;

    PublicController(Branches branches, Catalog catalog, Settings settings, CustomerAccounts accounts, BusinessTime time, DeliveryLoad load) {
        this.branches = branches;
        this.catalog = catalog;
        this.settings = settings;
        this.accounts = accounts;
        this.time = time;
        this.load = load;
    }

    record PublicBranch(long id, String name, String address, String phone, Double lat, Double lng, List<Branches.Hours> hours, Branches.Opening opening) {}
    record CodeRequest(@NotNull @Pattern(regexp = PHONE) String phone, String locale) {}
    record CodeCheck(@NotNull @Pattern(regexp = PHONE) String phone, @NotNull @Pattern(regexp = "\\d{6}") String code, String locale) {}

    @GetMapping("/config")
    Map<String, Object> config() {
        int minutes = load.minutes();
        return Map.of("deliveryFee", settings.integer("delivery.fee"), "deliveryRadiusKm", settings.get("delivery.radiusKm", Double.class), "lekPerPoint", settings.integer("points.lekPerPoint"),
            "deliveryMinutes", minutes, "deliveryAvailable", minutes <= settings.integer("delivery.maxMinutes"));
    }

    @GetMapping("/branches")
    List<PublicBranch> list() {
        return branches.all().stream().filter(b -> b.active() && b.onlineOrdering())
            .map(b -> new PublicBranch(b.id(), b.name(), b.address(), b.phone(), b.lat(), b.lng(), b.hours(), Branches.opening(b, time.now()))).toList();
    }

    @GetMapping("/menu")
    Catalog.Menu menu(@RequestParam long branchId) {
        return catalog.menu(branchId);
    }

    @PostMapping("/login/code")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void code(@Valid @RequestBody CodeRequest body, HttpServletRequest request) {
        accounts.requestCode(body.phone, body.locale, request.getRemoteAddr());
    }

    @PostMapping("/login")
    Map<String, String> login(@Valid @RequestBody CodeCheck body) {
        return Map.of("token", accounts.verify(body.phone, body.code, body.locale));
    }
}
