package al.frenchtacos.platform.pos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import al.frenchtacos.platform.IntegrationTest;
import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.fiscal.Fiscal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;

class PosTest extends IntegrationTest {
    @Autowired Fiscal fiscal;
    private long branch;
    private Actor cashier;
    private Actor manager;
    private String till;
    private JsonNode device;
    private String shift;
    private int ordinal;

    @BeforeEach
    void openTill() {
        // Çdo test merr filial të vetin, sepse një filial ka vetëm dy arka.
        String code = "T" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        branch = db.sql("insert into branch (legal_entity_id, code, name) values (1, ?, ?) returning id").params(code, code).query(Long.class).single();
        alwaysOpen(branch);
        cashier = actor(Role.CASHIER, branch);
        manager = actor(Role.MANAGER, branch);
        JsonNode paired = post("/api/devices", manager.token(), Map.of("branchId", branch, "kind", "TILL", "name", "Arka 1")).body();
        till = paired.path("token").asString();
        device = paired.path("device");
        shift = UUID.randomUUID().toString();
        ordinal = 0;
        assertThat(pos("shifts", Map.of("id", shift, "openingFloat", 5000)).status()).isEqualTo(200);
    }

    private Reply pos(String path, Object body) {
        return pos(till, cashier.token(), path, body);
    }

