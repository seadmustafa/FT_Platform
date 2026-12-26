package al.frenchtacos.platform.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** Gabim i pritshëm. Serveri kthen vetëm kodin; përkthimin e bën aplikacioni në gjuhën e përdoruesit. */
public class ApiException extends RuntimeException {
    public final HttpStatus status;
    public final String code;
    public final Map<String, Object> details;

    public ApiException(HttpStatus status, String code, Map<String, Object> details) {
        super(code);
        this.status = status;
        this.code = code;
        this.details = details;
    }

    public static ApiException bad(String code) {
        return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, Map.of());
    }

    public static ApiException bad(String code, Map<String, Object> details) {
        return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, details);
    }

    public static ApiException conflict(String code) {
        return new ApiException(HttpStatus.CONFLICT, code, Map.of());
    }

    public static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "not_found", Map.of());
    }

    public static ApiException forbidden(String code) {
        return new ApiException(HttpStatus.FORBIDDEN, code, Map.of());
    }

    public static ApiException unauthorized(String code) {
        return new ApiException(HttpStatus.UNAUTHORIZED, code, Map.of());
    }
}
