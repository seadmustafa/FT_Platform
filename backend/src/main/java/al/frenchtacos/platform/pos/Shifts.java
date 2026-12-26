package al.frenchtacos.platform.pos;

import al.frenchtacos.platform.alert.Alerts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Settings;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;

/** Turni i arkës: paratë në fillim, lëvizjet dhe numërimi në fund. */
@Service
public class Shifts {
    private static final Set<Integer> NOTES = Set.of(10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 1);
    private static final String SELECT = "select h.*, s.display_name from shift h join staff s on s.id = h.staff_id ";
    private final JdbcClient db;
    private final Json json;
    private final Settings settings;
    private final Audit audit;
    private final BusinessTime time;
    private final Alerts alerts;
    private final ApplicationEventPublisher events;

    Shifts(JdbcClient db, Json json, Settings settings, Audit audit, BusinessTime time, Alerts alerts, ApplicationEventPublisher events) {
        this.db = db;
        this.json = json;
        this.settings = settings;
        this.audit = audit;
        this.time = time;
        this.alerts = alerts;
        this.events = events;
    }

    /** Një shpenzim i shënuar te arka; hyn vetë te shpenzimet e filialit. */
    public record CashSpent(UUID entryId, long branchId, int amount, String note, long staffId, Instant at) {}
    public enum EntryKind { EXPENSE, DROP, ADD }
    public record Entry(UUID id, EntryKind kind, int amount, String note, String by, Instant at) {}
    /** "expected" del vetëm pasi turni mbyllet, që numërimi të mos bëhet mbrapsht. */
    public record Shift(UUID id, long deviceId, long branchId, long staffId, String staff, int openingFloat, Instant openedAt, Instant closedAt, Integer counted, Integer expected, Map<Integer, Integer> denominations, String explanation) {}
    public record Report(Shift shift, int orders, int cash, int card, List<Entry> entries) {}

    @Transactional
    public Shift open(UUID id, Devices.Device device, int openingFloat, Instant openedAt, StaffUser by) {
        Optional<Shift> existing = find(id);
        if (existing.isPresent()) return existing.get();
        if (openShift(device.id()).isPresent()) throw ApiException.conflict("shift_open");
        db.sql("insert into shift (id, device_id, branch_id, staff_id, opening_float, opened_at) values (?, ?, ?, ?, ?, ?)")
            .params(id, device.id(), device.branchId(), by.id(), openingFloat, BusinessTime.db(openedAt == null ? time.now() : openedAt)).update();
        audit.record("shift.opened", device.name(), device.branchId(), by.id(), null, null, Map.of("float", openingFloat));
        return find(id).orElseThrow();
    }

    @Transactional
    public void entry(UUID shiftId, UUID id, EntryKind kind, int amount, String note, Instant at, Devices.Device device, StaffUser by) {
        Shift shift = lockOpen(shiftId, device);
        if (db.sql("insert into cash_entry (id, shift_id, kind, amount, note, staff_id, at) values (?, ?, ?, ?, ?, ?, ?) on conflict (id) do nothing")
                .params(id, shift.id, kind.name(), amount, note, by.id(), BusinessTime.db(at == null ? time.now() : at)).update() > 0) {
            audit.record("cash." + kind.name().toLowerCase(), note, device.branchId(), by.id(), null, null, Map.of("amount", amount));
            if (kind == EntryKind.EXPENSE) events.publishEvent(new CashSpent(id, device.branchId(), amount, note, by.id(), at == null ? time.now() : at));
        }
    }

    /** Para që hyjnë ose dalin nga sirtari me një dokument të panelit. Kërkon një turn të hapur, që numërimi të dalë i saktë. */
    @Transactional
    public void entryFromPanel(long branchId, UUID id, EntryKind kind, int amount, String note, StaffUser by) {
        db.sql("insert into cash_entry (id, shift_id, kind, amount, note, staff_id, at) values (?, ?, ?, ?, ?, ?, ?)").params(id, openInBranch(branchId), kind.name(), amount, note, by.id(), BusinessTime.db(time.now())).update();
    }

    /** Turni ku regjistrohet një pagesë me para në dorë nga paneli. */
    public UUID openInBranch(long branchId) {
        return db.sql("select id from shift where branch_id = ? and closed_at is null order by opened_at limit 1 for update").param(branchId).query(UUID.class).optional().orElseThrow(() -> ApiException.conflict("no_open_shift"));
    }

    @Transactional
    public Report close(UUID id, Map<Integer, Integer> denominations, String explanation, Devices.Device device, StaffUser by) {
        Shift done = find(id).orElseThrow(ApiException::notFound);
        if (done.closedAt != null && done.deviceId == device.id()) return report(id);
        Shift shift = lockOpen(id, device);
        if (!NOTES.containsAll(denominations.keySet()) || denominations.values().stream().anyMatch(n -> n == null || n < 0 || n > 10_000)) throw ApiException.bad("invalid_fields");
        int counted = denominations.entrySet().stream().mapToInt(e -> e.getKey() * e.getValue()).sum();
        return finish(shift, counted, denominations, explanation, device.name(), by);
    }

