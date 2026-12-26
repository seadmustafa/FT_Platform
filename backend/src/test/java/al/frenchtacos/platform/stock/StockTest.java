package al.frenchtacos.platform.stock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import al.frenchtacos.platform.IntegrationTest;
import al.frenchtacos.platform.auth.Role;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

class StockTest extends IntegrationTest {
    private long branch;
    private Actor manager;
    private long tortilla;
    private long fries;
    private long doner;
    private long tenders;

    @BeforeEach
    void recipes() {
        branch = newBranch();
        manager = actor(Role.MANAGER, branch);
        tortilla = ingredient("PCS", 25.0);
        fries = ingredient("G", 200.0);
        doner = ingredient("G", 800.0);
        tenders = ingredient("G", 1000.0);
        saveRecipe("options/" + option("m-doner"), 1, line(doner, 100));
        for (String other : List.of("m-tenders", "m-nuggets", "m-cordon", "m-fingers", "m-chili")) saveRecipe("options/" + option(other), 1, line(tenders, 100));
        for (String sauce : List.of("s-garlic", "s-cocktail", "s-sriracha", "s-bbq", "s-mayo", "s-ketchup")) saveRecipe("options/" + option(sauce), 1, line(fries, 0.001));
        saveRecipe("options/" + option("r-fries"), 1, line(fries, 1));
        saveRecipe("products/" + product("fries-s"), 1, line(fries, 150));
        saveRecipe("products/" + product("small"), 0.5, line(tortilla, 1), line(fries, 80));
    }

    private long ingredient(String unit, Double cost) {
        Map<String, Object> body = new HashMap<>(Map.of("name", Map.of("sq", "Provë"), "unit", unit, "pack", 1000, "daily", true, "active", true));
        if (cost != null) body.put("cost", cost);
        return post("/api/ingredients", hq.token(), body).body().path("id").asLong();
    }

    private static Map<String, Object> line(long ingredient, double quantity) {
        return Map.of("ingredientId", ingredient, "quantity", quantity);
    }

    @SafeVarargs
    private Reply saveRecipe(String path, double portion, Map<String, Object>... lines) {
        return put("/api/recipes/" + path, hq.token(), Map.of("portion", portion, "lines", List.of(lines)));
    }

    private double level(long ingredient) {
        return db.sql("select quantity from stock_level where branch_id = ? and ingredient_id = ?").params(branch, ingredient).query(Double.class).optional().orElse(0.0);
    }

    private Reply count(long ingredient, double counted, String explanation) {
        Map<String, Object> line = new HashMap<>(Map.of("ingredientId", ingredient, "counted", counted));
        if (explanation != null) line.put("explanation", explanation);
        return post("/api/stock/counts", manager.token(), Map.of("id", UUID.randomUUID(), "branchId", branch, "lines", List.of(line)));
    }

    @Test
    void aSaleTakesIngredientsAndFreezesTheirCost() {
        Reply sold = order(manager.token(), branch, "COUNTER", product("small"), 2, option("m-doner"), option("s-garlic"));
        assertThat(sold.status()).isEqualTo(200);
        assertThat(level(tortilla)).isEqualTo(-2);
        assertThat(level(doner)).isEqualTo(-100);
        // 2 × (tortilla 25 + 80 g patate 16 + 50 g doner 40)
        String cost = "select cost from item_cost where order_id = ?::uuid";
        assertThat(db.sql(cost).param(sold.body().path("id").asString()).query(Double.class).single()).isCloseTo(162, within(0.01));

        assertThat(put("/api/ingredients/" + doner, hq.token(), Map.of("name", Map.of("sq", "Provë"), "unit", "G", "pack", 1000, "daily", true, "active", true, "cost", 1600)).status()).isEqualTo(204);
        assertThat(db.sql(cost).param(sold.body().path("id").asString()).query(Double.class).single()).isCloseTo(162, within(0.01));
        assertThatThrownBy(() -> db.sql("update stock_entry set quantity = 0 where branch_id = ?").param(branch).update()).hasMessageContaining("append_only");
    }

