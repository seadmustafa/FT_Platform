package al.frenchtacos.platform.report;

import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Settings;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Shifrat e një dite, jave ose muaji, gjithmonë krahasuar me të njëjtën pjesë të periudhës së mëparshme. */
@Service
public class Reports {
    /** Xhiro quhet çdo porosi e pranuar dhe e paanuluar. */
    static final String SOLD = "o.status not in ('PENDING','REJECTED','CANCELLED')";
    private static final String IN_BRANCHES = " and (cast(:branches as bigint[]) is null or o.branch_id = any(:branches))";
    private final JdbcClient db;
    private final Json json;
    private final Settings settings;
    private final BusinessTime time;

    Reports(JdbcClient db, Json json, Settings settings, BusinessTime time) {
        this.db = db;
        this.json = json;
        this.settings = settings;
        this.time = time;
    }

    public enum Period {
        DAY, WEEK, MONTH;

        LocalDate start(LocalDate day) {
            return switch (this) {
                case DAY -> day;
                case WEEK -> day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
                case MONTH -> day.withDayOfMonth(1);
            };
        }

        LocalDate next(LocalDate start, int n) {
            return switch (this) {
                case DAY -> start.plusDays(n);
                case WEEK -> start.plusWeeks(n);
                case MONTH -> start.plusMonths(n);
            };
        }
    }

    public record Day(LocalDate day, int revenue, int orders, int previous) {}
    public record BranchRow(long branchId, String name, int revenue, int orders, int previous) {}
    /** "cost" mungon kur një recetë ose kosto nuk është plotësuar, që marzhi të mos duket më i mirë se ç'është. */
    public record ProductRow(long productId, Map<String, String> name, int pieces, int revenue, double net, Double cost, int previousPieces) {}
    public record ChannelRow(String channel, int orders, int revenue) {}
    public record Report(Period period, LocalDate from, LocalDate to, boolean running, Instant asOf, int revenue, int orders, int discounts, int previousRevenue, int previousOrders, int cancellations, int cancelled,
                         List<Day> days, List<BranchRow> branches, List<ProductRow> products, List<ChannelRow> channels) {}

    private record Range(LocalDate from, LocalDate to, LocalDate previousFrom, LocalDate previousTo, Instant previousUntil, boolean running) {}

    private Range range(Period period, LocalDate day) {
        LocalDate today = time.today();
        LocalDate from = period.start(day == null ? today : day);
        if (from.isAfter(today)) throw ApiException.bad("invalid_dates");
        LocalDate to = period.next(from, 1).minusDays(1);
        LocalDate previous = period == Period.DAY ? from.minusWeeks(1) : period.next(from, -1);
        LocalDate previousTo = period == Period.DAY ? previous : from.minusDays(1);
        boolean running = !to.isBefore(today);
        // Një javë e papërfunduar krahasohet me javën e kaluar deri në të njëjtën orë.
        Instant until = running ? BusinessTime.startOf(previous).plus(Duration.between(BusinessTime.startOf(from), time.now())) : BusinessTime.startOf(previousTo.plusDays(1));
        return new Range(from, to, previous, previousTo, until, running);
    }

