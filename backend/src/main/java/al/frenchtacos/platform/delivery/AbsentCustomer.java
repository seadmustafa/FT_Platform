package al.frenchtacos.platform.delivery;

import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.notify.Notifications;
import al.frenchtacos.platform.notify.SmsSender;
import al.frenchtacos.platform.order.OrderModel.Order;
import al.frenchtacos.platform.whatsapp.Conversations;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Njofton klientin që nuk e hap derën, me rrugën që e sheh më shpejt: WhatsApp, aplikacioni ose SMS. */
@Component
class AbsentCustomer {
    private final JdbcClient db;
    private final Texts texts;
    private final Conversations conversations;
    private final Notifications notifications;
    private final SmsSender sms;

    AbsentCustomer(JdbcClient db, Texts texts, Conversations conversations, Notifications notifications, SmsSender sms) {
        this.db = db;
        this.texts = texts;
        this.conversations = conversations;
        this.notifications = notifications;
        this.sms = sms;
    }

    /** Kthen rrugën që u përdor, ose null kur nuk pati asnjë. */
    String tell(Order order) {
        String number = String.valueOf(order.number());
        record Chat(long id, String locale) {}
        // WhatsApp lejon mesazh të lirë vetëm brenda 24 orëve nga mesazhi i fundit i klientit.
        List<Chat> chats = db.sql("select id, locale from conversation where phone = ? and last_inbound_at > now() - interval '24 hours'").param(order.customerPhone()).query(Chat.class).list();
        if (!chats.isEmpty()) {
            conversations.say(chats.getFirst().id, texts.get(chats.getFirst().locale, "wa.atDoor", number), List.of(), null);
            return "WHATSAPP";
        }
        boolean app = order.customerId() != null && db.sql("select exists (select 1 from push_token where customer_id = ?)").param(order.customerId()).query(Boolean.class).single();
        if (order.customerId() != null) notifications.add(order.customerId(), Notifications.Kind.ORDER, order.id(), l -> texts.get(l, "order.atDoor.title", number), l -> texts.get(l, "order.atDoor.body"));
        if (app) return "APP";
        try {
            sms.send(order.customerPhone(), "French Tacos: " + texts.get("sq", "wa.atDoor", number));
            return "SMS";
        } catch (ApiException e) {
            return null;
        }
    }
}
