package al.frenchtacos.platform.whatsapp;

import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.whatsapp.WhatsAppClient.Button;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;

/** Bisedat dhe mesazhet e tyre, pa vendosur çfarë t'i përgjigjet klientit. */
@Service
public class Conversations {
    /** Shënon një mesazh pa tekst (zë, foto, dokument). */
    static final String MEDIA = "media";
    private final JdbcClient db;
    private final Json json;

    Conversations(JdbcClient db, Json json) {
        this.db = db;
        this.json = json;
    }

    public enum Mode { BOT, HUMAN }
    public record Conversation(long id, String phone, String name, Long branchId, String locale, Mode mode, String handoffReason, String assignedTo, Draft draft, int draftVersion, int unread,
                               Instant lastInboundAt, Instant lastMessageAt, String lastMessage) {}
    public record Message(long id, String author, String staff, String body, List<Button> buttons, String buttonId, String state, String error, Instant at) {}

    private static final String SELECT = """
        select c.*, s.display_name as assignee, (select body from wa_message m where m.conversation_id = c.id order by id desc limit 1) as last_message
        from conversation c left join staff s on s.id = c.assigned_to""";

    public List<Conversation> list(Long[] branches) {
        return db.sql(SELECT + " where cast(:branches as bigint[]) is null or c.branch_id is null or c.branch_id = any(:branches) order by (c.mode = 'HUMAN' and c.unread > 0) desc, c.last_message_at desc limit 100")
            .param("branches", branches).query(this::map).list();
    }

    public java.util.Optional<Conversation> find(long id) {
        return db.sql(SELECT + " where c.id = ?").param(id).query(this::map).optional();
    }

    private Conversation map(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new Conversation(rs.getLong("id"), rs.getString("phone"), rs.getString("name"), Rows.id(rs, "branch_id"), rs.getString("locale"), Mode.valueOf(rs.getString("mode")), rs.getString("handoff_reason"),
            rs.getString("assignee"), json.read(rs.getString("draft"), Draft.class), rs.getInt("draft_version"), rs.getInt("unread"), Rows.instant(rs, "last_inbound_at"), Rows.instant(rs, "last_message_at"), rs.getString("last_message"));
    }

    public List<Message> messages(long id, int limit) {
        return db.sql("select * from (select m.*, s.display_name from wa_message m left join staff s on s.id = m.staff_id where conversation_id = ? order by m.id desc limit ?) x order by id").params(id, limit)
            .query((rs, i) -> new Message(rs.getLong("id"), rs.getString("author"), rs.getString("display_name"), rs.getString("body"), json.read(rs.getString("buttons"), new TypeReference<List<Button>>() {}),
                rs.getString("button_id"), rs.getString("state"), rs.getString("error"), Rows.instant(rs, "at"))).list();
    }

    /** Meta mund ta dërgojë të njëjtin mesazh disa herë; ID-ja e tij e lë vetëm një. */
    @Transactional
    public long receive(String phone, String name, String waId, String body, String buttonId) {
        String text = body.length() > 2000 ? body.substring(0, 2000) : body;
        long id = db.sql("insert into conversation (phone, name) values (?, ?) on conflict (phone) do update set name = coalesce(nullif(excluded.name, ''), conversation.name) returning id")
            .params(phone, name.length() > 80 ? name.substring(0, 80) : name).query(Long.class).single();
        int added = db.sql("insert into wa_message (conversation_id, wa_id, author, body, button_id, state) values (?, ?, 'CUSTOMER', ?, ?, 'RECEIVED') on conflict (wa_id) do nothing").params(id, waId, text, buttonId).update();
        if (added > 0) db.sql("update conversation set last_inbound_at = now(), last_message_at = now(), unread = unread + 1 where id = ?").param(id).update();
        return id;
    }

    public void say(long id, String body, List<Button> buttons, Long staffId) {
        db.sql("insert into wa_message (conversation_id, author, staff_id, body, buttons, state) values (?, ?, ?, ?, cast(? as jsonb), 'QUEUED')")
            .params(id, staffId == null ? "BOT" : "STAFF", staffId, body, json.write(buttons)).update();
        db.sql("update conversation set last_message_at = now() where id = ?").param(id).update();
    }

    public void failed(String waId, String error) {
        db.sql("update wa_message set state = 'FAILED', error = ? where wa_id = ?").params(error, waId).update();
    }

    /** Drafti i porosisë siç iu tregua klientit. "total" kap ndryshimet e çmimit mes propozimit dhe konfirmimit. */
    public record Draft(al.frenchtacos.platform.order.OrderModel.OrderInput order, int total, String summary) {}
}
