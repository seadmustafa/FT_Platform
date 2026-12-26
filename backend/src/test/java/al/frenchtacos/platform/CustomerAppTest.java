package al.frenchtacos.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.loyalty.Campaigns;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

class CustomerAppTest extends IntegrationTest {
    private static final long BRANCH = 3;
    @Autowired Campaigns campaigns;

    @BeforeEach
    void open() {
        alwaysOpen(BRANCH);
    }

    private Map<String, Object> basket(Object... extra) {
        Map<String, Object> body = new HashMap<>(Map.of("branchId", BRANCH, "channel", "APP", "fulfilment", "PICKUP",
            "lines", List.of(Map.of("productId", product("medium"), "quantity", 1, "optionIds", List.of(option("m-doner"), option("s-garlic"))))));
        for (int i = 0; i < extra.length; i += 2) body.put((String) extra[i], extra[i + 1]);
        return body;
    }

    private String completed(Customer c, Object... extra) {
        String id = post("/api/customer/orders", c.token(), basket(extra)).body().path("id").asString();
        post("/api/orders/" + id + "/accept", hq.token(), Map.of("minutes", 15));
        post("/api/orders/" + id + "/ready", hq.token(), Map.of());
        assertThat(post("/api/orders/" + id + "/complete", hq.token(), Map.of()).status()).isEqualTo(200);
        return id;
    }

    private int points(Customer c) {
        return get("/api/customer/points", c.token()).body().path("balance").asInt();
    }

    private void give(Customer c, int points) {
        db.sql("insert into points_entry (customer_id, delta, reason) values (?, ?, 'ADJUSTED')").params(c.id(), points).update();
    }

    @Test
    void codeWorksOnceAndExpiresAfterFiveWrongTries() {
        String phone = "+355690000123";
        post("/api/public/login/code", null, Map.of("phone", phone));
        String code = lastCode(phone);
        assertThat(post("/api/public/login", null, Map.of("phone", phone, "code", code)).body().path("token").asString()).isNotBlank();
        assertThat(post("/api/public/login", null, Map.of("phone", phone, "code", code)).code()).isEqualTo("code_expired");
        post("/api/public/login/code", null, Map.of("phone", phone));
        code = lastCode(phone);
        String wrong = code.equals("000000") ? "111111" : "000000";
        for (int i = 0; i < 5; i++) assertThat(post("/api/public/login", null, Map.of("phone", phone, "code", wrong)).code()).isEqualTo("bad_code");
        assertThat(post("/api/public/login", null, Map.of("phone", phone, "code", code)).code()).isEqualTo("code_expired");
    }

    @Test
    void codesAreLimitedPerPhoneAndCountry() {
        for (int i = 0; i < 3; i++) assertThat(post("/api/public/login/code", null, Map.of("phone", "+355690000999")).status()).isEqualTo(204);
        assertThat(post("/api/public/login/code", null, Map.of("phone", "+355690000999")).code()).isEqualTo("too_many_codes");
        assertThat(post("/api/public/login/code", null, Map.of("phone", "+8801700000000")).code()).isEqualTo("phone_not_supported");
    }

    @Test
    void staffAndCustomersCannotUseEachOthersDoors() {
        Customer c = customer();
        assertThat(get("/api/orders", c.token()).status()).isEqualTo(403);
        assertThat(get("/api/staff", c.token()).status()).isEqualTo(403);
        assertThat(get("/api/customer/me", hq.token()).status()).isEqualTo(403);
        assertThat(get("/api/customer/me", null).status()).isEqualTo(401);
        assertThat(get("/api/public/menu?branchId=3", null).body().path("products").size()).isGreaterThan(50);
    }

    @Test
    void customersSeeOnlyTheirOwnOrders() {
        Customer a = customer();
        Customer b = customer();
        String id = post("/api/customer/orders", a.token(), basket()).body().path("id").asString();
        assertThat(get("/api/customer/orders/" + id, a.token()).status()).isEqualTo(200);
        assertThat(get("/api/customer/orders/" + id, b.token()).status()).isEqualTo(404);
        assertThat(get("/api/customer/orders", b.token()).body().size()).isZero();
        // Klienti nuk e zgjedh dot vetë kanalin apo emrin e një tjetri.
        Reply forged = post("/api/customer/orders", b.token(), basket("channel", "COUNTER", "customerPhone", a.phone()));
        assertThat(forged.body().path("channel").asString()).isEqualTo("APP");
        assertThat(forged.body().path("customerPhone").asString()).isEqualTo(b.phone());
        assertThat(forged.body().path("status").asString()).isEqualTo("PENDING");
    }