    private Reply pos(String deviceToken, String token, String path, Object body) {
        var request = body == null ? mvc.get().uri("/api/" + (path.startsWith("public") ? path : "pos/" + path)) : mvc.post().uri("/api/" + (path.startsWith("public") ? path : "pos/" + path)).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        request.header("X-Device", deviceToken);
        if (token != null) request.header("Authorization", "Bearer " + token);
        var response = request.exchange().getResponse();
        try {
            String text = response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
            return new Reply(response.getStatus(), text.startsWith("{") ? mapper.readTree(text) : mapper.createObjectNode());
        } catch (java.io.UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    private Map<String, Object> sale(int price, String method) {
        Instant at = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        Map<String, Object> sale = new HashMap<>();
        sale.put("id", UUID.randomUUID());
        sale.put("shiftId", shift);
        sale.put("number", 7);
        sale.put("fulfilment", "PICKUP");
        sale.put("lines", List.of(Map.of("productId", product("fries-s"), "quantity", 2, "unitPrice", price, "optionIds", List.of())));
        sale.put("payments", List.of(Map.of("id", UUID.randomUUID(), "method", method, "amount", 2 * price)));
        sale.put("cashTendered", 2 * price);
        sale.put("fiscal", Map.of("id", UUID.randomUUID(), "ordinal", ++ordinal, "issuedAt", at));
        sale.put("at", at);
        sale.put("offline", false);
        return sale;
    }

    private int friesPrice() {
        return db.sql("select price_at(?, ?, now())").params(product("fries-s"), branch).query(Integer.class).single();
    }

    @Test
    void aSaleSentTwiceIsOneSaleWithOneFiscalDocument() {
        var sale = sale(friesPrice(), "CASH");
        Reply first = pos("sales", sale);
        assertThat(first.status()).isEqualTo(200);
        assertThat(pos("sales", sale).status()).isEqualTo(200);
        JsonNode document = first.body().path("documents").path(0);
        assertThat(document.path("nslf").asString()).startsWith("TEST-");
        assertThat(document.path("test").asBoolean()).isTrue();
        assertThat(document.path("vat").path(0).path("net").asInt() + document.path("vat").path(0).path("vat").asInt()).isEqualTo(2 * friesPrice());
        assertThat(db.sql("select count(*) from payment where shift_id = ?::uuid").param(shift).query(Long.class).single()).isEqualTo(1);
        fiscal.send();
        assertThat(db.sql("select nivf from fiscal_document where order_id = ?").param(sale.get("id")).query(String.class).single()).startsWith("TEST-");
        assertThat(db.sql("select count(*) from audit_log where action = 'sale.price_difference' and branch_id = ?").param(branch).query(Long.class).single()).isZero();
    }

    @Test
    void anOfflineSaleKeepsWhatTheCustomerPaidAndLeavesATrace() {
        var sale = sale(friesPrice() - 10, "CASH");
        Instant yesterday = Instant.now().minus(20, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MILLIS);
        sale.put("at", yesterday);
        sale.put("fiscal", Map.of("id", UUID.randomUUID(), "ordinal", ordinal, "issuedAt", yesterday));
        sale.put("offline", true);
        JsonNode order = pos("sales", sale).body().path("order");
        assertThat(order.path("total").asInt()).isEqualTo(2 * (friesPrice() - 10));
        assertThat(order.path("offline").asBoolean()).isTrue();
        assertThat(Instant.parse(order.path("createdAt").asString())).isEqualTo(yesterday);
        assertThat(db.sql("select count(*) from audit_log where action = 'sale.price_difference' and branch_id = ?").param(branch).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void aManagerClosesTheShiftOfABrokenTill() {
        String path = "/api/shifts/" + shift + "/close";
        assertThat(post(path, manager.token(), Map.of("counted", 100, "explanation", " ")).status()).isEqualTo(400);
        assertThat(post(path, cashier.token(), Map.of("counted", 100, "explanation", "x")).status()).isEqualTo(403);
        JsonNode closed = post(path, manager.token(), Map.of("counted", 100, "explanation", "Arka u prish")).body().path("shift");
        assertThat(closed.path("counted").asInt()).isEqualTo(100);
        assertThat(post(path, manager.token(), Map.of("counted", 100, "explanation", "x")).code()).isEqualTo("shift_closed");
    }

    @Test
    void aLateSaleKeepsTheNameOfWhoeverMadeIt() {
        var sale = sale(friesPrice(), "CASH");
        var request = mvc.post().uri("/api/pos/sales").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(sale))
            .header("X-Device", till).header("Authorization", "Bearer " + manager.token()).header("X-Acting-For", cashier.id());
        assertThat(request.exchange().getResponse().getStatus()).isEqualTo(200);
        assertThat(db.sql("select created_by from orders where id = ?").param(sale.get("id")).query(Long.class).single()).isEqualTo(cashier.id());
    }

    @Test
    void theDrawerIsCountedBeforeTheExpectedAmountIsShown() {
        int total = 2 * friesPrice();
        pos("sales", sale(friesPrice(), "CASH"));
        pos("sales", sale(friesPrice(), "CARD_TERMINAL"));
        pos("shifts/" + shift + "/entries", Map.of("id", UUID.randomUUID(), "kind", "EXPENSE", "amount", 200, "note", "bukë"));
        assertThat(pos("state", null).body().path("shift").path("expected").isMissingNode() || pos("state", null).body().path("shift").path("expected").isNull()).isTrue();

        Reply short_ = pos("shifts/" + shift + "/close", Map.of("denominations", Map.of("1000", 1)));
        assertThat(short_.code()).isEqualTo("explanation_required");
        assertThat(short_.body().path("details").path("expected").asInt()).isEqualTo(5000 + total - 200);
        Reply closed = pos("shifts/" + shift + "/close", Map.of("denominations", Map.of("1000", 1), "explanation", "provë"));
        assertThat(closed.body().path("cash").asInt()).isEqualTo(total);
        assertThat(closed.body().path("card").asInt()).isEqualTo(total);
        assertThat(closed.body().path("shift").path("counted").asInt()).isEqualTo(1000);
        assertThat(pos("sales", sale(friesPrice(), "CASH")).code()).isEqualTo("shift_closed");
        assertThatThrownBy(() -> db.sql("update shift set counted = 9 where id = ?::uuid").param(shift).update()).hasMessageContaining("append_only");
    }

    @Test
    void cancellingAPaidOrderReturnsTheCashAndIssuesACorrection() {
        var sale = sale(friesPrice(), "CASH");
        pos("sales", sale);
        assertThat(post("/api/orders/" + sale.get("id") + "/cancel", cashier.token(), Map.of("reason", "CUSTOMER_LEFT", "foodFate", "DISCARDED", "approverId", manager.id(), "approverPin", manager.pin())).status()).isEqualTo(200);
        assertThat(db.sql("select sum(amount) from payment where order_id = ?").param(sale.get("id")).query(Long.class).single()).isZero();
        JsonNode documents = pos("orders/" + sale.get("id") + "/receipt", null).body().path("documents");
        assertThat(documents.size()).isEqualTo(2);
        assertThat(documents.path(1).path("kind").asString()).isEqualTo("CORRECTION");
        assertThat(documents.path(1).path("total").asInt()).isEqualTo(-2 * friesPrice());
        assertThatThrownBy(() -> db.sql("delete from fiscal_document where order_id = ?").param(sale.get("id")).update()).hasMessageContaining("append_only");
    }

    @Test
    void aPhoneOrderIsPaidOnceAtTheTill() {
        String id = UUID.randomUUID().toString();
        JsonNode order = post("/api/orders", cashier.token(), Map.of("id", id, "branchId", branch, "channel", "PHONE", "fulfilment", "PICKUP", "lines", List.of(Map.of("productId", product("fries-s"), "quantity", 1, "optionIds", List.of())))).body();
        int total = order.path("total").asInt();
        Map<String, Object> payment = Map.of("shiftId", shift, "payments", List.of(Map.of("id", UUID.randomUUID(), "method", "CASH", "amount", 100), Map.of("id", UUID.randomUUID(), "method", "CARD_TERMINAL", "amount", total - 100)),
            "fiscal", Map.of("id", UUID.randomUUID(), "ordinal", 1, "issuedAt", Instant.now()));
        assertThat(pos("orders/" + id + "/pay", payment).body().path("order").path("paymentMethod").asString()).isEqualTo("MIXED");
        assertThat(pos("orders/" + id + "/pay", payment).status()).isEqualTo(200);
        Map<String, Object> again = new HashMap<>(payment);
        again.put("payments", List.of(Map.of("id", UUID.randomUUID(), "method", "CASH", "amount", total)));
        assertThat(pos("orders/" + id + "/pay", again).code()).isEqualTo("already_paid");
    }

    @Test
    void theHallScreenShowsNumbersAndNothingElse() {
        String hall = post("/api/devices", manager.token(), Map.of("branchId", branch, "kind", "HALL", "name", "Salla")).body().path("token").asString();
        var sale = sale(friesPrice(), "CASH");
        pos("sales", sale);
        assertThat(pos(hall, null, "public/device/hall", null).body().path("preparing").path(0).asInt()).isEqualTo(7);
        post("/api/orders/" + sale.get("id") + "/ready", manager.token(), Map.of());
        JsonNode screen = pos(hall, null, "public/device/hall", null).body();
        assertThat(screen.path("ready").path(0).path("number").asInt()).isEqualTo(7);
        assertThat(pos(hall, null, "public/device", null).body().path("staff").size()).isZero();
        assertThat(pos(hall, cashier.token(), "state", null).status()).isEqualTo(403);
        assertThat(pos("e-panjohur", null, "public/device/hall", null).code()).isEqualTo("device_unknown");
    }

    @Test
    void thePinOpensOnlyThisBranchAndARemovedDeviceStops() {
        assertThat(pos(till, null, "public/device/pin", Map.of("staffId", cashier.id(), "pin", "4321")).body().path("token").asString()).isNotBlank();
        assertThat(pos(till, null, "public/device/pin", Map.of("staffId", actor(Role.CASHIER, 1L).id(), "pin", "4321")).status()).isEqualTo(403);
        assertThat(pos(till, null, "public/device/pin", Map.of("staffId", hq.id(), "pin", "4321")).status()).isEqualTo(403);
        assertThat(call(org.springframework.http.HttpMethod.DELETE, "/api/devices/" + device.path("id").asLong(), manager.token(), null).code()).isEqualTo("shift_open");
        assertThat(post("/api/devices", cashier.token(), Map.of("branchId", branch, "kind", "TILL", "name", "x")).status()).isEqualTo(403);
        JsonNode second = post("/api/devices", manager.token(), Map.of("branchId", branch, "kind", "TILL", "name", "Arka 2")).body().path("device");
        assertThat(second.path("numberFrom").asInt()).isEqualTo(30);
        assertThat(second.path("series").asString()).endsWith("-2");
        assertThat(post("/api/devices", manager.token(), Map.of("branchId", branch, "kind", "TILL", "name", "Arka 3")).code()).isEqualTo("too_many_tills");
    }
}
