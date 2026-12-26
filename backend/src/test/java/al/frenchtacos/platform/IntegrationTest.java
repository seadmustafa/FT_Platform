package al.frenchtacos.platform;

import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.staff.StaffService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Testet kalojnë nga API-ja e vërtetë te një Postgres i vërtetë. Çdo test krijon njerëzit e vet, sepse historiku nuk fshihet. */
@SpringBootTest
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
    protected Actor hq;

    protected record Actor(long id, String username, String token, String pin) {}
    protected record Reply(int status, JsonNode body) {
        public String code() {
            return body.path("code").asString("");
        }
    }

    @BeforeEach
    void signInHq() {
        hq = actor(Role.HQ);
    }

    protected Actor actor(Role role, Long... branches) {
        String username = role.name().toLowerCase() + "-" + UUID.randomUUID().toString().substring(0, 8);
        long id = staff.create(null, new StaffService.Save(username, username, role, List.of(branches), PASSWORD, "4321", true)).id();
        Reply login = call(HttpMethod.POST, "/api/auth/login", null, java.util.Map.of("username", username, "password", PASSWORD));
        return new Actor(id, username, login.body.path("token").asString(), "4321");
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
        var request = mvc.method(method).uri(path);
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
