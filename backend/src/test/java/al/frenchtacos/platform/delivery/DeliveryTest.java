package al.frenchtacos.platform.delivery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import al.frenchtacos.platform.IntegrationTest;
import al.frenchtacos.platform.auth.Role;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import tools.jackson.databind.JsonNode;

class DeliveryTest extends IntegrationTest {
    @Autowired private Dispatch dispatch;
    private long branch;
    private Actor manager;

    @BeforeEach
    void setUp() {
        // Motoristët janë të përbashkët, ndaj çdo test nis pa ata të testit tjetër.
        db.sql("update courier_shift set closed_at = now(), available = false where closed_at is null").update();
        db.sql("update delivery_offer set answer = 'WITHDRAWN' where answer is null").update();
        db.sql("update delivery set state = 'CANCELLED' where state <> 'DELIVERED'").update();
        branch = newBranch();
        db.sql("update branch set lat = 41.3275, lng = 19.8187 where id = ?").param(branch).update();
        manager = actor(Role.MANAGER, branch);
    }

    private Actor courier(double lat) {
        Actor courier = actor(Role.COURIER);
        assertThat(post("/api/courier/start", courier.token(), Map.of("id", UUID.randomUUID(), "openingFloat", 2000)).body().path("onDuty").asBoolean()).isTrue();
        assertThat(put("/api/courier/location", courier.token(), Map.of("lat", lat, "lng", 19.8187)).status()).isEqualTo(204);
        return courier;
    }

    private String delivery() {
        Map<String, Object> body = new HashMap<>(Map.of("branchId", branch, "channel", "PHONE", "fulfilment", "DELIVERY", "customerName", "Besa", "customerPhone", "+355695550199", "cashTendered", 5000,
            "address", Map.of("street", "Rr. Myslym Shyri", "landmark", "Ngjitur me farmacinë", "lat", 41.3305, "lng", 19.81), "lines", List.of(Map.of("productId", product("fries-s"), "quantity", 2, "optionIds", List.of()))));
        Reply reply = post("/api/orders", manager.token(), body);
        assertThat(reply.status()).isEqualTo(200);
        return reply.body().path("id").asString();
    }

    private Reply step(Actor courier, String order, String step) {
        return step(courier, UUID.randomUUID(), order, step, Instant.now());
    }

    private Reply step(Actor courier, UUID id, String order, String step, Instant at) {
        return post("/api/courier/steps", courier.token(), Map.of("id", id, "orderId", order, "step", step, "at", at.toString()));
    }

    private JsonNode view(Actor courier) {
        return get("/api/courier", courier.token()).body();
    }

    private JsonNode accept(Actor courier) {
        dispatch.run();
        return post("/api/courier/offers/" + view(courier).path("offer").path("id").asLong() + "/accept", courier.token(), null).body();
    }

    private String status(String order) {
        return db.sql("select status from orders where id = ?::uuid").param(order).query(String.class).single();
    }

