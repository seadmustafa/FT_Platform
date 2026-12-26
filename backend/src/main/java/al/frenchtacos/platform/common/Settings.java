package al.frenchtacos.platform.common;

import java.util.Map;
import java.util.TreeMap;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Rregullat që i cakton qendra, p.sh. kufiri i anulimit dhe tarifa e dërgesës. */
@Component
public class Settings {
    private final JdbcClient db;
    private final Json json;

    public Settings(JdbcClient db, Json json) {
        this.db = db;
        this.json = json;
    }

    public Map<String, Object> all() {
        Map<String, Object> values = new TreeMap<>();
        db.sql("select key, value from setting").query(rs -> {
            values.put(rs.getString("key"), json.any(rs, "value"));
        });
        return values;
    }

    public <T> T get(String key, Class<T> type) {
        return json.read(db.sql("select value from setting where key = ?").param(key).query(String.class).single(), type);
    }

    public int integer(String key) {
        return get(key, Integer.class);
    }

    public boolean flag(String key) {
        return get(key, Boolean.class);
    }

    /** Ndryshon vetëm çelësa që ekzistojnë dhe ruan llojin e vlerës. */
    public Object update(String key, Object value) {
        Object before = db.sql("select value from setting where key = ? for update").param(key).query(String.class).optional()
            .map(v -> json.read(v, Object.class)).orElseThrow(ApiException::notFound);
        boolean sameType = before instanceof Number && value instanceof Number n && n.doubleValue() >= 0 || before.getClass() == value.getClass();
        if (!sameType) throw ApiException.bad("invalid_setting");
        db.sql("update setting set value = cast(? as jsonb) where key = ?").param(json.write(value)).param(key).update();
        return before;
    }
}
