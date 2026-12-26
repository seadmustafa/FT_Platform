package al.frenchtacos.platform.report;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class ReportController {
    /** Xhiro quhet çdo porosi e pranuar dhe e paanuluar. */
    private static final String SOLD = "o.status not in ('PENDING','REJECTED','CANCELLED')";
    private final JdbcClient db;
    private final Json json;
    private final BusinessTime time;

    ReportController(JdbcClient db, Json json, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.time = time;
    }

    record BranchDay(long branchId, String name, int revenue, int orders, int cancellations, int open, Instant lastOrderAt) {}
    record Hour(int hour, int revenue) {}
    record ChannelCount(String channel, int orders, int revenue) {}
    /** Një person që ka bërë shumë anulime sot, ose që i ka miratuar vetë të vetat. */
    record Attention(String kind, long branchId, String branch, String person, int count, int total) {}
    record Today(LocalDate day, Instant asOf, int revenue, int orders, int cancellations, int lastWeekRevenue, List<BranchDay> branches, List<Hour> hours,
                 List<ChannelCount> channels, List<Attention> attention) {}
    record AuditRow(long id, Instant at, String branch, String person, String approvedBy, boolean selfApproved, String action, String subject, Object before, Object after) {}

    @GetMapping("/reports/today")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    Today today(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId) {
        Long[] scope = user.branchFilter(branchId);
        LocalDate day = time.today();
        Instant now = time.now();
        List<BranchDay> branches = db.sql("""
                select b.id, b.name, coalesce(sum(o.total) filter (where SOLD), 0) as revenue, count(o.id) filter (where SOLD) as orders,
                  count(o.id) filter (where o.status = 'CANCELLED') as cancellations,
                  count(o.id) filter (where o.status in ('PENDING','PREPARING','READY','OUT_FOR_DELIVERY')) as open, max(o.created_at) as last_order_at
                from branch b left join orders o on o.branch_id = b.id and o.business_day = :day
                where b.active and (cast(:branches as bigint[]) is null or b.id = any(:branches)) group by b.id order by revenue desc, b.id""".replace("SOLD", SOLD))
            .param("day", day).param("branches", scope)
            .query((rs, i) -> new BranchDay(rs.getLong("id"), rs.getString("name"), rs.getInt("revenue"), rs.getInt("orders"), rs.getInt("cancellations"), rs.getInt("open"), Rows.instant(rs, "last_order_at"))).list();
        int lastWeek = db.sql("select coalesce(sum(o.total), 0) from orders o where " + SOLD + " and o.business_day = :day and o.created_at <= :until and (cast(:branches as bigint[]) is null or o.branch_id = any(:branches))")
            .param("day", day.minusWeeks(1)).param("until", BusinessTime.db(now.atZone(BusinessTime.TIRANA).minusWeeks(1).toInstant())).param("branches", scope).query(Integer.class).single();
        List<Hour> hours = db.sql("select extract(hour from o.created_at at time zone 'Europe/Tirane')::int as hour, sum(o.total)::int as revenue from orders o where " + SOLD
                + " and o.business_day = :day and (cast(:branches as bigint[]) is null or o.branch_id = any(:branches)) group by 1, (extract(hour from o.created_at at time zone 'Europe/Tirane')::int + 19) % 24 order by (extract(hour from o.created_at at time zone 'Europe/Tirane')::int + 19) % 24")
            .param("day", day).param("branches", scope).query(Hour.class).list();
        List<ChannelCount> channels = db.sql("select o.channel, count(*)::int as orders, sum(o.total)::int as revenue from orders o where " + SOLD
                + " and o.business_day = :day and (cast(:branches as bigint[]) is null or o.branch_id = any(:branches)) group by 1 order by 2 desc")
            .param("day", day).param("branches", scope).query(ChannelCount.class).list();
        List<Attention> attention = db.sql("""
                select case when count(*) filter (where c.requested_by = c.approved_by) >= 2 then 'SELF_APPROVED' else 'MANY_CANCELLATIONS' end as kind,
                  b.id as branch_id, b.name as branch, s.display_name as person, count(*)::int as count, sum(c.refund)::int as total
                from order_cancellation c join orders o on o.id = c.order_id join branch b on b.id = o.branch_id join staff s on s.id = c.requested_by
                where o.business_day = :day and (cast(:branches as bigint[]) is null or b.id = any(:branches))
                group by b.id, s.id having count(*) >= 4 or count(*) filter (where c.requested_by = c.approved_by) >= 2 order by count(*) desc""")
            .param("day", day).param("branches", scope).query(Attention.class).list();
        return new Today(day, now, branches.stream().mapToInt(BranchDay::revenue).sum(), branches.stream().mapToInt(BranchDay::orders).sum(),
            branches.stream().mapToInt(BranchDay::cancellations).sum(), lastWeek, branches, hours, channels, attention);
    }

    @GetMapping("/audit")
    @PreAuthorize("hasAuthority('VIEW_REVENUE')")
    List<AuditRow> audit(@AuthenticationPrincipal StaffUser user, @RequestParam(required = false) Long branchId, @RequestParam(required = false) LocalDate day,
                         @RequestParam(required = false) String action, @RequestParam(required = false) Long before) {
        Long[] scope = user.branchFilter(branchId);
        return db.sql("""
                select a.*, b.name as branch, s.display_name as person, ap.display_name as approver
                from audit_log a left join branch b on b.id = a.branch_id left join staff s on s.id = a.staff_id left join staff ap on ap.id = a.approved_by
                where (cast(:branches as bigint[]) is null or a.branch_id = any(:branches))
                  and (cast(:from as timestamptz) is null or a.at >= :from and a.at < :to)
                  and (cast(:action as text) is null or a.action = :action) and (cast(:before as bigint) is null or a.id < :before)
                order by a.id desc limit 100""")
            .param("branches", scope).param("from", day == null ? null : BusinessTime.db(BusinessTime.startOf(day)))
            .param("to", day == null ? null : BusinessTime.db(BusinessTime.startOf(day.plusDays(1)))).param("action", action).param("before", before)
            .query((rs, i) -> new AuditRow(rs.getLong("id"), Rows.instant(rs, "at"), rs.getString("branch"), rs.getString("person"), rs.getString("approver"),
                rs.getObject("approved_by") != null && rs.getLong("approved_by") == rs.getLong("staff_id"), rs.getString("action"), rs.getString("subject"), json.any(rs, "before"), json.any(rs, "after"))).list();
    }
}
