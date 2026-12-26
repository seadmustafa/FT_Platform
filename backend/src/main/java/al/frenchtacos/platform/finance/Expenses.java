package al.frenchtacos.platform.finance;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.pos.Shifts;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Shpenzimet e filialit, nga paneli dhe nga arka. Shuma nuk ndryshon; një shpenzim i gabuar anulohet dhe mbetet në histori. */
@Service
public class Expenses {
    private static final String SELECT = "select e.*, b.name as branch, s.display_name, exists (select 1 from expense_photo p where p.expense_id = e.id) as photo from expense e join branch b on b.id = e.branch_id join staff s on s.id = e.staff_id ";
    private final JdbcClient db;
    private final Shifts shifts;
    private final Audit audit;
    private final BusinessTime time;

    Expenses(JdbcClient db, Shifts shifts, Audit audit, BusinessTime time) {
        this.db = db;
        this.shifts = shifts;
        this.audit = audit;
        this.time = time;
    }

    public enum Category { SUPPLIES, REPAIR, ENERGY, FUEL, WAGES, RENT, GOODS, OTHER }
    public enum PaidFrom { DRAWER, BANK, OWNER }
    public record Expense(UUID id, long branchId, String branch, Category category, int amount, String description, PaidFrom paidFrom, LocalDate fromDay, LocalDate toDay, boolean photo, String by, Instant at, Instant voidedAt) {}
    public record Input(@NotNull UUID id, long branchId, @NotNull Category category, @Min(1) @Max(100_000_000) int amount, @NotNull @Size(max = 200) String description, @NotNull PaidFrom paidFrom, LocalDate fromDay, LocalDate toDay) {}
    public record Photo(String type, byte[] data) {}

    @Transactional
    public Expense add(Input in, StaffUser by) {
        by.requireBranch(in.branchId);
        List<Expense> existing = read("where e.id = ?", in.id);
        if (!existing.isEmpty()) {
            by.requireBranch(existing.getFirst().branchId);
            return existing.getFirst();
        }
        LocalDate from = in.fromDay == null ? time.today() : in.fromDay;
        LocalDate to = in.toDay == null ? from : in.toDay;
        if (to.isBefore(from) || to.isAfter(from.plusDays(366)) || from.isBefore(time.today().minusYears(1)) || from.isAfter(time.today().plusDays(31))) throw ApiException.bad("invalid_dates");
        if (in.category == Category.OTHER && in.description.isBlank()) throw ApiException.bad("explanation_required");
        boolean drawer = in.paidFrom == PaidFrom.DRAWER;
        if (drawer) shifts.entryFromPanel(in.branchId, in.id, Shifts.EntryKind.EXPENSE, in.amount, in.description.isBlank() ? in.category.name() : in.description.trim(), by);
        insert(in.id, in.branchId, in.category, in.amount, in.description.trim(), in.paidFrom, from, to, drawer ? in.id : null, by.id(), time.now());
        audit.record("expense.added", in.description.trim(), in.branchId, by.id(), null, null, Map.of("amount", in.amount, "category", in.category, "paidFrom", in.paidFrom));
        return read("where e.id = ?", in.id).getFirst();
    }

    @EventListener
    void fromTill(Shifts.CashSpent spent) {
        LocalDate day = BusinessTime.dayOf(spent.at());
        insert(spent.entryId(), spent.branchId(), Category.OTHER, spent.amount(), spent.note(), PaidFrom.DRAWER, day, day, spent.entryId(), spent.staffId(), spent.at());
    }

    private void insert(UUID id, long branch, Category category, int amount, String description, PaidFrom paidFrom, LocalDate from, LocalDate to, UUID entry, long staff, Instant at) {
        db.sql("insert into expense (id, branch_id, category, amount, description, paid_from, from_day, to_day, cash_entry_id, staff_id, at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .params(id, branch, category.name(), amount, description, paidFrom.name(), from, to, entry, staff, BusinessTime.db(at)).update();
    }

    /** Arkëtari shënon vetëm arsyen; përgjegjësi e vendos në kategorinë e duhur. */
    @Transactional
    public void classify(UUID id, Category category, StaffUser by) {
        Expense e = lock(id, by);
        if (e.voidedAt != null) throw ApiException.conflict("already_voided");
        if (e.category == category) return;
        db.sql("update expense set category = ? where id = ?").params(category.name(), id).update();
        audit.record("expense.classified", e.description, e.branchId, by.id(), null, Map.of("category", e.category), Map.of("category", category));
    }

    @Transactional
    public void cancel(UUID id, StaffUser by) {
        Expense e = lock(id, by);
        if (e.voidedAt != null) return;
        // Paratë kthehen në sirtarin që është hapur tani.
        if (e.paidFrom == PaidFrom.DRAWER) shifts.entryFromPanel(e.branchId, UUID.randomUUID(), Shifts.EntryKind.ADD, e.amount, e.description, by);
        db.sql("update expense set voided_at = ?, voided_by = ? where id = ?").params(BusinessTime.db(time.now()), by.id(), id).update();
        audit.record("expense.voided", e.description, e.branchId, by.id(), null, Map.of("amount", e.amount), Map.of("amount", 0));
    }

    private Expense lock(UUID id, StaffUser by) {
        Expense e = read("where e.id = ? for update of e", id).stream().findFirst().orElseThrow(ApiException::notFound);
        by.requireBranch(e.branchId);
        return e;
    }

    @Transactional
    public void photo(UUID id, byte[] data, StaffUser by) {
        lock(id, by);
        String type = type(data);
        if (type == null) throw ApiException.bad("invalid_photo");
        db.sql("insert into expense_photo (expense_id, type, data) values (?, ?, ?) on conflict (expense_id) do nothing").params(id, type, data).update();
    }

    public Photo photo(UUID id, StaffUser by) {
        by.requireBranch(read("where e.id = ?", id).stream().findFirst().orElseThrow(ApiException::notFound).branchId);
        return db.sql("select type, data from expense_photo where expense_id = ?").param(id).query((rs, i) -> new Photo(rs.getString("type"), rs.getBytes("data"))).optional().orElseThrow(ApiException::notFound);
    }

    /** Lloji lexohet nga vetë përmbajtja, jo nga ajo që thotë shfletuesi. */
    private static String type(byte[] d) {
        if (d.length > 12 && (d[0] & 0xff) == 0xff && (d[1] & 0xff) == 0xd8) return "image/jpeg";
        if (d.length > 12 && (d[0] & 0xff) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') return "image/png";
        if (d.length > 12 && d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F' && d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P') return "image/webp";
        return null;
    }

    public List<Expense> list(Long[] branches, LocalDate from, LocalDate to) {
        return db.sql(SELECT + "where (cast(:branches as bigint[]) is null or e.branch_id = any(:branches)) and e.from_day <= :to and e.to_day >= :from order by e.at desc limit 500")
            .param("branches", branches).param("from", from).param("to", to).query(Expenses::map).list();
    }

    private List<Expense> read(String where, UUID id) {
        return db.sql(SELECT + where).param(id).query(Expenses::map).list();
    }

    private static Expense map(ResultSet rs, int row) throws SQLException {
        return new Expense(rs.getObject("id", UUID.class), rs.getLong("branch_id"), rs.getString("branch"), Category.valueOf(rs.getString("category")), rs.getInt("amount"), rs.getString("description"), PaidFrom.valueOf(rs.getString("paid_from")),
            rs.getObject("from_day", LocalDate.class), rs.getObject("to_day", LocalDate.class), rs.getBoolean("photo"), rs.getString("display_name"), Rows.instant(rs, "at"), Rows.instant(rs, "voided_at"));
    }
}
