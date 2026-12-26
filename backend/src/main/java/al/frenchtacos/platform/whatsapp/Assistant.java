package al.frenchtacos.platform.whatsapp;

import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.catalog.Catalog;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.customer.CustomerUser;
import al.frenchtacos.platform.order.OrderModel.*;
import al.frenchtacos.platform.order.OrderService;
import al.frenchtacos.platform.whatsapp.Conversations.Conversation;
import al.frenchtacos.platform.whatsapp.Conversations.Draft;
import al.frenchtacos.platform.whatsapp.Conversations.Message;
import al.frenchtacos.platform.whatsapp.Conversations.Mode;
import al.frenchtacos.platform.whatsapp.WhatsAppClient.Button;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Drejton bisedën. AI thotë çfarë kuptoi; këtu kontrollohet menuja, llogaritet shuma, tregohet përmbledhja dhe,
 * vetëm pasi klienti e konfirmon, porosia shkon te filiali, ku e pranon ose e refuzon stafi.
 */
@Service
public class Assistant {
    private static final Logger log = LoggerFactory.getLogger(Assistant.class);
    private static final DateTimeFormatter HOUR = DateTimeFormatter.ofPattern("HH:mm").withZone(BusinessTime.TIRANA);
    private final JdbcClient db;
    private final Json json;
    private final Conversations conversations;
    private final Interpreter interpreter;
    private final Branches branches;
    private final Catalog catalog;
    private final OrderService orders;
    private final Texts texts;
    private final BusinessTime time;
    private final TransactionTemplate transaction;
    private final ExecutorService workers = Executors.newFixedThreadPool(4);

    Assistant(JdbcClient db, Json json, Conversations conversations, Interpreter interpreter, Branches branches, Catalog catalog, OrderService orders, Texts texts, BusinessTime time, TransactionTemplate transaction) {
        this.db = db;
        this.json = json;
        this.conversations = conversations;
        this.interpreter = interpreter;
        this.branches = branches;
        this.catalog = catalog;
        this.orders = orders;
        this.texts = texts;
        this.time = time;
        this.transaction = transaction;
    }

    @PreDestroy
    void stop() {
        workers.shutdown();
    }

    /** Pret një çast pas mesazhit të fundit, sepse njerëzit e ndajnë një porosi në disa mesazhe të shkurtra. */
    @Scheduled(fixedDelayString = "${app.whatsapp.poll:700ms}")
    void pickUp() {
        for (long id : db.sql("""
                update conversation set claimed_until = now() + interval '3 minutes' where claimed_until < now() and last_inbound_at < now() - interval '1200 milliseconds'
                  and exists (select 1 from wa_message m where m.conversation_id = conversation.id and m.state = 'RECEIVED') returning id""").query(Long.class).list()) {
            workers.execute(() -> handle(id));
        }
    }

    void handle(long id) {
        try {
            Conversation c = conversations.find(id).orElseThrow();
            List<Message> history = conversations.messages(id, 30);
            List<Message> fresh = history.stream().filter(m -> m.state().equals("RECEIVED")).toList();
            if (fresh.isEmpty()) return;
            Message last = fresh.getLast();
            Runnable step = c.mode() == Mode.HUMAN ? () -> { } : last.buttonId() != null ? button(c, last.buttonId()) : understand(c, history);
            transaction.executeWithoutResult(tx -> {
                db.sql("select 1 from conversation where id = ? for update").param(id).query(Integer.class).single();
                // Nëse klienti shkroi ndërkohë, ose bisedën e mori një person, përgjigjja e përgatitur nuk vlen më.
                boolean newer = db.sql("select exists (select 1 from wa_message where conversation_id = ? and state = 'RECEIVED' and id > ?)").params(id, last.id()).query(Boolean.class).single();
                Mode mode = Mode.valueOf(db.sql("select mode from conversation where id = ?").param(id).query(String.class).single());
                if (newer) return;
                db.sql("update wa_message set state = 'HANDLED' where conversation_id = ? and state = 'RECEIVED' and id <= ?").params(id, last.id()).update();
                if (mode == Mode.BOT) step.run();
            });
        } catch (RuntimeException e) {
            log.error("Conversation {} failed, handing over", id, e);
            transaction.executeWithoutResult(tx -> {
                db.sql("update wa_message set state = 'HANDLED' where conversation_id = ? and state = 'RECEIVED'").param(id).update();
                conversations.find(id).filter(c -> c.mode() == Mode.BOT).ifPresent(c -> handOver(c, "UNCLEAR"));
            });
        } finally {
            db.sql("update conversation set claimed_until = '-infinity' where id = ?").param(id).update();
        }
    }

