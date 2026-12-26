package al.frenchtacos.platform.finance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import al.frenchtacos.platform.IntegrationTest;
import al.frenchtacos.platform.auth.Role;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import tools.jackson.databind.JsonNode;

class FinanceTest extends IntegrationTest {
    private long branch;
    private Actor manager;

    @BeforeEach
    void setUp() {
        branch = newBranch();
        manager = actor(Role.MANAGER, branch);
    }

    private UUID openShift() {
        String token = post("/api/devices", manager.token(), Map.of("branchId", branch, "kind", "TILL", "name", "Arka 1")).body().path("token").asString();
        UUID id = UUID.randomUUID();
        var request = mvc.post().uri("/api/pos/shifts").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("id", id, "openingFloat", 5000))).header("X-Device", token).header("Authorization", "Bearer " + manager.token());
        assertThat(request.exchange().getResponse().getStatus()).isEqualTo(200);
        return id;
    }

    private Map<String, Object> expense(String category, int amount, String paidFrom) {
        return new HashMap<>(Map.of("id", UUID.randomUUID(), "branchId", branch, "category", category, "amount", amount, "description", "Servis pllake", "paidFrom", paidFrom));
    }

    private int drawer(UUID shift) {
        return db.sql("select coalesce(sum(case kind when 'ADD' then amount else -amount end), 0) from cash_entry where shift_id = ?").param(shift).query(Integer.class).single();
    }

    @Test
    void anExpenseFromTheDrawerLeavesTheShiftAndComesBackWhenVoided() {
        assertThat(post("/api/expenses", manager.token(), expense("REPAIR", 8400, "DRAWER")).code()).isEqualTo("no_open_shift");
        UUID shift = openShift();
        Map<String, Object> body = expense("REPAIR", 8400, "DRAWER");
        for (int i = 0; i < 2; i++) assertThat(post("/api/expenses", manager.token(), body).status()).isEqualTo(200);
        assertThat(drawer(shift)).isEqualTo(-8400);
        assertThat(post("/api/expenses/" + body.get("id") + "/void", manager.token(), null).status()).isEqualTo(204);
        assertThat(drawer(shift)).isZero();
        assertThat(get("/api/expenses?branchId=" + branch, manager.token()).body().size()).isEqualTo(1);
        assertThatThrownBy(() -> db.sql("delete from expense where id = ?").param(body.get("id")).update()).hasMessageContaining("append_only");
    }

    @Test
    void whatIsLeftSubtractsOnlyTheDaysAnExpenseCovers() {
        int revenue = order(manager.token(), branch, "COUNTER", product("fries-s"), 4).body().path("total").asInt();
        Map<String, Object> rent = expense("RENT", 30_000, "BANK");
        LocalDate business = LocalDate.parse(get("/api/reports/today", manager.token()).body().path("day").asString());
        rent.put("fromDay", business.minusDays(9));
        rent.put("toDay", business.plusDays(20));
        post("/api/expenses", manager.token(), rent);
        post("/api/expenses", manager.token(), expense("GOODS", 50_000, "BANK"));
        JsonNode profit = get("/api/reports/profit?period=DAY&branchId=" + branch, manager.token()).body();
        assertThat(profit.path("gross").asInt()).isEqualTo(revenue);
        assertThat(profit.path("net").asInt()).isEqualTo(Math.round(revenue / 1.2f));
        int ingredients = 0;
        for (JsonNode c : profit.path("costs")) {
            if (c.path("key").asString().equals("INGREDIENTS")) ingredients = c.path("amount").asInt();
            else assertThat(c.path("key").asString() + c.path("amount").asInt()).isEqualTo("RENT1000");
        }
        assertThat(profit.path("left").asInt()).isEqualTo(profit.path("net").asInt() - ingredients - 1000);
    }

    @Test
    void anInvoicePhotoIsCheckedByItsContent() {
        Map<String, Object> body = expense("SUPPLIES", 100, "OWNER");
        post("/api/expenses", manager.token(), body);
        String path = "/api/expenses/" + body.get("id") + "/photo";
        byte[] png = new byte[40];
        System.arraycopy(new byte[] {(byte) 0x89, 'P', 'N', 'G'}, 0, png, 0, 4);
        assertThat(upload(path, "<script>".repeat(5).getBytes())).isEqualTo(422);
        assertThat(upload(path, png)).isEqualTo(204);
        var photo = mvc.get().uri(path).header("Authorization", "Bearer " + manager.token()).exchange().getResponse();
        assertThat(photo.getContentType()).isEqualTo("image/png");
        assertThat(get(path, actor(Role.MANAGER, 1L).token()).status()).isEqualTo(403);
    }

    private int upload(String path, byte[] data) {
        return mvc.post().uri(path).multipart().file(new MockMultipartFile("file", "a.png", "image/png", data)).header("Authorization", "Bearer " + manager.token()).exchange().getResponse().getStatus();
    }

    private Map<String, Object> invoice(Object orderId, String payment, List<?> lines) {
        Map<String, Object> body = new HashMap<>(Map.of("id", UUID.randomUUID(), "branchId", branch, "buyer", Map.of("nipt", "L00000000X", "name", "Studio Shembull"), "lines", lines, "payment", payment));
        if (orderId != null) body.put("orderId", orderId);
        return body;
    }

    @Test
    void anIssuedInvoiceIsOnlyCorrectedByAnotherDocument() {
        Map<String, Object> body = invoice(null, "BANK", List.of(Map.of("description", "10 × Medium Menu", "quantity", 10, "unitPrice", 740, "vatRate", 20)));
        JsonNode issued = post("/api/invoices", manager.token(), body).body();
        assertThat(issued.path("total").asInt()).isEqualTo(7400);
        assertThat(issued.path("documents").path(0).path("vat").path(0).path("net").asInt()).isEqualTo(6167);
        assertThat(issued.path("documents").path(0).path("nslf").asString()).startsWith("TEST-");
        assertThat(get("/api/buyers/L00000000X", manager.token()).body().path("name").asString()).isEqualTo("Studio Shembull");
        assertThat(get("/api/reports/profit?period=DAY&branchId=" + branch, manager.token()).body().path("invoices").asInt()).isEqualTo(6167);
        String correct = "/api/invoices/" + body.get("id") + "/correct";
        assertThat(post(correct, manager.token(), Map.of("reason", "Çmim i gabuar")).body().path("documents").path(1).path("total").asInt()).isEqualTo(-7400);
        assertThat(post(correct, manager.token(), Map.of("reason", "Çmim i gabuar")).code()).isEqualTo("already_corrected");
        assertThat(get("/api/reports/profit?period=DAY&branchId=" + branch, manager.token()).body().path("invoices").asInt()).isZero();
        assertThatThrownBy(() -> db.sql("update invoice set total = 1 where id = ?").param(body.get("id")).update()).hasMessageContaining("append_only");
        assertThat(get("/api/fiscal/documents?branchId=" + branch, manager.token()).body().size()).isEqualTo(2);
    }

    @Test
    void anInvoiceForAnOrderPaysItOnce() {
        JsonNode order = order(manager.token(), branch, "PHONE", product("fries-s"), 3).body();
        JsonNode issued = post("/api/invoices", manager.token(), invoice(order.path("id").asString(), "BANK", List.of())).body();
        assertThat(issued.path("total").asInt()).isEqualTo(order.path("total").asInt());
        assertThat(issued.path("lines").path(0).path("quantity").asInt()).isEqualTo(3);
        assertThat(post("/api/invoices", manager.token(), invoice(order.path("id").asString(), "BANK", List.of())).code()).isEqualTo("already_paid");
        assertThat(post("/api/invoices/" + issued.path("id").asString() + "/correct", manager.token(), Map.of("reason", "x")).code()).isEqualTo("cancel_order_instead");
        assertThat(get("/api/reports/profit?period=DAY&branchId=" + branch, manager.token()).body().path("invoices").asInt()).isZero();
        assertThat(get("/api/branches/" + branch + "/now", manager.token()).body().path("bank").asInt()).isEqualTo(order.path("total").asInt());
        Actor approver = actor(Role.MANAGER, branch);
        assertThat(post("/api/orders/" + order.path("id").asString() + "/cancel", manager.token(), Map.of("reason", "CUSTOMER_LEFT", "foodFate", "NOT_COOKED", "approverId", approver.id(), "approverPin", approver.pin())).status()).isEqualTo(200);
        assertThat(get("/api/branches/" + branch + "/now", manager.token()).body().path("bank").asInt()).isZero();
        assertThat(post("/api/invoices", manager.token(), Map.of("id", UUID.randomUUID(), "branchId", branch, "buyer", Map.of("nipt", "123", "name", "x"), "lines", List.of(), "payment", "BANK")).status()).isEqualTo(400);
    }
}
