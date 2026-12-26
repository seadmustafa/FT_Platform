package al.frenchtacos.platform.alert;

import static org.assertj.core.api.Assertions.assertThat;

import al.frenchtacos.platform.IntegrationTest;
import al.frenchtacos.platform.auth.Role;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECPrivateKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AlertTest extends IntegrationTest {
    @Autowired Alerts alerts;

    private void cancel(Actor manager, long branch, int fries) {
        Actor approver = actor(Role.MANAGER, branch);
        String id = order(manager.token(), branch, "COUNTER", product("fries-s"), fries).body().path("id").asString();
        assertThat(post("/api/orders/" + id + "/cancel", manager.token(), Map.of("reason", "CUSTOMER_LEFT", "foodFate", "NOT_COOKED", "approverId", approver.id(), "approverPin", approver.pin())).status()).isEqualTo(200);
    }

    @Test
    void eachManagerSeesCancellationsOverTheirOwnLimit() {
        long branch = newBranch();
        Actor manager = actor(Role.MANAGER, branch);
        cancel(manager, branch, 1);
        cancel(manager, branch, 20);
        var inbox = get("/api/alerts?locale=it", manager.token()).body();
        assertThat(inbox.path("alerts").size()).isEqualTo(1);
        assertThat(inbox.path("unread").asInt()).isEqualTo(1);
        assertThat(inbox.path("alerts").path(0).path("title").asString()).contains("annullato", "3.000 L");
        assertThat(put("/api/alerts/preference", manager.token(), Map.of("cancelOver", 0, "muted", List.of("NEW_ORDER"))).status()).isEqualTo(204);
        assertThat(get("/api/alerts", manager.token()).body().path("alerts").size()).isEqualTo(2);
        post("/api/alerts/read", manager.token(), null);
        assertThat(get("/api/alerts", manager.token()).body().path("unread").asInt()).isZero();
        assertThat(get("/api/alerts", manager.token()).body().path("preference").path("cancelOver").asInt()).isZero();
        assertThat(get("/api/alerts", actor(Role.MANAGER, newBranch()).token()).body().path("alerts").size()).isZero();
        assertThat(get("/api/alerts", actor(Role.CASHIER, branch).token()).status()).isEqualTo(403);
    }

    @Test
    void aSilentTillIsReportedOnce() {
        long branch = newBranch();
        Actor manager = actor(Role.MANAGER, branch);
        post("/api/devices", manager.token(), Map.of("branchId", branch, "kind", "TILL", "name", "Arka 1"));
        db.sql("update device set last_seen_at = ? where branch_id = ?").params(java.time.OffsetDateTime.now().minusMinutes(31), branch).update();
        boolean sameDay = al.frenchtacos.platform.common.BusinessTime.dayOf(Instant.now().minusSeconds(31 * 60)).equals(al.frenchtacos.platform.common.BusinessTime.dayOf(Instant.now()));
        alerts.check();
        alerts.check();
        assertThat(get("/api/alerts", manager.token()).body().path("alerts").size()).isEqualTo(sameDay ? 1 : 0);
    }

    @Test
    void onlyRealPushServicesAreAccepted() {
        Actor manager = actor(Role.MANAGER, newBranch());
        String key = get("/api/alerts/push", manager.token()).body().path("key").asString();
        String auth = Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[16]);
        assertThat(post("/api/alerts/push", manager.token(), Map.of("endpoint", "https://fcm.googleapis.com/fcm/send/x", "p256dh", key, "auth", auth)).status()).isEqualTo(204);
        for (String bad : List.of("http://fcm.googleapis.com/x", "https://localhost/x", "https://fcm.googleapis.com.evil.example/x", "https://169.254.169.254/x")) {
            assertThat(post("/api/alerts/push", manager.token(), Map.of("endpoint", bad, "p256dh", key, "auth", auth)).status()).as(bad).isEqualTo(422);
        }
        assertThat(post("/api/alerts/push/off", manager.token(), Map.of("endpoint", "https://fcm.googleapis.com/fcm/send/x")).status()).isEqualTo(204);
    }

    /** Shembulli i RFC 8291, shtojca A. */
    @Test
    void encryptionMatchesTheStandard() throws Exception {
        Base64.Decoder b64 = Base64.getUrlDecoder();
        ECPublicKey sender = WebPush.point(b64.decode("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"));
        var secret = KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(new java.math.BigInteger(1, b64.decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")), sender.getParams()));
        byte[] sealed = WebPush.encrypt("When I grow up, I want to be a watermelon".getBytes(StandardCharsets.UTF_8), b64.decode("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"), b64.decode("BTBZMqHH6r4Tts7J_aSIgg"), new KeyPair(sender, secret), b64.decode("DGv6ra1nlYgDCS1FRnbzlw"));
        assertThat(Base64.getUrlEncoder().withoutPadding().encodeToString(sealed)).isEqualTo("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
    }
}