    private Runnable button(Conversation c, String button) {
        if (button.equals(Conversations.MEDIA)) return () -> handOver(c, "MEDIA");
        if (button.equals("human")) return () -> handOver(c, "ASKED");
        if (button.equals("change")) return () -> say(c, "wa.askChange");
        boolean current = c.draft() != null && button.endsWith(":" + c.draftVersion());
        if (!current) return () -> say(c, "wa.expired");
        return button.startsWith("confirm:") ? () -> confirm(c) : () -> dropDraft(c);
    }

    /** Thërret AI-në jashtë transaksionit dhe kthen hapin që duhet kryer. */
    private Runnable understand(Conversation c, List<Message> history) {
        List<Branches.Branch> open = branches.all().stream().filter(b -> b.active() && b.onlineOrdering()).toList();
        Map<Long, Catalog.Menu> menus = new LinkedHashMap<>();
        open.forEach(b -> menus.put(b.id(), catalog.menu(b.id())));
        // Një porosi e dërguar e mbyll temën: mesazhet para saj nuk lexohen si pjesë e porosisë së re.
        Instant since = db.sql("select max(created_at) as at from orders where conversation_id = ?").param(c.id()).query((rs, i) -> Rows.instant(rs, "at")).optional().orElse(null);
        List<Interpreter.Turn> turns = history.stream().filter(m -> since == null || m.at().isAfter(since)).map(m -> new Interpreter.Turn(m.author().equals("CUSTOMER"), m.body())).toList();
        Branches.Branch usual = open.stream().filter(b -> Objects.equals(b.id(), c.branchId())).findFirst().orElse(null);
        String problem = null;
        for (int attempt = 0; ; attempt++) {
            var context = new Interpreter.Context(turns, c.name(), usual, c.draft() == null ? null : c.draft().summary(), open, menus, time.now(), problem);
            Interpreter.Answer answer = interpreter.interpret(context);
            if (answer == null) return () -> handOver(c, "NO_AI");
            String locale = language(answer.language());
            Conversation spoken = new Conversation(c.id(), c.phone(), c.name(), c.branchId(), locale, c.mode(), c.handoffReason(), c.assignedTo(), c.draft(), c.draftVersion(), c.unread(), c.lastInboundAt(), c.lastMessageAt(), c.lastMessage());
            switch (answer.intent()) {
                case CHAT -> { return () -> { remember(spoken); conversations.say(c.id(), answer.reply(), List.of(), null); }; }
                case HANDOFF -> { return () -> { remember(spoken); handOver(spoken, answer.reason() == null ? "UNCLEAR" : answer.reason().name()); }; }
                case CANCEL -> { return () -> { remember(spoken); dropDraft(spoken); }; }
                case CONFIRM -> { return () -> { remember(spoken); if (spoken.draft() == null) say(spoken, "wa.expired"); else confirm(spoken); }; }
                case PROPOSE -> {
                    try {
                        OrderInput input = toOrder(spoken, answer.order(), usual, open, menus);
                        orders.check(input);
                        orders.quote(input, null);
                        return () -> { remember(spoken); propose(spoken, input, null); };
                    } catch (ApiException e) {
                        if (attempt == 0) {
                            problem = e.getMessage() + (e.details.isEmpty() ? "" : " " + e.details);
                            continue;
                        }
                        String branch = usual == null ? "" : usual.name();
                        return () -> { remember(spoken); explain(spoken, e.getMessage(), branch); };
                    }
                }
            }
        }
    }

    private static String language(String code) {
        String two = code == null || code.length() < 2 ? "sq" : code.substring(0, 2).toLowerCase();
        return Texts.LOCALES.contains(two) ? two : "en";
    }

