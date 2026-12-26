package al.frenchtacos.platform.whatsapp;

import al.frenchtacos.platform.common.ApiException;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/public/whatsapp/webhook")
class WebhookController {
    private final WhatsAppClient whatsapp;
    private final Conversations conversations;
    private final JsonMapper mapper;

    WebhookController(WhatsAppClient whatsapp, Conversations conversations, JsonMapper mapper) {
        this.whatsapp = whatsapp;
        this.conversations = conversations;
        this.mapper = mapper;
    }

    @GetMapping
    String verify(@RequestParam("hub.mode") String mode, @RequestParam("hub.verify_token") String token, @RequestParam("hub.challenge") String challenge) {
        if (!whatsapp.verifies(mode, token) || !challenge.matches("\\w{1,200}")) throw ApiException.forbidden("forbidden");
        return challenge;
    }

    /** Vetëm ruan dhe përgjigjet menjëherë; Meta ridërgon kur përgjigjja vonohet. */
    @PostMapping
    void receive(@RequestBody byte[] body, @RequestHeader(value = "X-Hub-Signature-256", required = false) String signature) {
        if (!whatsapp.signed(body, signature)) throw ApiException.forbidden("forbidden");
        for (JsonNode entry : mapper.readTree(body).path("entry")) {
            for (JsonNode change : entry.path("changes")) {
                JsonNode value = change.path("value");
                String name = value.path("contacts").path(0).path("profile").path("name").asString("");
                for (JsonNode m : value.path("messages")) message(m, name);
                for (JsonNode s : value.path("statuses")) {
                    if (s.path("status").asString("").equals("failed")) conversations.failed(s.path("id").asString(""), s.path("errors").path(0).path("title").asString("failed"));
                }
            }
        }
    }

    private void message(JsonNode m, String name) {
        String phone = "+" + m.path("from").asString("");
        String id = m.path("id").asString("");
        if (!phone.matches("\\+\\d{8,15}") || id.isEmpty()) return;
        String type = m.path("type").asString("");
        JsonNode button = m.path("interactive").path("button_reply");
        switch (type) {
            case "text" -> conversations.receive(phone, name, id, m.path("text").path("body").asString(""), null);
            case "interactive" -> conversations.receive(phone, name, id, button.path("title").asString(""), button.path("id").asString(null));
            case "reaction", "system", "unsupported" -> { }
            case "location" -> conversations.receive(phone, name, id, "Vendndodhja: " + m.path("location").path("latitude").asString("") + ", " + m.path("location").path("longitude").asString(""), null);
            default -> conversations.receive(phone, name, id, "[" + type + "]", Conversations.MEDIA);
        }
    }
}