    public Report report(Period period, LocalDate day, Long[] branches) {
        Range r = range(period, day);
        record Totals(int revenue, int orders, int discounts, int cancellations, int cancelled) {}
        Totals now = totals(r.from, r.to, time.now(), branches, Totals.class);
        Totals before = totals(r.previousFrom, r.previousTo, r.previousUntil, branches, Totals.class);
        List<Day> found = db.sql("select o.business_day as day, sum(o.total)::int as revenue, count(*)::int as orders, 0 as previous from orders o where " + SOLD + " and o.business_day between :from and :to" + IN_BRANCHES + " group by 1")
            .param("from", r.previousFrom).param("to", r.to).param("branches", branches).query(Day.class).list();
        List<Day> days = new ArrayList<>();
        for (LocalDate d = r.from; !d.isAfter(r.to); d = d.plusDays(1)) {
            LocalDate current = d;
            LocalDate earlier = r.previousFrom.plusDays(ChronoUnit.DAYS.between(r.from, d));
            Day a = found.stream().filter(x -> x.day.equals(current)).findFirst().orElse(new Day(d, 0, 0, 0));
            int previous = earlier.isAfter(r.previousTo) ? 0 : found.stream().filter(x -> x.day.equals(earlier)).mapToInt(Day::revenue).sum();
            days.add(new Day(d, a.revenue, a.orders, previous));
        }
        List<BranchRow> rows = db.sql("""
                select b.id as branch_id, b.name, coalesce(sum(o.total) filter (where o.business_day between :from and :to), 0)::int as revenue, count(o.id) filter (where o.business_day between :from and :to)::int as orders,
                  coalesce(sum(o.total) filter (where o.business_day between :pfrom and :pto and o.created_at < :puntil), 0)::int as previous
                from branch b left join orders o on o.branch_id = b.id and SOLD and o.business_day between :pfrom and :to
                where b.active and (cast(:branches as bigint[]) is null or b.id = any(:branches)) group by b.id order by revenue desc""".replace("SOLD", SOLD))
            .param("from", r.from).param("to", r.to).param("pfrom", r.previousFrom).param("pto", r.previousTo).param("puntil", BusinessTime.db(r.previousUntil)).param("branches", branches).query(BranchRow.class).list();
        List<ProductRow> products = db.sql("""
                select p.id, p.name, coalesce(sum(i.quantity) filter (where cur), 0) as pieces, coalesce(sum(i.quantity * i.unit_price) filter (where cur), 0) as revenue,
                  coalesce(sum(i.quantity * i.unit_price * 100 / (100 + i.vat_rate)) filter (where cur), 0) as net,
                  case when bool_and(coalesce(c.complete, false)) filter (where cur) then sum(c.cost) filter (where cur) end as cost, coalesce(sum(i.quantity) filter (where not cur), 0) as previous
                from (select o.id, o.business_day >= :from as cur from orders o where SOLD and (o.business_day between :from and :to or o.business_day between :pfrom and :pto and o.created_at < :puntil) BRANCHES) o
                  join order_item i on i.order_id = o.id join product p on p.id = i.product_id left join item_cost c on c.order_id = i.order_id and c.line = i.line
                group by p.id having coalesce(sum(i.quantity) filter (where cur), 0) > 0 order by revenue desc""".replace("SOLD", SOLD).replace("BRANCHES", IN_BRANCHES))
            .param("from", r.from).param("to", r.to).param("pfrom", r.previousFrom).param("pto", r.previousTo).param("puntil", BusinessTime.db(r.previousUntil)).param("branches", branches)
            .query((rs, i) -> new ProductRow(rs.getLong("id"), json.text(rs, "name"), rs.getInt("pieces"), rs.getInt("revenue"), rs.getDouble("net"), rs.getObject("cost") == null ? null : rs.getDouble("cost"), rs.getInt("previous"))).list();
        List<ChannelRow> channels = db.sql("select o.channel, count(*)::int as orders, sum(o.total)::int as revenue from orders o where " + SOLD + " and o.business_day between :from and :to" + IN_BRANCHES + " group by 1 order by 3 desc")
            .param("from", r.from).param("to", r.to).param("branches", branches).query(ChannelRow.class).list();
        return new Report(period, r.from, r.to, r.running, time.now(), now.revenue, now.orders, now.discounts, before.revenue, before.orders, now.cancellations, now.cancelled, days, rows, products, channels);
    }

    private <T> T totals(LocalDate from, LocalDate to, Instant until, Long[] branches, Class<T> type) {
        return db.sql("""
                select coalesce(sum(o.total) filter (where SOLD), 0)::int as revenue, count(*) filter (where SOLD)::int as orders, coalesce(sum(o.discount) filter (where SOLD), 0)::int as discounts,
                  count(*) filter (where o.status = 'CANCELLED')::int as cancellations, coalesce(sum(o.total) filter (where o.status = 'CANCELLED'), 0)::int as cancelled
                from orders o where o.business_day between :from and :to and o.created_at < :until""".replace("SOLD", SOLD) + IN_BRANCHES)
            .param("from", from).param("to", to).param("until", BusinessTime.db(until)).param("branches", branches).query(type).single();
    }

    // ---------- sa mbetet ----------

    /** "key" është INGREDIENTS, WASTE, MISSING, WOLT ose një kategori shpenzimi. Shumat janë pa shenjë. */
    public record Cost(String key, int amount) {}
    public record Profit(Period period, LocalDate from, LocalDate to, boolean running, Instant asOf, int gross, int net, int invoices, List<Cost> costs, int left, int unknownCosts) {}