    private OrderInput toOrder(Conversation c, Interpreter.Wish wish, Branches.Branch usual, List<Branches.Branch> open, Map<Long, Catalog.Menu> menus) {
        if (wish == null || wish.items().isEmpty()) throw ApiException.bad("order_missing");
        if (wish.delivery() && (wish.street() == null || wish.street().isBlank())) throw ApiException.bad("street_missing");
        Branches.Branch named = open.stream().filter(b -> b.code().equalsIgnoreCase(wish.branch())).findFirst().orElse(usual);
        if (named == null) throw ApiException.bad("branch_missing");
        Catalog.Menu menu = menus.get(named.id());
        List<LineInput> lines = new ArrayList<>();
        for (Interpreter.Item item : wish.items()) {
            Catalog.Product product = menu.products().stream().filter(p -> p.code().equals(item.product())).findFirst().orElseThrow(() -> ApiException.bad("product_not_on_menu", Map.of("code", String.valueOf(item.product()))));
            List<Long> options = item.options().stream().map(code -> menu.optionGroups().stream().flatMap(g -> g.options().stream()).filter(o -> o.code().equals(code)).findFirst()
                .orElseThrow(() -> ApiException.bad("option_not_allowed", Map.of("code", String.valueOf(code)))).id()).toList();
            if (item.quantity() < 1 || item.quantity() > 20) throw ApiException.bad("invalid_quantity");
            lines.add(new LineInput(product.id(), item.quantity(), options, cut(item.note(), 200)));
        }
        Address address = wish.delivery() ? new Address(cut(wish.street(), 160), cut(wish.entrance(), 20), cut(wish.floor(), 20), cut(wish.apartment(), 20), cut(wish.landmark(), 200), null, null) : null;
        Instant at = wish.inMinutes() >= 25 ? time.now().plus(Duration.ofMinutes(wish.inMinutes())) : null;
        return new OrderInput(UUID.randomUUID(), named.id(), Channel.WHATSAPP, wish.delivery() ? Fulfilment.DELIVERY : Fulfilment.PICKUP, lines, c.name().isBlank() ? null : c.name(), c.phone(), address, null, Payment.CASH, null, at, null);
    }

    private static String cut(String text, int max) {
        return text == null || text.isBlank() ? null : text.length() > max ? text.substring(0, max) : text;
    }

    /** Tregon porosinë siç do të shkojë te filiali, me shumën e llogaritur nga serveri. */
    private void propose(Conversation c, OrderInput input, String intro) {
        OrderService.Quote quote = orders.quote(input, null);
        String l = c.locale();
        String branch = branches.get(input.branchId()).name();
        StringBuilder lines = new StringBuilder();
        for (PricedLine line : quote.lines()) {
            lines.append("*").append(line.quantity()).append(" × ").append(name(line.name(), l)).append("*");
            String options = line.options().stream().map(o -> name(o.name(), l)).reduce((a, b) -> a + ", " + b).orElse("");
            if (!options.isEmpty()) lines.append('\n').append(options);
            if (line.note() != null) lines.append('\n').append(line.note());
            lines.append('\n');
        }
        String when = input.scheduledFor() == null ? texts.get(l, "wa.summary.asap") : texts.get(l, "wa.summary.at", HOUR.format(input.scheduledFor()));
        boolean delivery = input.fulfilment() == Fulfilment.DELIVERY;
        lines.append(delivery ? texts.get(l, "wa.summary.delivery", input.address().street(), branch, when) : texts.get(l, "wa.summary.pickup", branch, when));
        if (delivery) lines.append('\n').append(texts.get(l, "wa.summary.fee", Texts.lek(quote.deliveryFee())));
        String summary = lines.toString();
        int version = db.sql("update conversation set draft = cast(? as jsonb), draft_version = draft_version + 1, branch_id = ? where id = ? returning draft_version")
            .params(json.write(new Draft(input, quote.total(), summary.replace('\n', ' '))), input.branchId(), c.id()).query(Integer.class).single();
        String body = (intro == null ? texts.get(l, "wa.summary.title") : intro) + "\n\n" + summary + "\n\n" + texts.get(l, delivery ? "wa.summary.payDelivery" : "wa.summary.payPickup", Texts.lek(quote.total())) + "\n\n" + texts.get(l, "wa.summary.confirm");
        // Një mesazh me butona mban deri në 1024 shkronja; porositë shumë të gjata ndahen në dy.
        List<Button> buttons = List.of(new Button("confirm:" + version, texts.get(l, "wa.button.confirm")), new Button("change", texts.get(l, "wa.button.change")), new Button("human", texts.get(l, "wa.button.human")));
        if (body.length() > 1000) {
            conversations.say(c.id(), body.length() > 4000 ? body.substring(0, 4000) : body, List.of(), null);
            conversations.say(c.id(), texts.get(l, "wa.summary.confirm"), buttons, null);
        } else conversations.say(c.id(), body, buttons, null);
    }

    private static String name(Map<String, String> names, String locale) {
        String value = names.get(locale);
        return value == null || value.isBlank() ? names.get("sq") : value;
    }

    private void confirm(Conversation c) {
        Draft draft = c.draft();
        try {
            if (orders.quote(draft.order(), null).total() != draft.total()) {
                propose(c, draft.order(), texts.get(c.locale(), "wa.changed"));
                return;
            }
            orders.check(draft.order());
        } catch (ApiException e) {
            clearDraft(c);
            explain(c, e.getMessage(), branches.get(draft.order().branchId()).name());
            return;
        }
        CustomerUser customer = db.sql("insert into customer (phone, name, locale) values (?, ?, ?) on conflict (phone) do update set phone = excluded.phone returning id, phone, name, locale")
            .params(c.phone(), c.name(), c.locale()).query(CustomerUser.class).single();
        Order order = orders.place(draft.order(), null, customer);
        db.sql("update orders set conversation_id = ? where id = ?").params(c.id(), order.id()).update();
        clearDraft(c);
        say(c, "wa.sent", branches.get(order.branchId()).name());
    }

