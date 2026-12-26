package al.frenchtacos.platform.report;

import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Texts;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Dy a tri fjali "për t'u diskutuar" për një javë të mbyllur. Shifrat i jep sistemi; teksti pranohet vetëm kur çdo numër i tij
 * gjendet te shifrat e dhëna. Pa çelës ose me tekst të papranueshëm nuk kthehet asgjë dhe paneli tregon vetë fjalitë e veta.
 */
@Service
class WeeklyComment {
    private static final Logger log = LoggerFactory.getLogger(WeeklyComment.class);
    private static final Pattern NUMBER = Pattern.compile("\\d+(?:[.,\\u00a0 ]\\d{3})*(?:[.,]\\d+)?");
    private static final Map<String, String> LANGUAGE = Map.of("sq", "Albanian", "en", "English", "it", "Italian");
    private final JdbcClient db;
    private final Reports reports;
    private final CommentWriter writer;
    private final BusinessTime time;

    WeeklyComment(JdbcClient db, Reports reports, CommentWriter writer, BusinessTime time) {
        this.db = db;
        this.reports = reports;
        this.writer = writer;
        this.time = time;
    }

    /** Një thirrje për javë, për filialet që sheh personi dhe për gjuhë; pastaj teksti ruhet. */
    Optional<String> comment(LocalDate day, Long[] branches, String requested) {
        LocalDate week = Reports.Period.WEEK.start(day);
        if (!week.plusWeeks(1).isBefore(time.today().plusDays(1))) return Optional.empty();
        String locale = Texts.supported(requested);
        String scope = branches == null ? "ALL" : java.util.Arrays.stream(branches).sorted().map(String::valueOf).collect(Collectors.joining(","));
        Optional<String> saved = db.sql("select body from weekly_comment where week = ? and scope = ? and locale = ?").params(week, scope, locale).query(String.class).optional();
        if (saved.isPresent()) return saved;
        String facts = facts(reports.report(Reports.Period.WEEK, week, branches));
        try {
            String text = writer.write(facts, LANGUAGE.get(locale));
            if (text == null) return Optional.empty();
            if (!numbersKnown(text, facts)) {
                log.warn("Weekly comment for {} used a number that is not in the facts", week);
                return Optional.empty();
            }
            db.sql("insert into weekly_comment (week, scope, locale, body) values (?, ?, ?, ?) on conflict do nothing").params(week, scope, locale, text).update();
            return Optional.of(text);
        } catch (RuntimeException e) {
            log.warn("Weekly comment failed: {}", e.getMessage());
            return Optional.empty();
        }
    }

    static String facts(Reports.Report r) {
        StringBuilder s = new StringBuilder("Revenue ").append(Texts.lek(r.revenue())).append(" L from ").append(r.orders()).append(" orders; the week before ").append(Texts.lek(r.previousRevenue())).append(" L (").append(change(r.revenue(), r.previousRevenue())).append(").\n");
        s.append("Cancelled: ").append(r.cancellations()).append(" orders worth ").append(Texts.lek(r.cancelled())).append(" L.\n\nDay | revenue | against the week before\n");
        for (Reports.Day d : r.days()) s.append(d.day().getDayOfWeek()).append(" | ").append(Texts.lek(d.revenue())).append(" L | ").append(change(d.revenue(), d.previous())).append('\n');
        if (r.branches().size() > 1) {
            s.append("\nBranch | revenue | against the week before\n");
            for (Reports.BranchRow b : r.branches()) s.append(b.name()).append(" | ").append(Texts.lek(b.revenue())).append(" L | ").append(change(b.revenue(), b.previous())).append('\n');
        }
        s.append("\nProduct | pieces | against the week before | margin without VAT\n");
        List<Reports.ProductRow> products = r.products().stream().sorted(Comparator.comparingInt(Reports.ProductRow::revenue).reversed()).limit(12).toList();
        for (Reports.ProductRow p : products) {
            s.append(p.name().get("sq")).append(" | ").append(p.pieces()).append(" | ").append(change(p.pieces(), p.previousPieces())).append(" | ")
                .append(p.cost() == null || p.net() == 0 ? "unknown" : Math.round((1 - p.cost() / p.net()) * 100) + "%").append('\n');
        }
        return s.toString();
    }

    private static String change(int now, int before) {
        if (before == 0) return "no comparison";
        long percent = Math.round((double) (now - before) / before * 100);
        return percent == 0 ? "same" : percent > 0 ? "up " + percent + "%" : "down " + -percent + "%";
    }

    static boolean numbersKnown(String text, String facts) {
        return numbers(facts).containsAll(numbers(text));
    }

    private static Set<String> numbers(String text) {
        Set<String> found = new HashSet<>();
        Matcher m = NUMBER.matcher(text);
        while (m.find()) found.add(m.group().replaceAll("\\D", ""));
        return found;
    }
}