    private UUID openShift() {
        String token = post("/api/devices", manager.token(), Map.of("branchId", branch, "kind", "TILL", "name", "Arka 1")).body().path("token").asString();
        UUID id = UUID.randomUUID();
        var request = mvc.post().uri("/api/pos/shifts").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("id", id, "openingFloat", 5000))).header("X-Device", token).header("Authorization", "Bearer " + manager.token());
        assertThat(request.exchange().getResponse().getStatus()).isEqualTo(200);
        return id;
    }

    @Test
    void theNearestCourierIsAskedFirstAndThenTheNext() {
        Actor far = courier(41.3575);
        Actor near = courier(41.3285);
        String order = delivery();
        dispatch.run();
        assertThat(view(far).has("offer")).isFalse();
        JsonNode offer = view(near).path("offer");
        assertThat(offer.path("orderId").asString()).isEqualTo(order);
        assertThat(offer.path("street").asString()).isEqualTo("Rr. Myslym Shyri");
        assertThat(offer.has("customer") || offer.has("phone")).isFalse();
        db.sql("update delivery_offer set expires_at = now() where order_id = ?::uuid").param(order).update();
        dispatch.run();
        assertThat(view(near).has("offer")).isFalse();
        assertThat(view(far).path("offer").path("orderId").asString()).isEqualTo(order);
        assertThat(post("/api/courier/offers/" + offer.path("id").asLong() + "/accept", near.token(), null).code()).isEqualTo("offer_gone");
        // Edhe ai refuzon: askush nuk pyetet dy herë brenda pak minutave.
        post("/api/courier/offers/" + view(far).path("offer").path("id").asLong() + "/decline", far.token(), null);
        dispatch.run();
        assertThat(view(near).has("offer") || view(far).has("offer")).isFalse();
        JsonNode waiting = get("/api/deliveries", manager.token()).body().path("waiting").path(0);
        assertThat(waiting.path("proposal").path("courierId").asLong()).isEqualTo(near.id());
    }

    @Test
    void aDeliveredOrderIsPaidReceiptedAndTheCashReachesTheTill() {
        Actor courier = courier(41.3285);
        String order = delivery();
        assertThat(accept(courier).path("jobs").size()).isEqualTo(1);
        assertThat(status(order)).isEqualTo("PREPARING");
        step(courier, order, "PICKED_UP");
        assertThat(status(order)).isEqualTo("READY");
        step(courier, order, "LEFT");
        assertThat(status(order)).isEqualTo("OUT_FOR_DELIVERY");
        UUID id = UUID.randomUUID();
        Instant at = Instant.now();
        step(courier, id, order, "DELIVERED", at);
        JsonNode after = step(courier, id, order, "DELIVERED", at).body();
        int total = db.sql("select total from orders where id = ?::uuid").param(order).query(Integer.class).single();
        assertThat(status(order)).isEqualTo("COMPLETED");
        assertThat(after.path("jobs").size()).isZero();
        assertThat(after.path("cash").asInt()).isEqualTo(total);
        assertThat(db.sql("select series || ':' || total from fiscal_document where order_id = ?::uuid").param(order).query(String.class).list()).hasSize(1).first().asString().endsWith("-D:" + total);

        assertThat(post("/api/courier/finish", courier.token(), null).code()).isEqualTo("cash_not_handed_over");
        post("/api/courier/handovers", courier.token(), Map.of("id", UUID.randomUUID(), "branchId", branch));
        JsonNode envelope = get("/api/deliveries/handovers", manager.token()).body().path(0);
        assertThat(envelope.path("amount").asInt()).isEqualTo(total);
        String receive = "/api/deliveries/handovers/" + envelope.path("id").asString() + "/receive";
        assertThat(post(receive, manager.token(), Map.of("counted", total)).code()).isEqualTo("no_open_shift");
        UUID till = openShift();
        assertThat(post(receive, manager.token(), Map.of("counted", total - 40)).status()).isEqualTo(204);
        assertThat(post(receive, manager.token(), Map.of("counted", total)).status()).isEqualTo(204);
        assertThat(db.sql("select sum(amount) from cash_entry where shift_id = ? and kind = 'ADD'").param(till).query(Integer.class).single()).isEqualTo(total - 40);
        // Çfarë mungonte mbetet te motoristi derisa ta sjellë.
        assertThat(view(courier).path("cash").asInt()).isEqualTo(40);
        assertThatThrownBy(() -> db.sql("update cash_handover set received = 0 where branch_id = ?").param(branch).update()).hasMessageContaining("append_only");
        post("/api/courier/handovers", courier.token(), Map.of("id", UUID.randomUUID(), "branchId", branch));
        post("/api/deliveries/handovers/" + get("/api/deliveries/handovers", manager.token()).body().path(0).path("id").asString() + "/receive", manager.token(), Map.of("counted", 40));
        assertThat(post("/api/courier/finish", courier.token(), null).body().path("onDuty").asBoolean()).isFalse();
    }

    @Test
    void noAnswerWaitsThenComesBackAndCanGoOutAgain() {
        Actor courier = courier(41.3285);
        String order = delivery();
        accept(courier);
        step(courier, order, "LEFT");
        assertThat(step(courier, order, "RETURNING").code()).isEqualTo("wait_for_customer");
        Instant asked = Instant.now().minusSeconds(400);
        JsonNode job = step(courier, UUID.randomUUID(), order, "NO_ANSWER", asked).body().path("jobs").path(0);
        assertThat(job.path("noAnswerVia").asString()).isEqualTo("SMS");
        var photo = mvc.post().uri("/api/courier/deliveries/" + order + "/photo").multipart().file(new MockMultipartFile("file", "x", "image/jpeg", new byte[] {(byte) 0xff, (byte) 0xd8, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12})).header("Authorization", "Bearer " + courier.token());
        assertThat(photo.exchange().getResponse().getStatus()).isEqualTo(200);
        step(courier, order, "RETURNING");
        step(courier, order, "RETURNED");
        JsonNode returned = get("/api/deliveries", manager.token()).body().path("returned").path(0);
        assertThat(returned.path("orderId").asString()).isEqualTo(order);
        assertThat(returned.path("photo").asBoolean()).isTrue();
        assertThat(post("/api/deliveries/" + order + "/again", manager.token(), null).status()).isEqualTo(204);
        accept(courier);
        step(courier, order, "LEFT");
        assertThat(step(courier, order, "DELIVERED").body().path("cash").asInt()).isPositive();
        assertThat(status(order)).isEqualTo("COMPLETED");
    }

    @Test
    void aCancelledOrderOnTheRoadComesBackAndMoneyTakenOfflineIsFlagged() {
        Actor courier = courier(41.3285);
        String order = delivery();
        accept(courier);
        step(courier, order, "LEFT");
        Actor second = actor(Role.MANAGER, branch);
        assertThat(post("/api/orders/" + order + "/cancel", manager.token(), Map.of("reason", "CUSTOMER_LEFT", "foodFate", "DISCARDED", "approverId", second.id(), "approverPin", second.pin())).status()).isEqualTo(200);
        assertThat(view(courier).path("jobs").path(0).path("state").asString()).isEqualTo("RETURNING");
        JsonNode after = step(courier, order, "DELIVERED").body();
        assertThat(after.path("cash").asInt()).isZero();
        assertThat(db.sql("select count(*) from alert where key = 'problem:' || ?").param(order).query(Integer.class).single()).isEqualTo(1);
        assertThat(step(courier, order, "RETURNED").body().path("jobs").size()).isZero();
    }

    @Test
    void aBranchAssignsByHandAndSeesOnlyItsOwnOrders() {
        Actor courier = courier(41.3285);
        String order = delivery();
        assertThat(post("/api/deliveries/" + order + "/assign", manager.token(), Map.of("courierId", courier.id())).status()).isEqualTo(204);
        assertThat(view(courier).path("jobs").path(0).path("address").path("landmark").asString()).isEqualTo("Ngjitur me farmacinë");
        Actor other = actor(Role.MANAGER, newBranch());
        assertThat(post("/api/deliveries/" + order + "/assign", other.token(), Map.of("courierId", courier.id())).status()).isEqualTo(403);
        JsonNode leg = get("/api/deliveries", other.token()).body().path("couriers").path(0).path("legs").path(0);
        assertThat(leg.has("branch")).isTrue();
        assertThat(leg.has("number") || leg.has("street") || leg.has("total")).isFalse();
        // Motoristi nuk hap asgjë tjetër në platformë.
        assertThat(get("/api/deliveries", courier.token()).status()).isEqualTo(403);
        assertThat(get("/api/reports/today", courier.token()).status()).isEqualTo(403);
        assertThat(get("/api/orders/" + order, courier.token()).status()).isEqualTo(403);
        assertThat(get("/api/orders?open=true", courier.token()).body().size()).isZero();
        assertThat(step(courier(41.33), order, "DELIVERED").status()).isEqualTo(403);
    }

    @Test
    void aLostPhoneFreesTheOrdersAndTheShortageStaysOnRecord() {
        Actor courier = courier(41.3285);
        String paid = delivery();
        accept(courier);
        step(courier, paid, "LEFT");
        step(courier, paid, "DELIVERED");
        String next = delivery();
        accept(courier);
        String shift = get("/api/deliveries", manager.token()).body().path("couriers").path(0).path("shiftId").asString();
        assertThat(post("/api/deliveries/shifts/" + shift + "/finish", actor(Role.MANAGER, newBranch()).token(), Map.of("note", "Provë")).status()).isEqualTo(403);
        assertThat(post("/api/deliveries/shifts/" + shift + "/finish", manager.token(), Map.of("note", "Humbi telefonin")).status()).isEqualTo(204);
        assertThat(db.sql("select state from delivery where order_id = ?::uuid").param(next).query(String.class).single()).isEqualTo("WAITING");
        assertThat(db.sql("select missing from courier_shift where id = ?::uuid").param(shift).query(Integer.class).single()).isPositive();
        assertThat(view(courier).path("onDuty").asBoolean()).isFalse();
    }

    @Test
    void whenEveryoneIsBusyOnlyPickupIsOffered() {
        courier(41.3285);
        assertThat(get("/api/public/config", null).body().path("deliveryAvailable").asBoolean()).isTrue();
        for (int i = 0; i < 3; i++) delivery();
        JsonNode config = get("/api/public/config", null).body();
        assertThat(config.path("deliveryMinutes").asInt()).isEqualTo(60);
        assertThat(config.path("deliveryAvailable").asBoolean()).isFalse();
        Customer customer = customer();
        Reply order = post("/api/customer/orders", customer.token(), Map.of("branchId", branch, "channel", "APP", "fulfilment", "DELIVERY", "customerPhone", customer.phone(), "address", Map.of("street", "Rr. e Durrësit"), "lines", List.of(Map.of("productId", product("fries-s"), "quantity", 1, "optionIds", List.of()))));
        assertThat(order.code()).isEqualTo("couriers_busy");
    }
}