    /** Pas një refuzimi provon filialin më të afërt që është hapur dhe i ka të gjitha produktet. */
    @EventListener
    void onStatus(OrderService.StatusChanged event) {
        Order order = event.order();
        if (order.channel() != Channel.WHATSAPP) return;
        Long id = db.sql("select conversation_id from orders where id = ?").param(order.id()).query((rs, i) -> Rows.id(rs, "conversation_id")).optional().orElse(null);
        Conversation c = id == null ? null : conversations.find(id).orElse(null);
        String key = switch (order.status()) {
            case PREPARING -> "wa.accepted";
            case READY -> order.fulfilment() == Fulfilment.DELIVERY ? null : "wa.ready";
            case OUT_FOR_DELIVERY -> "wa.out";
            case REJECTED -> "wa.rejected";
            case CANCELLED -> "wa.cancelled";
            default -> null;
        };
        if (c == null || key == null) return;
        String reason = order.rejectReason() == null ? "" : texts.get(c.locale(), "reject." + order.rejectReason()).toLowerCase();
        say(c, key, String.valueOf(order.number()), order.promisedAt() == null ? "" : HOUR.format(order.promisedAt()), branches.get(order.branchId()).name(), Texts.lek(order.total()), reason);
        if (order.status() == Status.REJECTED && c.mode() == Mode.BOT) offerOtherBranch(c, order);
    }

    private void offerOtherBranch(Conversation c, Order order) {
        Branches.Branch from = branches.get(order.branchId());
        List<Branches.Branch> near = branches.all().stream().filter(b -> b.id() != from.id() && b.active() && b.onlineOrdering() && b.lat() != null && from.lat() != null)
            .sorted(Comparator.comparingDouble(b -> Branches.distanceKm(b, from.lat(), from.lng()))).toList();
        List<LineInput> lines = order.lines().stream().map(l -> new LineInput(l.productId(), l.quantity(), l.options().stream().map(ChosenOption::id).toList(), l.note())).toList();
        for (Branches.Branch b : near) {
            OrderInput input = new OrderInput(UUID.randomUUID(), b.id(), Channel.WHATSAPP, order.fulfilment(), lines, order.customerName(), order.customerPhone(), order.address(), order.note(), Payment.CASH, null, order.scheduledFor(), null);
            try {
                orders.check(input);
                int total = orders.quote(input, null).total();
                int version = db.sql("update conversation set draft = cast(? as jsonb), draft_version = draft_version + 1 where id = ? returning draft_version")
                    .params(json.write(new Draft(input, total, "same order at " + b.name())), c.id()).query(Integer.class).single();
                conversations.say(c.id(), texts.get(c.locale(), "wa.tryOther", b.name(), Texts.lek(total)),
                    List.of(new Button("confirm:" + version, texts.get(c.locale(), "wa.button.try")), new Button("cancel:" + version, texts.get(c.locale(), "wa.button.cancel"))), null);
                return;
            } catch (ApiException ignored) {
                // Ky filial është mbyllur ose nuk i ka produktet; provohet tjetri.
            }
        }
    }

    private void explain(Conversation c, String code, String branch) {
        switch (code) {
            case "branch_closed", "time_not_available", "address_too_far", "couriers_busy" -> say(c, "wa.error." + code, branch);
            default -> {
                say(c, "wa.error.other");
                setHuman(c, "UNCLEAR");
            }
        }
    }

    private void handOver(Conversation c, String reason) {
        say(c, reason.equals("ALLERGY") || reason.equals("MEDIA") ? "wa.handoff." + reason : "wa.handoff");
        setHuman(c, reason);
    }

    private void setHuman(Conversation c, String reason) {
        db.sql("update conversation set mode = 'HUMAN', handoff_reason = ?, assigned_to = null where id = ?").params(reason, c.id()).update();
    }

    private void dropDraft(Conversation c) {
        clearDraft(c);
        say(c, "wa.draftCancelled");
    }

    private void clearDraft(Conversation c) {
        db.sql("update conversation set draft = null where id = ?").param(c.id()).update();
    }

    private void remember(Conversation c) {
        db.sql("update conversation set locale = ? where id = ?").params(c.locale(), c.id()).update();
    }

    private void say(Conversation c, String key, Object... args) {
        conversations.say(c.id(), texts.get(c.locale(), key, args), List.of(), null);
    }
}
