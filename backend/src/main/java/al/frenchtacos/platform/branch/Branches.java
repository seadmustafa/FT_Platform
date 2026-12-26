package al.frenchtacos.platform.branch;

import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class Branches {
    private final JdbcClient db;

    public Branches(JdbcClient db) {
        this.db = db;
    }

    public record Hours(int weekday, LocalTime opens, LocalTime closes) {}
    public record Branch(long id, long legalEntityId, String code, String name, String address, String phone, Double lat, Double lng,
                         boolean onlineOrdering, boolean active, List<Hours> hours) {}
    public record Opening(boolean open, Instant until, Instant nextOpening) {}

    public List<Branch> all() {
        record Row(long branchId, Hours hours) {}
        List<Row> hours = db.sql("select * from branch_hours order by branch_id, weekday, opens")
            .query((rs, i) -> new Row(rs.getLong("branch_id"), new Hours(rs.getInt("weekday"), rs.getObject("opens", LocalTime.class), rs.getObject("closes", LocalTime.class)))).list();
        return db.sql("select * from branch order by id").query((rs, i) -> {
            long id = rs.getLong("id");
            return new Branch(id, rs.getLong("legal_entity_id"), rs.getString("code"), rs.getString("name"), rs.getString("address"), rs.getString("phone"),
                (Double) rs.getObject("lat"), (Double) rs.getObject("lng"), rs.getBoolean("online_ordering"), rs.getBoolean("active"),
                hours.stream().filter(h -> h.branchId == id).map(Row::hours).toList());
        }).list();
    }

    public Branch get(long id) {
        return all().stream().filter(b -> b.id == id).findFirst().orElseThrow(ApiException::notFound);
    }

    /** A është hapur filiali tani, dhe kur hapet nëse jo. Llogarit edhe pushimin e së premtes. */
    public static Opening opening(Branch branch, Instant now) {
        record Span(Instant from, Instant to) {}
        LocalDate today = now.atZone(BusinessTime.TIRANA).toLocalDate();
        List<Span> spans = new ArrayList<>();
        for (int d = -1; d <= 7; d++) {
            LocalDate day = today.plusDays(d);
            for (Hours h : branch.hours) {
                if (h.weekday != day.getDayOfWeek().getValue()) continue;
                ZonedDateTime from = day.atTime(h.opens).atZone(BusinessTime.TIRANA);
                ZonedDateTime to = (h.closes.isAfter(h.opens) ? day : day.plusDays(1)).atTime(h.closes).atZone(BusinessTime.TIRANA);
                spans.add(new Span(from.toInstant(), to.toInstant()));
            }
        }
        Optional<Span> current = spans.stream().filter(s -> !now.isBefore(s.from) && now.isBefore(s.to)).findFirst();
        Instant next = spans.stream().map(Span::from).filter(f -> f.isAfter(now)).min(Instant::compareTo).orElse(null);
        return new Opening(current.isPresent(), current.map(Span::to).orElse(null), next);
    }

    /** Distanca në vijë ajrore. */
    public static double distanceKm(Branch branch, double lat, double lng) {
        double dLat = Math.toRadians(lat - branch.lat);
        double dLng = Math.toRadians(lng - branch.lng);
        double h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(Math.toRadians(lat)) * Math.cos(Math.toRadians(branch.lat)) * Math.pow(Math.sin(dLng / 2), 2);
        return 2 * 6371 * Math.asin(Math.sqrt(h));
    }
}