    @Test
    void pointsArriveOnCompletionAndLeaveOnCancellation() {
        Customer c = customer();
        String id = completed(c);
        assertThat(points(c)).isEqualTo(54);
        Actor manager = actor(Role.MANAGER, BRANCH);
        post("/api/orders/" + id + "/cancel", manager.token(), Map.of("reason", "WRONG_ORDER", "foodFate", "DISCARDED", "approverId", manager.id(), "approverPin", manager.pin()));
        assertThat(points(c)).isZero();
        assertThatThrownBy(() -> db.sql("delete from points_entry").update()).hasMessageContaining("append_only");
        List<String> kinds = db.sql("select title from notification where customer_id = ? order by id").param(c.id()).query(String.class).list();
        assertThat(kinds).hasSize(4).anyMatch(t -> t.equals("+54 pikë")).anyMatch(t -> t.endsWith("është gati"));
    }

    @Test
    void rewardBecomesACouponThatWorksOnce() {
        Customer c = customer();
        give(c, 450);
        long reward = get("/api/customer/points", c.token()).body().path("rewards").get(0).path("id").asLong();
        long coupon = post("/api/customer/rewards/" + reward + "/redeem", c.token(), Map.of()).body().get(0).path("id").asLong();
        assertThat(points(c)).isEqualTo(50);
        assertThat(post("/api/customer/rewards/" + reward + "/redeem", c.token(), Map.of()).code()).isEqualTo("not_enough_points");
        assertThat(post("/api/customer/orders", c.token(), basket("couponId", coupon)).code()).isEqualTo("coupon_product_missing");
        List<Object> lines = List.of(Map.of("productId", product("medium"), "quantity", 1, "optionIds", List.of(option("m-doner"), option("s-garlic"))), Map.of("productId", product("pepsi"), "quantity", 1, "optionIds", List.of()));
        int pepsi = db.sql("select price_at(?, ?, now())").params(product("pepsi"), BRANCH).query(Integer.class).single();
        Reply quote = post("/api/customer/quote", c.token(), basket("couponId", coupon, "lines", lines));
        assertThat(quote.body().path("discount").asInt()).isEqualTo(pepsi);
        Reply placed = post("/api/customer/orders", c.token(), basket("couponId", coupon, "lines", lines));
        assertThat(placed.body().path("total").asInt()).isEqualTo(540);
        assertThat(post("/api/customer/orders", c.token(), basket("couponId", coupon, "lines", lines)).code()).isEqualTo("coupon_not_valid");
        assertThat(post("/api/customer/orders", customer().token(), basket("couponId", coupon, "lines", lines)).code()).isEqualTo("coupon_not_valid");
        // Kur filiali nuk e pranon porosinë, kuponi kthehet.
        post("/api/orders/" + placed.body().path("id").asString() + "/reject", hq.token(), Map.of("reason", "KITCHEN_FULL"));
        assertThat(get("/api/customer/coupons", c.token()).body().size()).isEqualTo(1);
    }

    @Test
    void offersReachTheRightPeopleAtMostOncePerWeek() {
        Customer weekly = customer();
        for (int i = 0; i < 4; i++) completed(weekly);
        Customer quiet = customer();
        for (int i = 0; i < 4; i++) completed(quiet);
        put("/api/customer/me", quiet.token(), Map.of("name", "Q", "locale", "en", "offersEnabled", false, "orderUpdatesEnabled", true));
        Customer other = customer();
        Map<String, Object> campaign = Map.of("title", Map.of("sq", "15% zbritje"), "body", Map.of("sq", "Vetëm këtë javë"), "audience", "WEEKLY", "kind", "PERCENT", "value", 15,
            "minSubtotal", 0, "sendAt", Instant.now().minusSeconds(5), "validUntil", Instant.now().plus(7, ChronoUnit.DAYS));
        assertThat(post("/api/crm/campaigns", actor(Role.MANAGER, BRANCH).token(), campaign).status()).isEqualTo(403);
        assertThat(post("/api/crm/campaigns", hq.token(), campaign).status()).isEqualTo(200);
        campaigns.sendDue();
        assertThat(get("/api/customer/coupons", weekly.token()).body().size()).isEqualTo(1);
        assertThat(get("/api/customer/coupons", quiet.token()).body().size()).isZero();
        assertThat(get("/api/customer/coupons", other.token()).body().size()).isZero();
        post("/api/crm/campaigns", hq.token(), campaign);
        campaigns.sendDue();
        assertThat(get("/api/customer/coupons", weekly.token()).body().size()).isEqualTo(1);
        long coupon = get("/api/customer/coupons", weekly.token()).body().get(0).path("id").asLong();
        assertThat(post("/api/customer/quote", weekly.token(), basket("couponId", coupon)).body().path("total").asInt()).isEqualTo(540 - 81);
    }

