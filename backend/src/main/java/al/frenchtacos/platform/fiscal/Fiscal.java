package al.frenchtacos.platform.fiscal;

import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.order.OrderModel.Order;
import al.frenchtacos.platform.order.OrderModel.PricedLine;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;

/** Lëshon dokumentet, i mban në radhë dhe i dërgon. Një dokument i lëshuar nuk ndryshon; gabimi rregullohet me dokument korrigjues. */
@Service
public class Fiscal {
    private static final Logger log = LoggerFactory.getLogger(Fiscal.class);
    /** Ligji lejon deri në 48 orë për dokumentet e lëshuara pa internet. */
    public static final Duration DEADLINE = Duration.ofHours(48);
    private static final String SELECT = "select f.*, o.number, b.name as branch from fiscal_document f join orders o on o.id = f.order_id join branch b on b.id = f.branch_id ";
    private final JdbcClient db;
    private final Json json;
    private final FiscalProvider provider;
    private final BusinessTime time;

    Fiscal(JdbcClient db, Json json, FiscalProvider provider, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.provider = provider;
        this.time = time;
    }

    public enum Kind { SALE, CORRECTION }
    public record Vat(double rate, int net, int vat) {}
    public record Document(UUID id, UUID orderId, Kind kind, UUID correctsId, long branchId, String branch, int orderNumber, String series, int year, int ordinal, String nipt, Instant issuedAt,
                           int total, List<Vat> vat, String nslf, String nivf, boolean test, String state, int attempts, String lastError, Instant registeredAt, Instant deadline) {}
    /** Pjesa që e vendos arka kur lëshon kuponin vetë. */
    public record Issued(UUID id, int ordinal, Instant issuedAt) {}
    public record Summary(int waiting, Instant nearestDeadline, boolean test) {}

    @Transactional
    public Document sale(Order order, String series, Issued issued) {
        Optional<Document> existing = find(order.id(), Kind.SALE);
        return existing.orElseGet(() -> issue(issued.id, order, Kind.SALE, null, series, issued.ordinal, issued.issuedAt, order.total(), vat(order)));
    }

    /** Kur porosia pa kupon anulohet, nuk ka çfarë të korrigjohet. */
    @Transactional
    public Optional<Document> correction(Order order) {
        return find(order.id(), Kind.SALE).map(sale -> find(order.id(), Kind.CORRECTION).orElseGet(() -> {
            String series = db.sql("select code from branch where id = ?").param(order.branchId()).query(String.class).single() + "-K";
            Instant now = time.now();
            // Radha e serisë mbahet nga bllokimi, që dy anulime njëkohësisht të mos marrin të njëjtin numër.
            db.sql("select pg_advisory_xact_lock(hashtextextended(?, 1))").param(series).query(rs -> {});
            int next = db.sql("select coalesce(max(ordinal), 0) + 1 from fiscal_document where series = ? and year = ?").params(series, year(now)).query(Integer.class).single();
            return issue(UUID.randomUUID(), order, Kind.CORRECTION, sale.id, series, next, now, -sale.total, sale.vat.stream().map(v -> new Vat(v.rate, -v.net, -v.vat)).toList());
        }));
    }

    private Document issue(UUID id, Order order, Kind kind, UUID corrects, String series, int ordinal, Instant issuedAt, int total, List<Vat> vat) {
        String nipt = nipt(order.branchId());
        db.sql("""
                insert into fiscal_document (id, order_id, kind, corrects_id, branch_id, series, year, ordinal, nipt, issued_at, total, vat, nslf, test, next_attempt_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?, ?)""")
            .params(id, order.id(), kind.name(), corrects, order.branchId(), series, year(issuedAt), ordinal, nipt, BusinessTime.db(issuedAt), total, json.write(vat),
                provider.nslf(nipt, issuedAt, series, ordinal, total), provider.test(), BusinessTime.db(time.now())).update();
        return find(order.id(), kind).orElseThrow();
    }

    public String nipt(long branchId) {
        return db.sql("select coalesce(e.nipt, 'PA-NIPT') from branch b join legal_entity e on e.id = b.legal_entity_id where b.id = ?").param(branchId).query(String.class).single();
    }

    public static int year(Instant at) {
        return at.atZone(BusinessTime.TIRANA).getYear();
    }