    /** Kur arka është prishur, përgjegjësi e numëron sirtarin dhe e mbyll turnin nga paneli, gjithmonë me shpjegim. */
    @Transactional
    public Report closeFromPanel(UUID id, int counted, String explanation, StaffUser by) {
        db.sql("select 1 from shift where id = ? for update").param(id).query(Integer.class).optional().orElseThrow(ApiException::notFound);
        Shift shift = find(id).orElseThrow();
        by.requireBranch(shift.branchId);
        if (shift.closedAt != null) throw ApiException.conflict("shift_closed");
        return finish(shift, counted, Map.of(), explanation, db.sql("select name from device where id = ?").param(shift.deviceId).query(String.class).single(), by);
    }

    private Report finish(Shift shift, int counted, Map<Integer, Integer> denominations, String explanation, String device, StaffUser by) {
        int expected = expected(shift);
        int difference = counted - expected;
        if (Math.abs(difference) > settings.integer("shift.explainOver") && (explanation == null || explanation.isBlank())) {
            throw ApiException.bad("explanation_required", Map.of("expected", expected, "counted", counted, "difference", difference));
        }
        db.sql("update shift set closed_at = ?, closed_by = ?, counted = ?, expected = ?, denominations = cast(? as jsonb), explanation = ? where id = ?")
            .params(BusinessTime.db(time.now()), by.id(), counted, expected, json.write(denominations), explanation, shift.id).update();
        audit.record("shift.closed", device, shift.branchId, by.id(), null, Map.of("expected", expected), difference == 0 ? Map.of("counted", counted) : Map.of("counted", counted, "difference", difference));
        if (Math.abs(difference) > settings.integer("shift.explainOver")) alerts.raise("shift:" + shift.id, Alerts.Kind.CASH_DIFFERENCE, shift.branchId, Map.of("difference", difference, "person", shift.staff));
        return report(shift.id);
    }

    private int expected(Shift shift) {
        return shift.openingFloat + db.sql("""
            select coalesce((select sum(amount) from payment where shift_id = :id and method = 'CASH'), 0)
              + coalesce((select sum(case kind when 'ADD' then amount else -amount end) from cash_entry where shift_id = :id), 0)""").param("id", shift.id).query(Integer.class).single();
    }

    Shift lockOpen(UUID id, Devices.Device device) {
        db.sql("select 1 from shift where id = ? for update").param(id).query(Integer.class).optional().orElseThrow(ApiException::notFound);
        Shift shift = find(id).orElseThrow();
        if (shift.deviceId != device.id()) throw ApiException.forbidden("device_unknown");
        if (shift.closedAt != null) throw ApiException.conflict("shift_closed");
        return shift;
    }

    public Optional<Shift> openShift(long deviceId) {
        return db.sql(SELECT + "where h.device_id = ? and h.closed_at is null").param(deviceId).query(this::map).optional();
    }

    public Optional<Shift> find(UUID id) {
        return db.sql(SELECT + "where h.id = ?").param(id).query(this::map).optional();
    }

    public List<Shift> list(Long[] branches) {
        return db.sql(SELECT + "where cast(:branches as bigint[]) is null or h.branch_id = any(:branches) order by h.opened_at desc limit 100").param("branches", branches).query(this::map).list();
    }

    public Report report(UUID id) {
        Shift shift = find(id).orElseThrow(ApiException::notFound);
        List<Entry> entries = db.sql("select c.*, s.display_name from cash_entry c join staff s on s.id = c.staff_id where shift_id = ? order by at").param(id)
            .query((rs, i) -> new Entry(rs.getObject("id", UUID.class), EntryKind.valueOf(rs.getString("kind")), rs.getInt("amount"), rs.getString("note"), rs.getString("display_name"), Rows.instant(rs, "at"))).list();
        return db.sql("""
                select count(distinct order_id) filter (where amount > 0) as orders, coalesce(sum(amount) filter (where method = 'CASH'), 0) as cash,
                  coalesce(sum(amount) filter (where method = 'CARD_TERMINAL'), 0) as card from payment where shift_id = ?""").param(id)
            .query((rs, i) -> new Report(shift, rs.getInt("orders"), rs.getInt("cash"), rs.getInt("card"), entries)).single();
    }

    private Shift map(ResultSet rs, int row) throws SQLException {
        return new Shift(rs.getObject("id", UUID.class), rs.getLong("device_id"), rs.getLong("branch_id"), rs.getLong("staff_id"), rs.getString("display_name"), rs.getInt("opening_float"), Rows.instant(rs, "opened_at"),
            Rows.instant(rs, "closed_at"), Rows.integer(rs, "counted"), Rows.integer(rs, "expected"), json.read(rs.getString("denominations"), new TypeReference<Map<Integer, Integer>>() {}), rs.getString("explanation"));
    }
}