    public Profit profit(Period period, LocalDate day, Long[] branches) {
        Range r = range(period, day);
        record Sales(int gross, int net, int wolt) {}
        Sales sales = db.sql("select coalesce(sum(o.total), 0)::int as gross, coalesce(round(sum(o.net)), 0)::int as net, coalesce(round(sum(o.net) filter (where o.channel = 'WOLT')), 0)::int as wolt from order_net o where " + SOLD + " and o.business_day between :from and :to" + IN_BRANCHES)
            .param("from", r.from).param("to", r.to).param("branches", branches).query(Sales.class).single();
        // Faturat pa porosi, pa ato të korrigjuara.
        int invoices = db.sql("""
                select coalesce(sum((v->>'net')::int), 0)::int from fiscal_document f cross join lateral jsonb_array_elements(f.vat) v
                where f.invoice_id is not null and f.order_id is null and f.issued_at >= :start and f.issued_at < :end and (cast(:branches as bigint[]) is null or f.branch_id = any(:branches))""")
            .param("start", BusinessTime.db(BusinessTime.startOf(r.from))).param("end", BusinessTime.db(BusinessTime.startOf(r.to.plusDays(1)))).param("branches", branches).query(Integer.class).single();
        List<Cost> costs = new ArrayList<>();
        db.sql("""
                select coalesce(-sum(value) filter (where kind in ('SALE','RETURN')), 0) as used, coalesce(-sum(value) filter (where kind = 'WASTE'), 0) as waste,
                  coalesce(-sum(value) filter (where kind = 'COUNT' and reason is distinct from 'OPENING'), 0) as missing
                from stock_entry o where o.at >= :start and o.at < :end""" + IN_BRANCHES)
            .param("start", BusinessTime.db(BusinessTime.startOf(r.from))).param("end", BusinessTime.db(BusinessTime.startOf(r.to.plusDays(1)))).param("branches", branches).query(rs -> {
                costs.add(new Cost("INGREDIENTS", (int) Math.round(rs.getDouble("used"))));
                costs.add(new Cost("WASTE", (int) Math.round(rs.getDouble("waste"))));
                costs.add(new Cost("MISSING", (int) Math.round(rs.getDouble("missing"))));
            });
        // Paga ose qiraja e një muaji ndahet në ditë; një periudhë që vazhdon merr vetëm ditët deri sot.
        LocalDate until = r.running ? time.today() : r.to;
        costs.addAll(db.sql("""
                select o.category as key, round(sum(o.amount::numeric * (least(o.to_day, :to) - greatest(o.from_day, :from) + 1) / (o.to_day - o.from_day + 1)))::int as amount
                from expense o where o.voided_at is null and o.category <> 'GOODS' and o.from_day <= :to and o.to_day >= :from""" + IN_BRANCHES + " group by 1 order by 2 desc")
            .param("from", r.from).param("to", until).param("branches", branches).query(Cost.class).list());
        costs.add(new Cost("WOLT", (int) Math.round(sales.wolt * settings.integer("wolt.commission") / 100.0)));
        costs.removeIf(c -> c.amount == 0);
        int unknown = db.sql("select count(*) from orders o join order_item i on i.order_id = o.id left join item_cost c on c.order_id = i.order_id and c.line = i.line where " + SOLD + " and o.business_day between :from and :to and not coalesce(c.complete, false)" + IN_BRANCHES)
            .param("from", r.from).param("to", r.to).param("branches", branches).query(Integer.class).single();
        return new Profit(period, r.from, r.to, r.running, time.now(), sales.gross, sales.net, invoices, costs, sales.net + invoices - costs.stream().mapToInt(Cost::amount).sum(), unknown);
    }

    // ---------- një filial ----------

    public record PersonCancellations(String person, int count, int total, int selfApproved) {}
    public record Reason(String reason, int count) {}
    /** Mesatarja e rrjetit është vetëm përqindje, që një pronar të mos shohë shifrat e filialeve të tjera. */
    public record Cancellations(LocalDate from, LocalDate to, int count, int total, int orders, double share, double networkShare, List<PersonCancellations> people, List<Reason> reasons) {}

