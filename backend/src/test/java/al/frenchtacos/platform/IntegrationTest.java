package al.frenchtacos.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;

import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.notify.SmsSender;
import al.frenchtacos.platform.staff.StaffService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Testet kalojnë nga API-ja e vërtetë te një Postgres i vërtetë. Çdo test krijon njerëzit e vet, sepse historiku nuk fshihet. */
@SpringBootTest(properties = {"app.push.enabled=false", "app.offers.check-every=1h", "app.whatsapp.poll=1h", "app.fiscal.poll=1h", "app.delivery.poll=1h", "app.alerts.check-every=1h", "app.alerts.push-every=1h", "app.whatsapp.app-secret=sekret-prove", "app.whatsapp.verify-token=verifikim-prove"})
@AutoConfigureMockMvc
public abstract class IntegrationTest {
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

    static {
        POSTGRES.start();
    }

    protected static final String PASSWORD = "fjalekalim-prove";
    @Autowired protected MockMvcTester mvc;
    @Autowired protected JsonMapper mapper;
    @Autowired protected JdbcClient db;
    @Autowired protected StaffService staff;
    @MockitoBean protected SmsSender sms;
    protected Actor hq;
    protected record Customer(long id, String phone, String token) {}

    protected record Actor(long id, String username, String token, String pin) {}
    protected record Reply(int status, JsonNode body) {
        public Reply {}

        public String code() {
            return body.path("code").asString("");
        }
    }

    private String address;

    @BeforeEach
    void signInHq() {
        address = "10." + UUID.randomUUID().toString().substring(0, 6).chars().map(c -> c % 100).mapToObj(String::valueOf).limit(3).collect(java.util.stream.Collectors.joining("."));
        hq = actor(Role.HQ);
    }

    protected Actor actor(Role role, Long... branches) {
        String username = role.name().toLowerCase() + "-" + UUID.randomUUID().toString().substring(0, 8);
        long id = staff.create(null, new StaffService.Save(username, username, role, List.of(branches), PASSWORD, "4321", true)).id();
        Reply login = call(HttpMethod.POST, "/api/auth/login", null, Map.of("username", username, "password", PASSWORD));
        return new Actor(id, username, login.body.path("token").asString(), "4321");
    }

    /** Klient i ri me numër të rastit, i hyrë me kodin që iu dërgua me SMS. */
    protected Customer customer() {
        String phone = "+35569" + (1_000_000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(8_999_999));
        assertThat(post("/api/public/login/code", null, Map.of("phone", phone, "locale", "sq")).status()).isEqualTo(204);
        String token = post("/api/public/login", null, Map.of("phone", phone, "code", lastCode(phone), "locale", "sq")).body.path("token").asString();
        return new Customer(db.sql("select id from customer where phone = ?").param(phone).query(Long.class).single(), phone, token);
    }

    protected String lastCode(String phone) {
        ArgumentCaptor<String> text = ArgumentCaptor.forClass(String.class);
        verify(sms, atLeastOnce()).send(eq(phone), text.capture());
        return text.getValue().substring(0, 6);
    }

    /** Filiali rri hapur gjithë ditën, që testi të mos varet nga ora kur niset. */
    protected void alwaysOpen(long branch) {
        db.sql("update branch_hours set opens = '00:00', closes = '00:00' where branch_id = ?").param(branch).update();
    }

    /** Filial i ri, për testet që numërojnë ose mbledhin. */
    protected long newBranch() {
        String code = "T" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        long id = db.sql("insert into branch (legal_entity_id, code, name) values (1, ?, ?) returning id").params(code, code).query(Long.class).single();
        db.sql("insert into branch_hours (branch_id, weekday, opens, closes) select ?, weekday, '00:00', '00:00' from branch_hours where branch_id = 1").param(id).update();
        db.sql("update branch set online_ordering = true where id = ?").param(id).update();
        return id;
    }

    protected Reply order(String token, long branch, String channel, long product, int quantity, Long... options) {
        return post("/api/orders", token, Map.of("branchId", branch, "channel", channel, "fulfilment", "PICKUP", "lines", List.of(Map.of("productId", product, "quantity", quantity, "optionIds", List.of(options)))));
    }

    protected Reply get(String path, String token) {
        return call(HttpMethod.GET, path, token, null);
    }

    protected Reply post(String path, String token, Object body) {
        return call(HttpMethod.POST, path, token, body);
    }

    protected Reply put(String path, String token, Object body) {
        return call(HttpMethod.PUT, path, token, body);
    }

    protected Reply call(HttpMethod method, String path, String token, Object body) {
        var request = mvc.method(method).uri(path).remoteAddress(address);
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        MvcTestResult result = request.exchange();
        try {
            String text = result.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
            return new Reply(result.getResponse().getStatus(), text.isBlank() || !text.startsWith("{") && !text.startsWith("[") ? mapper.createObjectNode() : mapper.readTree(text));
        } catch (java.io.UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    protected long product(String code) {
        return db.sql("select id from product where code = ?").param(code).query(Long.class).single();
    }

    protected long option(String code) {
        return db.sql("select id from option_item where code = ?").param(code).query(Long.class).single();
    }
}
