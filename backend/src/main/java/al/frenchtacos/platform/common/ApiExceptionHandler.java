package al.frenchtacos.platform.common;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
class ApiExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler
    ResponseEntity<ProblemDetail> handle(ApiException e) {
        ProblemDetail body = problem(e.status, e.code);
        if (!e.details.isEmpty()) body.setProperty("details", e.details);
        return ResponseEntity.status(e.status).body(body);
    }

    @ExceptionHandler
    ResponseEntity<ProblemDetail> handle(MethodArgumentNotValidException e) {
        List<String> fields = e.getBindingResult().getFieldErrors().stream().map(f -> f.getField()).distinct().toList();
        ProblemDetail body = problem(HttpStatus.UNPROCESSABLE_CONTENT, "invalid_fields");
        body.setProperty("fields", fields);
        return ResponseEntity.unprocessableContent().body(body);
    }

    @ExceptionHandler
    ResponseEntity<ProblemDetail> handle(DataIntegrityViolationException e) {
        String message = String.valueOf(e.getMostSpecificCause().getMessage());
        log.warn("Integrity violation: {}", message);
        String code = message.contains("append_only") ? "append_only" : message.contains("duplicate key") ? "already_exists" : "invalid_data";
        return ResponseEntity.status(HttpStatus.CONFLICT).body(problem(HttpStatus.CONFLICT, code));
    }

    private static ProblemDetail problem(HttpStatus status, String code) {
        ProblemDetail body = ProblemDetail.forStatus(status);
        body.setProperty("code", code);
        return body;
    }
}
