package al.frenchtacos.platform.common;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import org.springframework.stereotype.Component;

/** Dita e punës fillon në 05:00, sepse disa filiale mbyllen pas mesnate. */
@Component
public class BusinessTime {
    public static final ZoneId TIRANA = ZoneId.of("Europe/Tirane");
    private static final LocalTime ROLLOVER = LocalTime.of(5, 0);
    private final Clock clock;

    public BusinessTime(Clock clock) {
        this.clock = clock;
    }

    public Instant now() {
        return clock.instant();
    }

    public LocalDate today() {
        return dayOf(now());
    }

    public static LocalDate dayOf(Instant at) {
        ZonedDateTime local = at.atZone(TIRANA);
        return local.toLocalTime().isBefore(ROLLOVER) ? local.toLocalDate().minusDays(1) : local.toLocalDate();
    }

    public static Instant startOf(LocalDate day) {
        return day.atTime(ROLLOVER).atZone(TIRANA).toInstant();
    }

    public Instant nextDayStart() {
        return startOf(today().plusDays(1));
    }

    /** JDBC i Postgres-it pret OffsetDateTime për timestamptz. */
    public static OffsetDateTime db(Instant at) {
        return at == null ? null : at.atOffset(ZoneOffset.UTC);
    }
}
