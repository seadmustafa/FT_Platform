package al.frenchtacos.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.branch.Branches;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class PlatformBaseTest extends IntegrationTest {
    @Autowired Branches branches;

    private Map<String, Object> order(long branch, Object... extra) {
        Map<String, Object> body = new HashMap<>(Map.of("branchId", branch, "channel", "COUNTER", "fulfilment", "PICKUP",
            "lines", List.of(Map.of("productId", product("medium"), "quantity", 1, "optionIds", List.of(option("m-doner"), option("s-garlic"))))));
        for (int i = 0; i < extra.length; i += 2) body.put((String) extra[i], extra[i + 1]);
        return body;
    }

    private Map<String, Object> cancel(Actor approver, String pin) {
        return Map.of("reason", "CUSTOMER_LEFT", "foodFate", "DISCARDED", "approverId", approver.id(), "approverPin", pin);
    }

    @Test
    void everythingNeedsSignIn() {
        assertThat(get("/api/orders", null).status()).isEqualTo(401);
        assertThat(get("/api/orders", "i-shpikur").status()).isEqualTo(401);
    }

    @Test
    void fiveWrongPasswordsLockTheAccount() {
        Actor cashier = actor(Role.CASHIER, 1L);
        for (int i = 0; i < 5; i++) {
            assertThat(post("/api/auth/login", null, Map.of("username", cashier.username(), "password", "gabim")).code()).isEqualTo("bad_credentials");
        }
        assertThat(post("/api/auth/login", null, Map.of("username", cashier.username(), "password", PASSWORD)).code()).isEqualTo("locked");
    }

    @Test
    void deactivatedStaffLoseAccessImmediately() {
        Actor cashier = actor(Role.CASHIER, 1L);
        assertThat(get("/api/auth/me", cashier.token()).status()).isEqualTo(200);
        put("/api/staff/" + cashier.id(), hq.token(), Map.of("username", cashier.username(), "displayName", "X", "role", "CASHIER", "branchIds", List.of(1), "active", false));
        assertThat(get("/api/auth/me", cashier.token()).status()).isEqualTo(401);
    }

    @Test
    void serverComputesThePriceFromTheMenu() {
        Actor cashier = actor(Role.CASHIER, 1L);
        Reply placed = post("/api/orders", cashier.token(), order(1, "lines", List.of(
            Map.of("productId", product("medium-menu"), "quantity", 2, "optionIds", List.of(option("m-doner"), option("s-garlic"), option("d-pepsi"), option("x-garlic"))))));
        assertThat(placed.status()).isEqualTo(200);
        assertThat(placed.body().path("total").asInt()).isEqualTo(2 * (740 + 70));
        assertThat(placed.body().path("number").asInt()).isBetween(1, 59);
        assertThat(placed.body().path("status").asString()).isEqualTo("PREPARING");
    }

    @Test
    void optionRulesAreEnforced() {
        Actor cashier = actor(Role.CASHIER, 1L);
        Reply noMeat = post("/api/orders", cashier.token(), order(1, "lines", List.of(Map.of("productId", product("medium"), "quantity", 1, "optionIds", List.of(option("s-garlic"))))));
        assertThat(noMeat.code()).isEqualTo("option_count");
        Reply drinkOnTacos = post("/api/orders", cashier.token(), order(1, "lines", List.of(Map.of("productId", product("medium"), "quantity", 1, "optionIds", List.of(option("m-doner"), option("s-garlic"), option("d-pepsi"))))));
        assertThat(drinkOnTacos.code()).isEqualTo("option_not_allowed");
    }

    @Test
    void sendingTheSameOrderTwiceCreatesOne() {
        Actor cashier = actor(Role.CASHIER, 1L);
        Map<String, Object> body = order(1, "id", UUID.randomUUID().toString());
        Reply first = post("/api/orders", cashier.token(), body);
        Reply second = post("/api/orders", cashier.token(), body);
        assertThat(second.status()).isEqualTo(200);
        assertThat(second.body().path("number").asInt()).isEqualTo(first.body().path("number").asInt());
        assertThat(db.sql("select count(*) from orders where id = ?::uuid").param(body.get("id")).query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void numbersCycleAndNeverRepeatAmongOpenOrders() {
        Actor cashier = actor(Role.CASHIER, 6L);
        Set<Integer> seen = new HashSet<>();
        for (int i = 0; i < 59; i++) seen.add(post("/api/orders", cashier.token(), order(6)).body().path("number").asInt());
        assertThat(seen).hasSize(59).allMatch(n -> n >= 1 && n <= 59);
        int phone = post("/api/orders", cashier.token(), order(6, "channel", "PHONE")).body().path("number").asInt();
        assertThat(phone).isBetween(60, 99);
    }

    @Test
    void cashierNeedsAManagerToCancelAndTheOrderStays() {
        Actor cashier = actor(Role.CASHIER, 1L);
        Actor manager = actor(Role.MANAGER, 1L);
        String id = post("/api/orders", cashier.token(), order(1)).body().path("id").asString();
        assertThat(post("/api/orders/" + id + "/cancel", cashier.token(), cancel(cashier, "4321")).code()).isEqualTo("approver_not_allowed");
        assertThat(post("/api/orders/" + id + "/cancel", cashier.token(), cancel(manager, "0000")).code()).isEqualTo("bad_pin");
        Reply done = post("/api/orders/" + id + "/cancel", cashier.token(), cancel(manager, "4321"));
        assertThat(done.body().path("status").asString()).isEqualTo("CANCELLED");
        assertThat(done.body().path("cancellation").path("refund").asInt()).isEqualTo(540);
        assertThat(done.body().path("cancellation").path("approvedBy").asString()).isEqualTo(manager.username());
        assertThat(post("/api/orders/" + id + "/cancel", cashier.token(), cancel(manager, "4321")).code()).isEqualTo("order_closed");
        assertThat(get("/api/orders/" + id, cashier.token()).body().path("order").path("lines").size()).isEqualTo(1);
    }

    @Test
    void wrongPinAttemptsAreCountedEvenThoughTheCancelFails() {
        Actor manager = actor(Role.MANAGER, 1L);
        Actor other = actor(Role.MANAGER, 1L);
        String id = post("/api/orders", manager.token(), order(1)).body().path("id").asString();
        for (int i = 0; i < 5; i++) post("/api/orders/" + id + "/cancel", manager.token(), cancel(other, "0000"));
        assertThat(post("/api/orders/" + id + "/cancel", manager.token(), cancel(other, "4321")).code()).isEqualTo("locked");
    }

    @Test
    void largeCancellationsNeedASecondPerson() {
        Actor manager = actor(Role.MANAGER, 1L);
        String small = post("/api/orders", manager.token(), order(1)).body().path("id").asString();
        assertThat(post("/api/orders/" + small + "/cancel", manager.token(), cancel(manager, "4321")).status()).isEqualTo(200);
        String large = post("/api/orders", manager.token(), order(1, "lines", List.of(Map.of("productId", product("double-crunch"), "quantity", 1, "optionIds", List.of())))).body().path("id").asString();
        assertThat(post("/api/orders/" + large + "/cancel", manager.token(), cancel(manager, "4321")).code()).isEqualTo("second_person_required");
        assertThat(post("/api/orders/" + large + "/cancel", manager.token(), cancel(hq, "4321")).status()).isEqualTo(200);
    }

    @Test
    void historyCannotBeRewrittenEvenWithSql() {
        String id = post("/api/orders", hq.token(), order(1)).body().path("id").asString();
        for (String sql : List.of("delete from orders where id = '" + id + "'", "update orders set total = 1, subtotal = 1 where id = '" + id + "'",
            "delete from order_item where order_id = '" + id + "'", "update order_event set to_status = 'READY' where order_id = '" + id + "'",
            "delete from audit_log", "truncate audit_log", "update product_price set price = 1")) {
            assertThatThrownBy(() -> db.sql(sql).update()).as(sql).hasMessageContaining("append_only");
        }
    }

    @Test
    void peopleSeeOnlyTheirBranches() {
        Actor manager = actor(Role.MANAGER, 2L);
        String elsewhere = post("/api/orders", hq.token(), order(1)).body().path("id").asString();
        assertThat(get("/api/orders/" + elsewhere, manager.token()).code()).isEqualTo("branch_forbidden");
        assertThat(get("/api/orders?branchId=1", manager.token()).code()).isEqualTo("branch_forbidden");
        assertThat(post("/api/orders", manager.token(), order(1)).code()).isEqualTo("branch_forbidden");
        assertThat(get("/api/branches", manager.token()).body().size()).isEqualTo(1);
        assertThat(get("/api/reports/today", manager.token()).body().path("branches").size()).isEqualTo(1);
        assertThat(get("/api/staff", manager.token()).status()).isEqualTo(403);
    }

    @Test
    void pricesCanBeScheduledAndDifferPerBranch() {
        long raclette = product("raclette");
        put("/api/catalog/products/" + raclette + "/availability", hq.token(), Map.of("branchIds", List.of(1), "state", "ON_SALE"));
        assertThat(post("/api/catalog/products/" + raclette + "/prices", hq.token(), Map.of("price", 760, "branchIds", List.of(), "when", "NEXT_OPENING")).status()).isEqualTo(204);
        assertThat(price(1, raclette)).isEqualTo(740);
        post("/api/catalog/products/" + raclette + "/prices", hq.token(), Map.of("price", 700, "branchIds", List.of(3), "when", "NOW"));
        assertThat(price(3, raclette)).isEqualTo(700);
        assertThat(price(1, raclette)).isEqualTo(740);
        Actor manager = actor(Role.MANAGER, 1L);
        assertThat(post("/api/catalog/products/" + raclette + "/prices", manager.token(), Map.of("price", 1, "branchIds", List.of(1), "when", "NOW")).status()).isEqualTo(403);
    }

    private int price(long branch, long product) {
        for (var p : get("/api/menu?branchId=" + branch, hq.token()).body().path("products")) if (p.path("id").asLong() == product) return p.path("price").asInt();
        throw new AssertionError("not on menu");
    }

    @Test
    void soldOutProductsCannotBeOrdered() {
        Actor manager = actor(Role.MANAGER, 5L);
        long small = product("small");
        put("/api/catalog/products/" + small + "/availability", manager.token(), Map.of("branchIds", List.of(5), "state", "SOLD_OUT_TODAY"));
        Map<String, Object> line = Map.of("productId", small, "quantity", 1, "optionIds", List.of(option("m-doner"), option("s-garlic")));
        assertThat(post("/api/orders", manager.token(), order(5, "lines", List.of(line))).code()).isEqualTo("product_sold_out");
        assertThat(put("/api/catalog/products/" + small + "/availability", manager.token(), Map.of("branchIds", List.of(1), "state", "ON_SALE")).code()).isEqualTo("branch_forbidden");
    }

    @Test
    void fridayBreakAndClosingAfterMidnight() {
        Branches.Branch elbasan = branches.get(2);
        assertThat(Branches.opening(elbasan, ZonedDateTime.parse("2027-01-15T12:14:00+01:00").toInstant()).open()).isFalse();
        assertThat(Branches.opening(elbasan, ZonedDateTime.parse("2027-01-15T12:14:00+01:00").toInstant()).nextOpening()).isEqualTo("2027-01-15T11:35:00Z");
        assertThat(Branches.opening(elbasan, ZonedDateTime.parse("2027-01-16T00:30:00+01:00").toInstant()).open()).isTrue();
        assertThat(Branches.opening(elbasan, ZonedDateTime.parse("2027-01-16T00:50:00+01:00").toInstant()).open()).isFalse();
    }

    @Test
    void todayReportExcludesCancelledOrders() {
        Actor manager = actor(Role.MANAGER, 7L);
        int before = get("/api/reports/today", manager.token()).body().path("revenue").asInt();
        post("/api/orders", manager.token(), order(7));
        String id = post("/api/orders", manager.token(), order(7)).body().path("id").asString();
        post("/api/orders/" + id + "/cancel", manager.token(), cancel(manager, "4321"));
        Reply after = get("/api/reports/today", manager.token());
        assertThat(after.body().path("revenue").asInt() - before).isEqualTo(540);
        assertThat(after.body().path("cancellations").asInt()).isPositive();
        assertThat(get("/api/audit?action=order.cancelled", manager.token()).body().get(0).path("selfApproved").asBoolean()).isTrue();
    }
}