    /** Zbritja ndahet mes normave në përpjesëtim; dërgesa ka normën standarde. */
    static List<Vat> vat(Order order) {
        Map<Double, Integer> gross = new TreeMap<>();
        for (PricedLine line : order.lines()) gross.merge(line.vatRate(), line.total(), Integer::sum);
        int left = order.discount();
        List<Map.Entry<Double, Integer>> rates = new ArrayList<>(gross.entrySet());
        for (int i = 0; i < rates.size(); i++) {
            int share = i == rates.size() - 1 ? left : (int) Math.round((double) order.discount() * rates.get(i).getValue() / order.subtotal());
            left -= share;
            gross.merge(rates.get(i).getKey(), -share, Integer::sum);
        }
        if (order.deliveryFee() > 0) gross.merge(20.0, order.deliveryFee(), Integer::sum);
        return gross.entrySet().stream().map(e -> {
            int net = (int) Math.round(e.getValue() / (1 + e.getKey() / 100));
            return new Vat(e.getKey(), net, e.getValue() - net);
        }).toList();
    }

    @Scheduled(fixedDelayString = "${app.fiscal.poll:2s}")
    public void send() {
        List<UUID> due = db.sql("select id from fiscal_document where state = 'QUEUED' and next_attempt_at <= now() order by issued_at limit 50").query(UUID.class).list();
        for (UUID id : due) {
            Document document = db.sql(SELECT + "where f.id = ?").param(id).query(this::map).single();
            try {
                String nivf = provider.register(document);
                db.sql("update fiscal_document set state = 'REGISTERED', nivf = ?, registered_at = now(), attempts = attempts + 1, last_error = null where id = ? and state = 'QUEUED'").params(nivf, id).update();
            } catch (RuntimeException e) {
                log.warn("Fiscal document {} not registered: {}", id, e.getMessage());
                db.sql("update fiscal_document set attempts = attempts + 1, last_error = ?, next_attempt_at = now() + least(power(2, attempts), 60) * interval '30 seconds' where id = ? and state = 'QUEUED'")
                    .params(String.valueOf(e.getMessage()), id).update();
            }
        }
    }

    public Optional<Document> find(UUID orderId, Kind kind) {
        return db.sql(SELECT + "where f.order_id = ? and f.kind = ?").params(orderId, kind.name()).query(this::map).optional();
    }

    public List<Document> ofOrder(UUID orderId) {
        return db.sql(SELECT + "where f.order_id = ? order by f.issued_at").param(orderId).query(this::map).list();
    }

    public List<Document> list(Long[] branches, boolean waitingOnly) {
        return db.sql(SELECT + "where (cast(:branches as bigint[]) is null or f.branch_id = any(:branches)) and (not :waiting or f.state = 'QUEUED') order by f.issued_at desc limit 200")
            .param("branches", branches).param("waiting", waitingOnly).query(this::map).list();
    }

    public Summary summary(Long[] branches) {
        return db.sql("select count(*) as n, min(issued_at) as oldest from fiscal_document where state = 'QUEUED' and (cast(:branches as bigint[]) is null or branch_id = any(:branches))").param("branches", branches)
            .query((rs, i) -> new Summary(rs.getInt("n"), rs.getObject("oldest") == null ? null : Rows.instant(rs, "oldest").plus(DEADLINE), provider.test())).single();
    }

    public int lastOrdinal(String series, int year) {
        return db.sql("select coalesce(max(ordinal), 0) from fiscal_document where series = ? and year = ?").params(series, year).query(Integer.class).single();
    }


    private Document map(ResultSet rs, int row) throws SQLException {
        Instant issued = Rows.instant(rs, "issued_at");
        return new Document(rs.getObject("id", UUID.class), rs.getObject("order_id", UUID.class), Kind.valueOf(rs.getString("kind")), rs.getObject("corrects_id", UUID.class), rs.getLong("branch_id"), rs.getString("branch"),
            rs.getInt("number"), rs.getString("series"), rs.getInt("year"), rs.getInt("ordinal"), rs.getString("nipt"), issued, rs.getInt("total"), json.read(rs.getString("vat"), new TypeReference<List<Vat>>() {}),
            rs.getString("nslf"), rs.getString("nivf"), rs.getBoolean("test"), rs.getString("state"), rs.getInt("attempts"), rs.getString("last_error"), Rows.instant(rs, "registered_at"), issued.plus(DEADLINE));
    }
}
