package al.frenchtacos.platform.catalog;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class CatalogController {
    private final Catalog catalog;
    private final JdbcClient db;
    private final Json json;
    private final Audit audit;
    private final BusinessTime time;

    CatalogController(Catalog catalog, JdbcClient db, Json json, Audit audit, BusinessTime time) {
        this.catalog = catalog;
        this.db = db;
        this.json = json;
        this.audit = audit;
        this.time = time;
    }

    record Overview(List<Catalog.Category> categories, List<Catalog.OptionGroup> optionGroups, List<Catalog.AdminProduct> products) {}
    record GroupInput(long groupId, @Min(0) @Max(10) int min, @Min(1) @Max(10) int max) {}
    record ProductInput(@NotBlank @Pattern(regexp = "[a-z0-9-]{2,40}") String code, long categoryId, @NotNull Map<String, String> name, Map<String, String> description,
                        @NotBlank String art, @Min(0) @Max(30) double vatRate, boolean active, @NotNull List<@Valid GroupInput> groups, @Min(0) @Max(1_000_000) Integer price) {}
    enum When { NOW, NEXT_OPENING, AT }
    /** branchIds bosh = gjithë rrjeti. price null = filialet kthehen te çmimi i rrjetit. */
    record PriceInput(@Min(0) @Max(1_000_000) Integer price, @NotNull List<Long> branchIds, @NotNull When when, Instant at) {}
    enum Availability { ON_SALE, SOLD_OUT_TODAY, DISABLED }
    record AvailabilityInput(@NotEmpty List<Long> branchIds, @NotNull Availability state) {}

    @GetMapping("/menu")
    Catalog.Menu menu(@AuthenticationPrincipal StaffUser user, @RequestParam long branchId) {
        user.requireBranch(branchId);
        return catalog.menu(branchId);
    }

    @GetMapping("/catalog")
    @PreAuthorize("hasAnyAuthority('EDIT_CATALOG','SET_AVAILABILITY')")
    Overview overview(@AuthenticationPrincipal StaffUser user) {
        return new Overview(catalog.categories(), catalog.optionGroups(), catalog.admin(user.branchFilter(null)));
    }

    @PostMapping("/catalog/products")
    @PreAuthorize("hasAuthority('EDIT_CATALOG')")
    @Transactional
    public Map<String, Long> create(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody ProductInput body) {
        requireAlbanian(body.name);
        if (body.price == null) throw ApiException.bad("price_required");
        long id = db.sql("""
                insert into product (code, category_id, name, description, art, vat_rate, active, position)
                values (?, ?, cast(? as jsonb), cast(? as jsonb), ?, ?, ?, (select coalesce(max(position), 0) + 1 from product)) returning id""")
            .params(body.code, body.categoryId, json.write(body.name), json.write(description(body)), body.art, body.vatRate, body.active).query(Long.class).single();
        saveGroups(id, body.groups);
        addPrice(id, null, body.price, time.now(), user);
        audit.record("product.created", body.name.get("sq"), null, user.id(), null, null, Map.of("price", body.price));
        return Map.of("id", id);
    }

    @PutMapping("/catalog/products/{id}")
    @PreAuthorize("hasAuthority('EDIT_CATALOG')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void update(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody ProductInput body) {
        requireAlbanian(body.name);
        Map<String, Object> before = db.sql("select name, active from product where id = ? for update").param(id)
            .query((rs, i) -> Map.<String, Object>of("name", json.text(rs, "name").get("sq"), "active", rs.getBoolean("active"))).optional().orElseThrow(ApiException::notFound);
        db.sql("update product set code = ?, category_id = ?, name = cast(? as jsonb), description = cast(? as jsonb), art = ?, vat_rate = ?, active = ? where id = ?")
            .params(body.code, body.categoryId, json.write(body.name), json.write(description(body)), body.art, body.vatRate, body.active, id).update();
        saveGroups(id, body.groups);
        audit.record("product.updated", body.name.get("sq"), null, user.id(), null, before, Map.of("name", body.name.get("sq"), "active", body.active));
    }

    @PostMapping("/catalog/products/{id}/prices")
    @PreAuthorize("hasAuthority('EDIT_CATALOG')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void price(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody PriceInput body) {
        if (body.price == null && body.branchIds.isEmpty()) throw ApiException.bad("price_required");
        Instant at = switch (body.when) {
            case NOW -> time.now();
            case NEXT_OPENING -> time.nextDayStart();
            case AT -> {
                if (body.at == null || body.at.isBefore(time.now())) throw ApiException.bad("date_in_past");
                yield body.at;
            }
        };
        String name = productName(id);
        List<Long> targets = body.branchIds.isEmpty() ? Arrays.asList((Long) null) : body.branchIds;
        for (Long branch : targets) {
            Integer before = db.sql("select price_at(?, ?, now())").param(id).param(branch).query(Integer.class).optional().orElse(null);
            addPrice(id, branch, body.price, at, user);
            Map<String, Object> after = new HashMap<>(Map.of("effectiveAt", at));
            after.put("price", body.price);
            audit.record("price.changed", name, branch, user.id(), null, before == null ? null : Map.of("price", before), after);
        }
    }

    @PutMapping("/catalog/products/{id}/availability")
    @PreAuthorize("hasAuthority('SET_AVAILABILITY')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void availability(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody AvailabilityInput body) {
        String name = productName(id);
        for (Long branch : body.branchIds) {
            user.requireBranch(branch);
            db.sql("""
                    insert into branch_product values (:branch, :product, :enabled, cast(:until as timestamptz))
                    on conflict (branch_id, product_id) do update set enabled = excluded.enabled, sold_out_until = excluded.sold_out_until""")
                .param("branch", branch).param("product", id).param("enabled", body.state != Availability.DISABLED)
                .param("until", body.state == Availability.SOLD_OUT_TODAY ? BusinessTime.db(time.nextDayStart()) : null).update();
            audit.record("availability.changed", name, branch, user.id(), null, null, Map.of("state", body.state));
        }
    }

    private void addPrice(long product, Long branch, Integer price, Instant at, StaffUser user) {
        db.sql("insert into product_price (product_id, branch_id, price, effective_at, created_by) values (?, ?, ?, ?, ?)")
            .params(product, branch, price, BusinessTime.db(at), user.id()).update();
    }

    private void saveGroups(long product, List<GroupInput> groups) {
        db.sql("delete from product_option_group where product_id = ?").param(product).update();
        int position = 0;
        for (GroupInput g : groups) {
            db.sql("insert into product_option_group values (?, ?, ?, ?, ?)").params(product, g.groupId, g.min, g.max, position++).update();
        }
    }

    private String productName(long id) {
        return db.sql("select name->>'sq' from product where id = ?").param(id).query(String.class).optional().orElseThrow(ApiException::notFound);
    }

    private static Map<String, String> description(ProductInput body) {
        return body.description == null ? Map.of() : body.description;
    }

    private static void requireAlbanian(Map<String, String> name) {
        if (name.getOrDefault("sq", "").isBlank()) throw ApiException.bad("albanian_name_required");
    }
}
