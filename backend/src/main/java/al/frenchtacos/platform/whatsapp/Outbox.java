package al.frenchtacos.platform.whatsapp;

import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.whatsapp.WhatsAppClient.Button;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;
import tools.jackson.core.type.TypeReference;

/** Dërgon mesazhet në radhë. Në demo pa llogari të Meta-s, mesazhi quhet i dërguar dhe shihet te simuluesi. */
@Component
class Outbox {
    private static final Logger log = LoggerFactory.getLogger(Outbox.class);
    private final JdbcClient db;
    private final Json json;
    private final WhatsAppClient whatsapp;
    private final Settings settings;
    private final boolean demo;

    Outbox(JdbcClient db, Json json, WhatsAppClient whatsapp, Settings settings, Environment environment) {
        this.db = db;
        this.json = json;
        this.whatsapp = whatsapp;
        this.settings = settings;
        this.demo = environment.acceptsProfiles(Profiles.of("demo"));
    }

    private record Queued(long id, String phone, String body, String buttons, boolean windowOpen) {}

    @Scheduled(fixedDelayString = "${app.whatsapp.poll:700ms}")
    @Transactional
    public void send() {
        List<Queued> batch = db.sql("""
                select m.id, c.phone, m.body, m.buttons::text, c.last_inbound_at > now() - interval '24 hours' as window_open
                from wa_message m join conversation c on c.id = m.conversation_id where m.state = 'QUEUED' order by m.id limit 20 for update of m skip locked""").query(Queued.class).list();
        for (Queued m : batch) {
            // Pas 24 orësh pa shkruar klienti, WhatsApp lejon vetëm mesazhe model të miratuara.
            if (!m.windowOpen) {
                state(m.id, "FAILED", null, "window_closed");
            } else if (!whatsapp.configured()) {
                state(m.id, demo ? "SENT" : "FAILED", null, demo ? null : "not_configured");
            } else {
                try {
                    state(m.id, "SENT", whatsapp.send(m.phone, m.body, json.read(m.buttons, new TypeReference<List<Button>>() {})), null);
                } catch (ResourceAccessException e) {
                    log.warn("WhatsApp unreachable, will retry: {}", e.getMessage());
                    return;
                } catch (RestClientException e) {
                    log.error("WhatsApp refused message {}: {}", m.id, e.getMessage());
                    state(m.id, "FAILED", null, "refused");
                }
            }
        }
    }

    private void state(long id, String state, String waId, String error) {
        db.sql("update wa_message set state = ?, wa_id = ?, error = ? where id = ?").params(state, waId, error, id).update();
    }

    /** Bisedat e vjetra nuk mbahen pa afat. */
    @Scheduled(cron = "0 20 4 * * *", zone = "Europe/Tirane")
    public void forgetOld() {
        db.sql("delete from conversation where last_message_at < now() - make_interval(days => ?)").param(settings.integer("whatsapp.keepDays")).update();
    }
}
