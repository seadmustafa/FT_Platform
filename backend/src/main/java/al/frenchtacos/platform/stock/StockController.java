package al.frenchtacos.platform.stock;

import al.frenchtacos.platform.auth.StaffUser;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class StockController {
    private final Recipes recipes;
    private final Stock stock;

    StockController(Recipes recipes, Stock stock) {
        this.recipes = recipes;
        this.stock = stock;
    }

    // ---------- recetat: i shohin përgjegjësit, i ndryshon vetëm qendra ----------

    @GetMapping("/recipes")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    List<Recipes.ProductCost> costs() {
        return recipes.costs();
    }

    @GetMapping("/recipes/options")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    List<Recipes.OptionRecipe> options() {
        return recipes.options();
    }

    @GetMapping("/recipes/products/{id}")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    Recipes.ProductRecipe product(@PathVariable long id) {
        return recipes.product(id);
    }

    @PutMapping("/recipes/products/{id}")
    @PreAuthorize("hasAuthority('EDIT_CATALOG')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void saveProduct(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @RequestBody @Valid Recipes.SaveRecipe in) {
        recipes.save(false, id, in, user);
    }

    @PutMapping("/recipes/options/{id}")
    @PreAuthorize("hasAuthority('EDIT_CATALOG')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void saveOption(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @RequestBody @Valid Recipes.SaveRecipe in) {
        recipes.save(true, id, in, user);
    }

    @GetMapping("/ingredients")
    @PreAuthorize("hasAnyAuthority('VIEW_REVENUE', 'MANAGE_STOCK')")
    List<Recipes.Ingredient> ingredients() {
        return recipes.ingredients();
    }

    @PostMapping("/ingredients")
    @PreAuthorize("hasAuthority('EDIT_CATALOG')")
    Map<String, Long> addIngredient(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Recipes.SaveIngredient in) {
        return Map.of("id", recipes.saveIngredient(null, in, user));
    }

    @PutMapping("/ingredients/{id}")
    @PreAuthorize("hasAuthority('EDIT_CATALOG')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void saveIngredient(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @RequestBody @Valid Recipes.SaveIngredient in) {
        recipes.saveIngredient(id, in, user);
    }

    // ---------- magazina ----------

    @GetMapping("/stock/{branchId}")
    @PreAuthorize("hasAuthority('MANAGE_STOCK')")
    Stock.Overview overview(@AuthenticationPrincipal StaffUser user, @PathVariable long branchId) {
        user.requireBranch(branchId);
        return stock.overview(branchId);
    }

    @GetMapping("/stock/{branchId}/movements")
    @PreAuthorize("hasAuthority('MANAGE_STOCK')")
    List<Stock.Movement> movements(@AuthenticationPrincipal StaffUser user, @PathVariable long branchId, @RequestParam(required = false) Long ingredientId, @RequestParam(required = false) String kind) {
        user.requireBranch(branchId);
        return stock.movements(branchId, ingredientId, kind);
    }

    @PostMapping("/stock/counts")
    @PreAuthorize("hasAuthority('MANAGE_STOCK')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void count(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Stock.CountInput in) {
        stock.count(in, user);
    }

    @PostMapping("/stock/deliveries")
    @PreAuthorize("hasAuthority('MANAGE_STOCK')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deliver(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Stock.DeliveryInput in) {
        stock.deliver(in, user);
    }

    @PostMapping("/stock/waste")
    @PreAuthorize("hasAuthority('MANAGE_STOCK')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void waste(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Stock.WasteInput in) {
        stock.waste(in, user);
    }

    @PostMapping("/stock/transfers")
    @PreAuthorize("hasAuthority('MANAGE_STOCK')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void send(@AuthenticationPrincipal StaffUser user, @RequestBody @Valid Stock.TransferInput in) {
        stock.send(in, user);
    }

    @PostMapping("/stock/transfers/{id}/receive")
    @PreAuthorize("hasAuthority('MANAGE_STOCK')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void receive(@AuthenticationPrincipal StaffUser user, @PathVariable UUID id) {
        stock.receive(id, user);
    }
}
