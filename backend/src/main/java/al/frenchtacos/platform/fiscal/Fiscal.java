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
    private static final String SELECT = "select f.*, o.number, b.name as branch, n.buyer->>'name' as buyer, n.buyer->>'nipt' as buyer_nipt from fiscal_document f left join orders o on o.id = f.order_id left join invoice n on n.id = f.invoice_id join branch b on b.id = f.branch_id ";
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
    public record Document(UUID id, UUID orderId, UUID invoiceId, String buyer, String buyerNipt, Kind kind, UUID correctsId, long branchId, String branch, Integer orderNumber, String series, int year, int ordinal, String nipt, Instant issuedAt,
                           int total, List<Vat> vat, String nslf, String nivf, boolean test, String state, int attempts, String lastError, Instant registeredAt, Instant deadline) {}
    /** Pjesa që e vendos arka kur lëshon kuponin vetë. */
    public record Issued(UUID id, int ordinal, Instant issuedAt) {}
    public record Summary(int waiting, Instant nearestDeadline, boolean test) {}

    @Transactional
    public Document sale(Order order, String series, Issued issued) {
        Optional<Document> existing = find(order.id(), Kind.SALE);
        return existing.orElseGet(() -> issue(issued.id, new Subject(order.branchId(), order.id(), null), Kind.SALE, null, series, issued.ordinal, issued.issuedAt, order.total(), vat(order)));
    }

    /** Kuponi që lëshohet vetë kur motoristi merr paratë te dera. */
    @Transactional
    public Document delivered(Order order) {
        String series = series(order.branchId(), "-D");
        Instant now = time.now();
        return sale(order, series, new Issued(UUID.randomUUID(), next(series, now), now));
    }

    /** Kur porosia pa kupon anulohet, nuk ka çfarë të korrigjohet. */
    @Transactional
    public Optional<Document> correction(Order order) {
        return find(order.id(), Kind.SALE).map(sale -> find(order.id(), Kind.CORRECTION).orElseGet(() -> correct(sale)));
    }

    private Document correct(Document sale) {
        String series = series(sale.branchId, "-K");
        Instant now = time.now();
        return issue(UUID.randomUUID(), new Subject(sale.branchId, sale.orderId, sale.invoiceId), Kind.CORRECTION, sale.id, series, next(series, now), now, -sale.total, sale.vat.stream().map(v -> new Vat(v.rate, -v.net, -v.vat)).toList());
    }

    /** Fatura për një biznes. Kur lidhet me një porosi, zë vendin e kuponit të saj. */
    @Transactional
    public Document invoice(long branchId, UUID invoiceId, Order order, int total, List<Vat> vat) {
        if (order != null && find(order.id(), Kind.SALE).isPresent()) throw ApiException.conflict("already_paid");
        String series = series(branchId, "-F");
        Instant now = time.now();
        return issue(UUID.randomUUID(), new Subject(branchId, order == null ? null : order.id(), invoiceId), Kind.SALE, null, series, next(series, now), now, total, order == null ? vat : vat(order));
    }

    @Transactional
    public Document correctInvoice(UUID invoiceId) {
        List<Document> documents = db.sql(SELECT + "where f.invoice_id = ? order by f.issued_at").param(invoiceId).query(this::map).list();
        if (documents.isEmpty()) throw ApiException.notFound();
        if (documents.size() > 1) throw ApiException.conflict("already_corrected");
        return correct(documents.getFirst());
    }

    private String series(long branchId, String suffix) {
        return db.sql("select code from branch where id = ?").param(branchId).query(String.class).single() + suffix;
    }

    /** Radha e serisë mbahet nga bllokimi, që dy dokumente njëkohësisht të mos marrin të njëjtin numër. */
    private int next(String series, Instant now) {
        db.sql("select pg_advisory_xact_lock(hashtextextended(?, 1))").param(series).query(rs -> {});
        return db.sql("select coalesce(max(ordinal), 0) + 1 from fiscal_document where series = ? and year = ?").params(series, year(now)).query(Integer.class).single();
    }

    private record Subject(long branchId, UUID orderId, UUID invoiceId) {}

    private Document issue(UUID id, Subject subject, Kind kind, UUID corrects, String series, int ordinal, Instant issuedAt, int total, List<Vat> vat) {
        String nipt = nipt(subject.branchId);
        db.sql("""
                insert into fiscal_document (id, order_id, invoice_id, kind, corrects_id, branch_id, series, year, ordinal, nipt, issued_at, total, vat, nslf, test, next_attempt_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?, ?)""")
            .params(id, subject.orderId, subject.invoiceId, kind.name(), corrects, subject.branchId, series, year(issuedAt), ordinal, nipt, BusinessTime.db(issuedAt), total, json.write(vat),
                provider.nslf(nipt, issuedAt, series, ordinal, total), provider.test(), BusinessTime.db(time.now())).update();
        return db.sql(SELECT + "where f.id = ?").param(id).query(this::map).single();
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

    public List<Document> ofInvoice(UUID invoiceId) {
        return db.sql(SELECT + "where f.invoice_id = ? order by f.issued_at").param(invoiceId).query(this::map).list();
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
        return new Document(rs.getObject("id", UUID.class), rs.getObject("order_id", UUID.class), rs.getObject("invoice_id", UUID.class), rs.getString("buyer"), rs.getString("buyer_nipt"), Kind.valueOf(rs.getString("kind")), rs.getObject("corrects_id", UUID.class), rs.getLong("branch_id"), rs.getString("branch"),
            Rows.integer(rs, "number"), rs.getString("series"), rs.getInt("year"), rs.getInt("ordinal"), rs.getString("nipt"), issued, rs.getInt("total"), json.read(rs.getString("vat"), new TypeReference<List<Vat>>() {}),
            rs.getString("nslf"), rs.getString("nivf"), rs.getBoolean("test"), rs.getString("state"), rs.getInt("attempts"), rs.getString("last_error"), Rows.instant(rs, "registered_at"), issued.plus(DEADLINE));
    }
}
