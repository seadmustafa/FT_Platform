package al.frenchtacos.platform.common;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Map;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Kalimi midis kolonave jsonb dhe objekteve Java. */
@Component
public class Json {
    private static final TypeReference<Map<String, String>> TEXT = new TypeReference<>() {};
    private final JsonMapper mapper;

    public Json(JsonMapper mapper) {
        this.mapper = mapper;
    }

    public String write(Object value) {
        return value == null ? null : mapper.writeValueAsString(value);
    }

    public <T> T read(String json, TypeReference<T> type) {
        return json == null ? null : mapper.readValue(json, type);
    }

    public <T> T read(String json, Class<T> type) {
        return json == null ? null : mapper.readValue(json, type);
    }

    /** Tekst në disa gjuhë, p.sh. {"sq": "...", "en": "..."}. */
    public Map<String, String> text(ResultSet rs, String column) throws SQLException {
        return read(rs.getString(column), TEXT);
    }

    public Object any(ResultSet rs, String column) throws SQLException {
        return read(rs.getString(column), Object.class);
    }
}
