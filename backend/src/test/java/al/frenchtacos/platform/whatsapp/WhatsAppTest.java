package al.frenchtacos.platform.whatsapp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import al.frenchtacos.platform.IntegrationTest;
import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.whatsapp.Conversations.Message;
import al.frenchtacos.platform.whatsapp.Conversations.Mode;
import al.frenchtacos.platform.whatsapp.Interpreter.*;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** AI-ja zëvendësohet; gjithçka tjetër, nga webhook-u te porosia, është e vërtetë. */
class WhatsAppTest extends IntegrationTest {
    @MockitoBean Interpreter ai;
    @Autowired Assistant assistant;
    @Autowired Conversations conversations;
    private String phone;
    private long branch;
    private String branchCode;

    @BeforeEach
    void start() {
        reset(ai);
        phone = "+35568" + (1_000_000 + ThreadLocalRandom.current().nextInt(8_999_999));
        branch = db.sql("select id from branch where lat is not null order by id limit 1").query(Long.class).single();
        branchCode = db.sql("select code from branch where id = ?").param(branch).query(String.class).single();
        db.sql("select id from branch").query(Long.class).list().forEach(this::alwaysOpen);
    }

    private int webhook(String waId, Map<String, Object> message, String secret) throws Exception {
        Map<String, Object> full = new java.util.HashMap<>(message);
        full.put("from", phone.substring(1));
        full.put("id", waId);
        String body = mapper.writeValueAsString(Map.of("entry", List.of(Map.of("changes", List.of(Map.of("value", Map.of("contacts", List.of(Map.of("profile", Map.of("name", "Ana"))), "messages", List.of(full))))))));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return mvc.post().uri("/api/public/whatsapp/webhook").contentType(MediaType.APPLICATION_JSON).content(body)
            .header("X-Hub-Signature-256", "sha256=" + HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)))).exchange().getResponse().getStatus();
    }

    private long write(String text) throws Exception {
        assertThat(webhook("wamid." + UUID.randomUUID(), Map.of("type", "text", "text", Map.of("body", text)), "sekret-prove")).isEqualTo(200);
        return handled();
    }

    private long press(String button) throws Exception {
        assertThat(webhook("wamid." + UUID.randomUUID(), Map.of("type", "interactive", "interactive", Map.of("type", "button_reply", "button_reply", Map.of("id", button, "title", button))), "sekret-prove")).isEqualTo(200);
        return handled();
    }

    private long handled() {
        long id = db.sql("select id from conversation where phone = ?").param(phone).query(Long.class).single();
        assistant.handle(id);
        return id;
    }

    private Message last(long id) {
        return conversations.messages(id, 50).getLast();
    }

    private static Answer answer(Intent intent, Wish wish) {
        return new Answer(intent, null, "sq", "Çfarë mishi do?", wish);
    }

    private Wish medium(String meat) {
        return new Wish(branchCode, false, List.of(new Item("medium", 2, List.of(meat, "s-garlic"), null)), null, null, null, null, null, 0);
    }

    private Map<String, Object> order(long conversation) {
        return db.sql("select id::text, status, channel, total, number from orders where conversation_id = ? order by created_at desc limit 1").param(conversation).query().singleRow();
    }

    @Test
    void onlyMetaCanDeliverMessages() throws Exception {
        assertThat(webhook("x", Map.of("type", "text", "text", Map.of("body", "hej")), "tjeter")).isEqualTo(403);
        assertThat(mvc.get().uri("/api/public/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verifikim-prove&hub.challenge=123")).hasStatusOk().hasBodyTextEqualTo("123");
        assertThat(get("/api/public/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=gabim&hub.challenge=123", null).status()).isEqualTo(403);
    }

    @Test
    void sameMessageTwiceIsKeptOnce() throws Exception {
        for (int i = 0; i < 2; i++) webhook("wamid.same-" + phone, Map.of("type", "text", "text", Map.of("body", "hej")), "sekret-prove");
        assertThat(db.sql("select count(*) from wa_message m join conversation c on c.id = m.conversation_id where c.phone = ?").param(phone).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void nothingIsOrderedBeforeTheCustomerConfirms() throws Exception {
        when(ai.interpret(any())).thenReturn(answer(Intent.PROPOSE, medium("m-doner")));
        long id = write("2 medium me doner e garlic");
        Message summary = last(id);
        assertThat(summary.body()).contains("2 × ").contains("Totali").contains("E konfirmon?");
        assertThat(summary.buttons()).hasSize(3).allSatisfy(b -> assertThat(b.title()).hasSizeLessThanOrEqualTo(20));
        assertThat(db.sql("select count(*) from orders where conversation_id = ?").param(id).query(Long.class).single()).isZero();

        press(summary.buttons().getFirst().id());
        Map<String, Object> order = order(id);
        assertThat(order).containsEntry("status", "PENDING").containsEntry("channel", "WHATSAPP");
        assertThat(last(id).body()).startsWith("E dërguam te");

        press(summary.buttons().getFirst().id());
        assertThat(db.sql("select count(*) from orders where conversation_id = ?").param(id).query(Long.class).single()).isEqualTo(1);

        assertThat(post("/api/orders/" + order.get("id") + "/accept", hq.token(), Map.of("minutes", 15)).status()).isLessThan(300);
        assertThat(last(id).body()).contains("*" + order.get("number") + "*");
        assertThat(conversations.messages(id, 50)).filteredOn(m -> m.author().equals("BOT")).allSatisfy(m -> assertThat(m.body()).doesNotContain("{"));
    }

    @Test
    void anOldButtonDoesNotConfirmANewOrder() throws Exception {
        when(ai.interpret(any())).thenReturn(answer(Intent.PROPOSE, medium("m-doner")));
        String old = last(write("2 medium")).buttons().getFirst().id();
        write("ose jo, prape 2");
        long id = press(old);
        assertThat(last(id).body()).startsWith("Kjo porosi nuk vlen më");
        assertThat(db.sql("select count(*) from orders where conversation_id = ?").param(id).query(Long.class).single()).isZero();
    }

    @Test
    void aProductThatDoesNotExistIsNeverProposed() throws Exception {
        when(ai.interpret(any())).thenReturn(answer(Intent.PROPOSE, new Wish(branchCode, false, List.of(new Item("sushi", 1, List.of(), null)), null, null, null, null, null, 0)));
        long id = write("nje sushi");
        verify(ai, times(2)).interpret(any());
        assertThat(conversations.find(id).orElseThrow().mode()).isEqualTo(Mode.HUMAN);
        assertThat(last(id).buttons()).isEmpty();
    }

    @Test
    void rejectedOrderIsOfferedAtTheNextBranch() throws Exception {
        when(ai.interpret(any())).thenReturn(answer(Intent.PROPOSE, medium("m-doner")));
        long id = write("2 medium");
        press(last(id).buttons().getFirst().id());
        assertThat(post("/api/orders/" + order(id).get("id") + "/reject", hq.token(), Map.of("reason", "KITCHEN_FULL")).status()).isLessThan(300);
        List<Message> messages = conversations.messages(id, 50);
        assertThat(messages.get(messages.size() - 2).body()).contains("kuzhina është plot");
        press(messages.getLast().buttons().getFirst().id());
        assertThat(db.sql("select branch_id from orders where conversation_id = ? order by created_at desc limit 1").param(id).query(Long.class).single()).isNotEqualTo(branch);
    }

    @Test
    void allergyGoesToAPersonAndTheAssistantStaysQuiet() throws Exception {
        when(ai.interpret(any())).thenReturn(new Answer(Intent.HANDOFF, Reason.ALLERGY, "sq", "", null));
        long id = write("jam alergjik nga arrat");
        assertThat(last(id).body()).contains("alergjitë");
        reset(ai);
        write("jeni aty?");
        verify(ai, never()).interpret(any());

        var mira = actor(Role.MANAGER, branch);
        assertThat(get("/api/whatsapp/conversations", mira.token()).body().toString()).contains(phone);
        assertThat(post("/api/whatsapp/conversations/" + id + "/reply", mira.token(), Map.of("text", "Po, të dëgjoj.")).status()).isEqualTo(204);
        assertThat(last(id).staff()).isEqualTo(mira.username());
        put("/api/whatsapp/conversations/" + id + "/mode", mira.token(), Map.of("mode", "BOT"));
        when(ai.interpret(any())).thenReturn(answer(Intent.CHAT, null));
        write("dua nje medium");
        assertThat(last(id).body()).isEqualTo("Çfarë mishi do?");
    }

    @Test
    void aBrokenAssistantHandsOver() throws Exception {
        when(ai.interpret(any())).thenThrow(new IllegalStateException("jashtë shërbimit"));
        assertThat(conversations.find(write("hej")).orElseThrow().mode()).isEqualTo(Mode.HUMAN);
    }

    @Test
    void anotherBranchDoesNotSeeTheConversation() throws Exception {
        when(ai.interpret(any())).thenReturn(answer(Intent.PROPOSE, medium("m-doner")));
        long id = write("2 medium");
        long other = db.sql("select max(id) from branch").query(Long.class).single();
        var stranger = actor(Role.MANAGER, other);
        assertThat(get("/api/whatsapp/conversations/" + id, stranger.token()).status()).isEqualTo(403);
        assertThat(get("/api/whatsapp/conversations", stranger.token()).body().toString()).doesNotContain(phone);
        assertThat(get("/api/whatsapp/conversations", customer().token()).status()).isEqualTo(403);
    }

    @Test
    void aDeletedConversationLeavesTheOrder() throws Exception {
        when(ai.interpret(any())).thenReturn(answer(Intent.PROPOSE, medium("m-doner")));
        long id = write("2 medium");
        press(last(id).buttons().getFirst().id());
        String order = (String) order(id).get("id");
        db.sql("delete from conversation where id = ?").param(id).update();
        assertThat(get("/api/orders/" + order, hq.token()).status()).isEqualTo(200);
    }
}