    @Test
    void withoutFriesTakesNoFries() {
        order(manager.token(), branch, "COUNTER", product("small"), 1, option("m-doner"), option("s-garlic"), option("r-fries"));
        assertThat(level(fries)).isBetween(-0.01, 0.0);
        assertThat(level(tortilla)).isEqualTo(-1);
    }

    @Test
    void aCancelledOrderReturnsOnlyFoodThatWasNotCooked() {
        for (String fate : List.of("NOT_COOKED", "DISCARDED")) {
            String id = order(manager.token(), branch, "COUNTER", product("fries-s"), 1).body().path("id").asString();
            Actor approver = actor(Role.MANAGER, branch);
            assertThat(post("/api/orders/" + id + "/cancel", manager.token(), Map.of("reason", "CUSTOMER_LEFT", "foodFate", fate, "approverId", approver.id(), "approverPin", approver.pin())).status()).isEqualTo(200);
        }
        assertThat(level(fries)).isEqualTo(-150);
        assertThat(db.sql("select sum(value) from stock_entry where branch_id = ? and kind = 'WASTE'").param(branch).query(Double.class).single()).isCloseTo(-30, within(0.01));
        assertThat(db.sql("select coalesce(sum(value), 0) from stock_entry where branch_id = ? and kind in ('SALE','RETURN')").param(branch).query(Double.class).single()).isZero();
    }

    @Test
    void anOrderFromTheAppUsesStockOnlyWhenAccepted() {
        var customer = customer();
        String id = post("/api/customer/orders", customer.token(), Map.of("branchId", branch, "channel", "APP", "fulfilment", "PICKUP", "lines", List.of(Map.of("productId", product("fries-s"), "quantity", 1, "optionIds", List.of())))).body().path("id").asString();
        assertThat(level(fries)).isZero();
        assertThat(post("/api/orders/" + id + "/accept", manager.token(), Map.of("minutes", 15)).status()).isEqualTo(200);
        assertThat(level(fries)).isEqualTo(-150);
    }

    @Test
    void aDifferenceOverTheLimitNeedsAnExplanation() {
        assertThat(count(fries, 10_000, null).status()).isEqualTo(204);
        assertThat(count(fries, 9_750, null).status()).isEqualTo(204);
        Reply refused = count(fries, 7_000, null);
        assertThat(refused.code()).isEqualTo("explanation_required");
        assertThat(refused.body().path("details").path("ingredientIds").path(0).asLong()).isEqualTo(fries);
        assertThat(level(fries)).isEqualTo(9_750);
        assertThat(count(fries, 7_000, "Një thes u prish").status()).isEqualTo(204);
        assertThat(level(fries)).isEqualTo(7_000);
        // Numërimi i parë është gjendje fillestare, jo fitim ose humbje.
        assertThat(db.sql("select sum(value) from stock_entry where branch_id = ? and kind = 'COUNT' and reason is null").param(branch).query(Double.class).single()).isCloseTo(-600, within(0.01));
    }

    @Test
    void aDeliverySentTwiceEntersOnceAndReportsAHigherPrice() {
        Map<String, Object> delivery = Map.of("id", UUID.randomUUID(), "branchId", branch, "supplier", "Furnitori", "lines", List.of(Map.of("ingredientId", fries, "quantity", 10_000, "price", 250)));
        assertThat(post("/api/stock/deliveries", manager.token(), delivery).status()).isEqualTo(204);
        assertThat(post("/api/stock/deliveries", manager.token(), delivery).status()).isEqualTo(204);
        assertThat(level(fries)).isEqualTo(10_000);
        assertThat(get("/api/alerts?locale=en", manager.token()).body().path("alerts").path(0).path("title").asString()).isEqualTo("Provë went up 25%");
        assertThat(post("/api/stock/deliveries", actor(Role.CASHIER, branch).token(), delivery).status()).isEqualTo(403);
        assertThat(post("/api/stock/deliveries", actor(Role.MANAGER, 1L).token(), Map.of("id", UUID.randomUUID(), "branchId", branch, "supplier", "x", "lines", delivery.get("lines"))).status()).isEqualTo(403);
    }

