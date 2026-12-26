package al.frenchtacos.platform.whatsapp;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.order.OrderModel.Order;
import al.frenchtacos.platform.order.Orders;
import al.frenchtacos.platform.whatsapp.Conversations.Conversation;
import al.frenchtacos.platform.whatsapp.Conversations.Message;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Kutia e WhatsApp-it për stafin. Bisedat pa filial ende i shohin të gjithë. */
@RestController
@RequestMapping("/api/whatsapp")
@PreAuthorize("hasAuthority('ACCEPT_ORDERS')")
class InboxController {
    private final Conversations conversations;
    private final Orders orders;
    private final JdbcClient db;
    private final WhatsAppClient whatsapp;
    private final boolean ai;
    private final boolean demo;

    InboxController(Conversations conversations, Orders orders, JdbcClient db, WhatsAppClient whatsapp, @Value("${app.ai.key}") String key, org.springframework.core.env.Environment environment) {
        this.conversations = conversations;
        this.orders = orders;
        this.db = db;
        this.whatsapp = whatsapp;
        this.ai = !key.isBlank();
        this.demo = environment.acceptsProfiles(org.springframework.core.env.Profiles.of("demo"));
    }

    record Detail(Conversation conversation, List<Message> messages, List<Order> orders, boolean windowOpen) {}
    record Reply(@NotBlank @Size(max = 1000) String text) {}
    record ModeInput(@NotNull Conversations.Mode mode) {}

    @GetMapping("/status")
    Map<String, Boolean> status() {
        return Map.of("connected", whatsapp.configured(), "ai", ai, "simulator", demo);
    }

    @GetMapping("/conversations")
    List<Conversation> list(@AuthenticationPrincipal StaffUser user) {
        return conversations.list(user.branchFilter(null));
    }

    @GetMapping("/conversations/{id}")
    Detail get(@AuthenticationPrincipal StaffUser user, @PathVariable long id) {
        Conversation c = visible(user, id);
        boolean window = c.lastInboundAt() != null && c.lastInboundAt().isAfter(java.time.Instant.now().minus(java.time.Duration.ofHours(24)));
        List<Order> placed = db.sql("select id from orders where conversation_id = ? order by created_at desc limit 3").param(id).query(UUID.class).list().stream().map(orders::get).toList();
        return new Detail(c, conversations.messages(id, 200), placed, window);
    }

    @PostMapping("/conversations/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void read(@AuthenticationPrincipal StaffUser user, @PathVariable long id) {
        visible(user, id);
        db.sql("update conversation set unread = 0 where id = ?").param(id).update();
    }

    /** Kush përgjigjet e merr bisedën; asistenti hesht derisa t'i kthehet. */
    @PostMapping("/conversations/{id}/reply")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reply(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody Reply body) {
        visible(user, id);
        setMode(id, Conversations.Mode.HUMAN, user);
        conversations.say(id, body.text.trim(), List.of(), user.id());
    }

    @PutMapping("/conversations/{id}/mode")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void mode(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody ModeInput body) {
        visible(user, id);
        setMode(id, body.mode, user);
    }

    private void setMode(long id, Conversations.Mode mode, StaffUser user) {
        boolean human = mode == Conversations.Mode.HUMAN;
        db.sql("update conversation set mode = ?, assigned_to = ?, handoff_reason = case when ? then handoff_reason end, unread = 0 where id = ?").params(mode.name(), human ? user.id() : null, human, id).update();
    }

    private Conversation visible(StaffUser user, long id) {
        Conversation c = conversations.find(id).orElseThrow(ApiException::notFound);
        if (c.branchId() != null) user.requireBranch(c.branchId());
        return c;
    }
}

/** Shkruan si të ishte klient, për ta provuar asistentin pa llogari të Meta-s. Ekziston vetëm në profilin demo. */
@RestController
@Profile("demo")
@PreAuthorize("hasAuthority('ACCEPT_ORDERS')")
class SimulatorController {
    private final Conversations conversations;

    SimulatorController(Conversations conversations) {
        this.conversations = conversations;
    }

    record Incoming(@NotNull @Pattern(regexp = "\\+\\d{8,15}") String phone, @NotNull @Size(max = 80) String name, @NotBlank @Size(max = 1000) String text, String buttonId) {}

    @PostMapping("/api/whatsapp/simulator")
    Map<String, Long> send(@Valid @RequestBody Incoming body) {
        return Map.of("conversationId", conversations.receive(body.phone, body.name, "sim-" + UUID.randomUUID(), body.text, body.buttonId));
    }
}
