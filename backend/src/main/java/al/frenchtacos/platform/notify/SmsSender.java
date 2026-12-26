package al.frenchtacos.platform.notify;

import al.frenchtacos.platform.common.ApiException;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
public class SmsSender {
    private static final Logger log = LoggerFactory.getLogger(SmsSender.class);
    private final String account;
    private final String token;
    private final String from;
    private final boolean demo;
    private final RestClient http = RestClient.create("https://api.twilio.com");

    SmsSender(@Value("${app.sms.twilio-account}") String account, @Value("${app.sms.twilio-token}") String token, @Value("${app.sms.twilio-from}") String from, Environment environment) {
        this.account = account;
        this.token = token;
        this.from = from;
        this.demo = environment.acceptsProfiles(Profiles.of("demo"));
    }

    /** Në demo nuk dërgohet asgjë, dhe kodi i hyrjes është i njohur. */
    public boolean isDemo() {
        return demo;
    }

    public void send(String phone, String text) {
        if (demo) {
            log.info("Demo SMS to {}: {}", phone, text);
            return;
        }
        if (account.isBlank()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "sms_unavailable", Map.of());
        var form = new LinkedMultiValueMap<String, String>();
        form.add("To", phone);
        form.add("From", from);
        form.add("Body", text);
        try {
            http.post().uri("/2010-04-01/Accounts/{sid}/Messages.json", account).headers(h -> h.setBasicAuth(account, token))
                .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form).retrieve().toBodilessEntity();
        } catch (RestClientException e) {
            log.error("SMS provider failed: {}", e.getMessage());
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "sms_unavailable", Map.of());
        }
    }
}
