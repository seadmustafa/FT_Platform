package al.frenchtacos.platform.whatsapp;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;

/** API-ja zyrtare e Meta-s (WhatsApp Cloud API). */
@Component
class WhatsAppClient {
    private final String phoneNumberId;
    private final String token;
    private final String appSecret;
    private final String verifyToken;
    private final RestClient http;

    record Button(String id, String title) {}

    WhatsAppClient(@Value("${app.whatsapp.phone-number-id}") String phoneNumberId, @Value("${app.whatsapp.token}") String token, @Value("${app.whatsapp.app-secret}") String appSecret,
                   @Value("${app.whatsapp.verify-token}") String verifyToken, @Value("${app.whatsapp.graph-url}") String graphUrl) {
        this.phoneNumberId = phoneNumberId;
        this.token = token;
        this.appSecret = appSecret;
        this.verifyToken = verifyToken;
        var timeouts = new SimpleClientHttpRequestFactory();
        timeouts.setConnectTimeout(Duration.ofSeconds(5));
        timeouts.setReadTimeout(Duration.ofSeconds(15));
        this.http = RestClient.builder().baseUrl(graphUrl).requestFactory(timeouts).build();
    }

    boolean configured() {
        return !token.isBlank() && !phoneNumberId.isBlank();
    }

    /** Dërgon tekst, me deri në tre butona, dhe kthen ID-në e mesazhit te WhatsApp. */
    String send(String phone, String body, List<Button> buttons) {
        Map<String, Object> message = new LinkedHashMap<>(Map.of("messaging_product", "whatsapp", "recipient_type", "individual", "to", phone.substring(1)));
        if (buttons.isEmpty()) {
            message.put("type", "text");
            message.put("text", Map.of("body", body));
        } else {
            message.put("type", "interactive");
            message.put("interactive", Map.of("type", "button", "body", Map.of("text", body),
                "action", Map.of("buttons", buttons.stream().map(b -> Map.of("type", "reply", "reply", Map.of("id", b.id, "title", b.title))).toList())));
        }
        JsonNode reply = http.post().uri("/{id}/messages", phoneNumberId).headers(h -> h.setBearerAuth(token)).body(message).retrieve().body(JsonNode.class);
        return reply.path("messages").path(0).path("id").asString("");
    }

    boolean verifies(String mode, String offered) {
        return !verifyToken.isBlank() && "subscribe".equals(mode) && MessageDigest.isEqual(verifyToken.getBytes(StandardCharsets.UTF_8), offered.getBytes(StandardCharsets.UTF_8));
    }

    /** Pa çelësin e aplikacionit nuk pranohet asnjë mesazh: kushdo do të mund të shtirej si Meta. */
    boolean signed(byte[] body, String header) {
        if (appSecret.isBlank() || header == null || !header.startsWith("sha256=")) return false;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(appSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return MessageDigest.isEqual(("sha256=" + HexFormat.of().formatHex(mac.doFinal(body))).getBytes(StandardCharsets.UTF_8), header.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