    @Test
    void codesCanBeClaimedOnce() {
        Customer c = customer();
        post("/api/crm/campaigns", hq.token(), Map.ofEntries(Map.entry("title", Map.of("sq", "100 L")), Map.entry("body", Map.of("sq", "Mirë se erdhe")), Map.entry("audience", "CODE"), Map.entry("kind", "AMOUNT"),
            Map.entry("value", 100), Map.entry("minSubtotal", 1000), Map.entry("code", "TIRANA100"), Map.entry("sendAt", Instant.now().minusSeconds(5)), Map.entry("validUntil", Instant.now().plus(7, ChronoUnit.DAYS))));
        assertThat(post("/api/customer/coupons/code", c.token(), Map.of("code", "nuk-ka")).code()).isEqualTo("code_unknown");
        long coupon = post("/api/customer/coupons/code", c.token(), Map.of("code", "tirana100")).body().get(0).path("id").asLong();
        assertThat(post("/api/customer/coupons/code", c.token(), Map.of("code", "TIRANA100")).code()).isEqualTo("code_already_used");
        assertThat(post("/api/customer/quote", c.token(), basket("couponId", coupon)).code()).isEqualTo("coupon_min_subtotal");
    }

    @Test
    void deliveryStaysInTheZoneAndClosedBranchesTakeScheduledOrders() {
        Customer c = customer();
        Map<String, Object> durres = Map.of("street", "Durrës", "lat", 41.32, "lng", 19.45);
        assertThat(post("/api/customer/orders", c.token(), basket("fulfilment", "DELIVERY", "address", durres)).code()).isEqualTo("address_too_far");
        assertThat(post("/api/customer/orders", c.token(), basket("fulfilment", "DELIVERY", "address", Map.of("street", "Rr. Medar Shtylla", "lat", 41.313, "lng", 19.807))).body().path("total").asInt()).isEqualTo(740);
        assertThat(post("/api/customer/orders", c.token(), basket("branchId", 7)).code()).isEqualTo("branch_closed");
        Instant later = Instant.now().plus(2, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MINUTES);
        String id = post("/api/customer/orders", c.token(), basket("scheduledFor", later)).body().path("id").asString();
        assertThat(post("/api/orders/" + id + "/accept", hq.token(), Map.of("minutes", 15)).body().path("promisedAt").asString()).isEqualTo(later.toString());
        assertThat(post("/api/customer/orders", c.token(), basket("scheduledFor", Instant.now().plus(5, ChronoUnit.DAYS))).code()).isEqualTo("time_not_available");
    }

    @Test
    void onlyCompletedOrdersAreRatedOnceAndTheBranchReplies() {
        Customer c = customer();
        String open = post("/api/customer/orders", c.token(), basket()).body().path("id").asString();
        Map<String, Object> review = Map.of("food", 3, "delivery", 5, "tags", List.of("COLD"), "comment", "Erdhi ftohtë");
        assertThat(post("/api/customer/orders/" + open + "/review", c.token(), review).status()).isEqualTo(409);
        String id = completed(c);
        assertThat(post("/api/customer/orders/" + id + "/review", c.token(), review).status()).isEqualTo(204);
        assertThat(post("/api/customer/orders/" + id + "/review", c.token(), review).status()).isEqualTo(409);
        assertThat(post("/api/crm/reviews/" + id + "/reply", actor(Role.MANAGER, 1L).token(), Map.of("reply", "x")).code()).isEqualTo("branch_forbidden");
        assertThat(post("/api/crm/reviews/" + id + "/reply", actor(Role.MANAGER, BRANCH).token(), Map.of("reply", "Na vjen keq")).status()).isEqualTo(204);
        Reply seen = get("/api/customer/orders/" + id, c.token());
        assertThat(seen.body().path("review").path("reply").asString()).isEqualTo("Na vjen keq");
        assertThat(seen.body().path("review").has("delivery")).isFalse();
    }

    @Test
    void deletingTheAccountRemovesThePersonButKeepsTheSale() {
        Customer c = customer();
        String id = completed(c);
        assertThat(call(HttpMethod.DELETE, "/api/customer/me", c.token(), null).status()).isEqualTo(204);
        assertThat(get("/api/customer/me", c.token()).status()).isEqualTo(401);
        Reply order = get("/api/orders/" + id, hq.token());
        assertThat(order.body().path("order").has("customerPhone")).isFalse();
        assertThat(order.body().path("order").path("total").asInt()).isEqualTo(540);
        assertThat(db.sql("select count(*) from customer where phone = ?").param(c.phone()).query(Integer.class).single()).isZero();
    }
}