    public Cancellations cancellations(Period period, LocalDate day, long branchId) {
        Range r = range(period, day);
        record Row(int count, int total, int orders) {}
        String select = "select count(*) filter (where o.status = 'CANCELLED')::int as count, coalesce(sum(o.total) filter (where o.status = 'CANCELLED'), 0)::int as total, count(*) filter (where o.status not in ('PENDING','REJECTED'))::int as orders from orders o where o.business_day between :from and :to";
        Row own = db.sql(select + " and o.branch_id = :branch").param("from", r.from).param("to", r.to).param("branch", branchId).query(Row.class).single();
        Row network = db.sql(select).param("from", r.from).param("to", r.to).query(Row.class).single();
        String from = " from order_cancellation c join orders o on o.id = c.order_id join staff s on s.id = c.requested_by where o.branch_id = :branch and o.business_day between :from and :to group by 1 order by 2 desc";
        return new Cancellations(r.from, r.to, own.count, own.total, own.orders, own.orders == 0 ? 0 : (double) own.count / own.orders, network.orders == 0 ? 0 : (double) network.count / network.orders,
            db.sql("select s.display_name as person, count(*)::int as count, sum(c.refund)::int as total, count(*) filter (where c.requested_by = c.approved_by)::int as self_approved" + from).param("branch", branchId).param("from", r.from).param("to", r.to).query(PersonCancellations.class).list(),
            db.sql("select c.reason, count(*)::int as count" + from).param("branch", branchId).param("from", r.from).param("to", r.to).query(Reason.class).list());
    }

    public record OnShift(String person, String device, Instant since) {}
    public record Till(String name, boolean online, Instant seenAt) {}
    public record Now(long branchId, String name, int revenue, int orders, Integer minutesToReady, int cash, int card, int bank, int unpaid, int waiting, int preparing, int ready, int outForDelivery, List<OnShift> onShift, List<Till> tills) {}

    /** Gjendja e një filiali në këtë çast. */
    public Now now(long branchId) {
        LocalDate day = time.today();
        List<OnShift> onShift = db.sql("select s.display_name as person, d.name as device, h.opened_at as since from shift h join staff s on s.id = h.staff_id join device d on d.id = h.device_id where h.branch_id = ? and h.closed_at is null order by h.opened_at").param(branchId)
            .query((rs, i) -> new OnShift(rs.getString("person"), rs.getString("device"), Rows.instant(rs, "since"))).list();
        Instant alive = time.now().minus(Duration.ofMinutes(2));
        List<Till> tills = db.sql("select name, last_seen_at from device where branch_id = ? and token_hash is not null order by id").param(branchId).query((rs, i) -> {
            Instant seen = Rows.instant(rs, "last_seen_at");
            return new Till(rs.getString("name"), seen != null && seen.isAfter(alive), seen);
        }).list();
        return db.sql("""
                select b.name, coalesce(sum(o.total) filter (where SOLD), 0) as revenue, count(o.id) filter (where SOLD) as orders,
                  round(avg(extract(epoch from o.ready_at - o.accepted_at) / 60) filter (where o.ready_at is not null and o.status <> 'CANCELLED')) as minutes,
                  coalesce(sum(o.total) filter (where SOLD and o.paid_at is null), 0) as unpaid,
                  count(*) filter (where o.status = 'PENDING') as waiting, count(*) filter (where o.status = 'PREPARING') as preparing, count(*) filter (where o.status = 'READY') as ready, count(*) filter (where o.status = 'OUT_FOR_DELIVERY') as out,
                  coalesce(sum(PAID('CASH')), 0) as cash, coalesce(sum(PAID('CARD_TERMINAL')), 0) as card, coalesce(sum(PAID('BANK')), 0) as bank
                from branch b left join orders o on o.branch_id = b.id and o.business_day = :day where b.id = :branch group by b.id"""
                .replace("SOLD", SOLD).replaceAll("PAID\\(('\\w+')\\)", "(select sum(p.amount) from payment p where p.order_id = o.id and p.method = $1)"))
            .param("day", day).param("branch", branchId)
            .query((rs, i) -> new Now(branchId, rs.getString("name"), rs.getInt("revenue"), rs.getInt("orders"), Rows.integer(rs, "minutes"), rs.getInt("cash"), rs.getInt("card"), rs.getInt("bank"), rs.getInt("unpaid"),
                rs.getInt("waiting"), rs.getInt("preparing"), rs.getInt("ready"), rs.getInt("out"), onShift, tills)).optional().orElseThrow(ApiException::notFound);
    }
}