    @Test
    void transferredGoodsArriveWhenTheOtherBranchReceivesThem() {
        long other = newBranch();
        Actor receiver = actor(Role.MANAGER, other);
        UUID id = UUID.randomUUID();
        assertThat(post("/api/stock/transfers", manager.token(), Map.of("id", id, "fromBranchId", branch, "toBranchId", other, "lines", List.of(Map.of("ingredientId", tortilla, "quantity", 72)))).status()).isEqualTo(204);
        assertThat(level(tortilla)).isEqualTo(-72);
        assertThat(get("/api/stock/" + other, receiver.token()).body().path("incoming").size()).isEqualTo(1);
        assertThat(post("/api/stock/transfers/" + id + "/receive", manager.token(), null).status()).isEqualTo(403);
        for (int i = 0; i < 2; i++) assertThat(post("/api/stock/transfers/" + id + "/receive", receiver.token(), null).status()).isEqualTo(204);
        assertThat(db.sql("select quantity from stock_level where branch_id = ? and ingredient_id = ?").params(other, tortilla).query(Double.class).single()).isEqualTo(72);
    }

    @Test
    void theStockPageProposesWhatToOrder() {
        count(fries, 1_000, null);
        order(manager.token(), branch, "COUNTER", product("fries-s"), 5);
        JsonNode item = java.util.stream.StreamSupport.stream(get("/api/stock/" + branch, manager.token()).body().path("items").spliterator(), false).filter(i -> i.path("ingredient").path("id").asLong() == fries).findFirst().orElseThrow();
        assertThat(item.path("quantity").asDouble()).isEqualTo(250);
        assertThat(item.path("perDay").asDouble()).isEqualTo(750);
        // Tre ditë janë 2250 g; mungojnë 2000 g, pra dy pako.
        assertThat(item.path("toOrder").asDouble()).isEqualTo(2_000);
    }

    @Test
    void aMenuUsesTheRecipeOfItsProductsAndKeepsOldVersions() {
        long menu = product("small-menu");
        Map<String, Object> part = Map.of("componentId", product("small"), "quantity", 1);
        Map<String, Object> side = Map.of("componentId", product("fries-s"), "quantity", 1);
        assertThat(saveRecipe("products/" + menu, 0.5, part, side).status()).isEqualTo(204);
        assertThat(saveRecipe("products/" + product("small"), 1, Map.of("componentId", menu, "quantity", 1)).code()).isEqualTo("recipe_too_deep");
        assertThat(saveRecipe("products/" + product("prime-night"), 1, Map.of("componentId", menu, "quantity", 1)).code()).isEqualTo("recipe_too_deep");

        JsonNode recipe = get("/api/recipes/products/" + menu, manager.token()).body();
        // Small 41 + patate 30, dhe mishi mesatar gjysmë porcioni: (80 + 5 × 100) / 6 / 2; pija nuk ka recetë.
        assertThat(recipe.path("rows").path(0).path("cost").asDouble()).isCloseTo(41, within(0.01));
        assertThat(recipe.path("product").path("cost").isMissingNode()).isTrue();
        JsonNode small = get("/api/recipes/products/" + product("small"), manager.token()).body();
        assertThat(small.path("product").path("cost").asDouble()).isCloseTo(41 + 580 / 12.0, within(0.01));
        assertThat(small.path("versions").size()).isEqualTo(small.path("product").path("version").asInt());
        assertThat(call(HttpMethod.PUT, "/api/recipes/products/" + menu, manager.token(), Map.of("portion", 1, "lines", List.of())).status()).isEqualTo(403);
    }
}
