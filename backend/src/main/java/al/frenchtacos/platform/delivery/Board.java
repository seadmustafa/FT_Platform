package al.frenchtacos.platform.delivery;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.branch.Branches.Branch;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.delivery.Deliveries.Delivery;
import al.frenchtacos.platform.delivery.Deliveries.Shift;
import al.frenchtacos.platform.delivery.Deliveries.State;
import al.frenchtacos.platform.order.DeliveryLoad;
import al.frenchtacos.platform.order.OrderModel.*;
import al.frenchtacos.platform.order.Orders;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Pamja e përbashkët e dërgesave: kush e ka çfarë, kush pret dhe kur mbërrin. */
@Service
public class Board {
    private static final double USUAL_KM = 2;
    private final JdbcClient db;
    private final Deliveries deliveries;
    private final Dispatch dispatch;
    private final Couriers couriers;
    private final Branches branches;
    private final Orders orders;
    private final DeliveryLoad load;
    private final BusinessTime time;

    Board(JdbcClient db, Deliveries deliveries, Dispatch dispatch, Couriers couriers, Branches branches, Orders orders, DeliveryLoad load, BusinessTime time) {
        this.db = db;
        this.deliveries = deliveries;
        this.dispatch = dispatch;
        this.couriers = couriers;
        this.branches = branches;
        this.orders = orders;
        this.load = load;
        this.time = time;
    }

    /** Dërgesat e filialeve të tjera duken si kohë e zënë, pa numër, adresë ose shumë. */
    public record Leg(UUID orderId, Integer number, String branch, State state, String street, Integer total, Instant assignedAt, Instant leftAt, Instant dueAt, Instant doneAt, Instant noAnswerAt) {}
    public record Courier(long id, UUID shiftId, String name, boolean available, Instant since, Instant seenAt, int cash, List<Leg> legs) {}
    public record Proposal(long courierId, String name, int minutes) {}
    public record Waiting(UUID orderId, int number, long branchId, String branch, String street, Double km, int total, boolean ready, Instant readyAt, Instant promisedAt, Instant offerFrom, String offeredTo, Instant offeredUntil, Proposal proposal) {}
    public record Returned(UUID orderId, int number, String branch, String street, String phone, String courier, Instant at, boolean photo) {}
    public record View(Instant now, int minutesNow, boolean pickupOnly, int offerSeconds, List<Courier> couriers, List<Waiting> waiting, List<Returned> returned, List<Couriers.Handover> handovers, int delivered, Integer averageMinutes, int returnedToday) {}
    /** Ajo që sheh klienti: emri dhe kur pritet, pa numër telefoni. */
    public record Tracking(String courier, Instant leftAt, Instant dueAt, Instant noAnswerAt) {}

    @Transactional(readOnly = true)
    public View view(StaffUser user, Long branchId, int maxMinutes, int offerSeconds) {
        Instant now = time.now();
        Long[] filter = user.branchFilter(branchId);
        Instant dayStart = BusinessTime.startOf(time.today());
        Map<Long, String> names = new HashMap<>();
        branches.all().forEach(b -> names.put(b.id(), b.name()));
        List<Delivery> all = deliveries.since(dayStart);
        Map<UUID, Order> seen = new HashMap<>();
        for (Delivery d : all) if (user.sees(d.branchId())) seen.put(d.orderId(), orders.get(d.orderId()));

        List<Courier> people = new ArrayList<>();
        for (Shift s : deliveries.shifts()) {
            List<Delivery> own = all.stream().filter(d -> s.id().equals(d.shiftId()) && d.state() != State.WAITING).sorted(Comparator.comparing(Delivery::assignedAt)).toList();
            Map<UUID, Instant> due = due(own.stream().filter(d -> doneAt(d) == null).toList(), now);
            List<Leg> legs = own.stream().map(d -> {
                Order o = seen.get(d.orderId());
                return new Leg(o == null ? null : d.orderId(), o == null ? null : o.number(), names.get(d.branchId()), d.state(), o == null || o.address() == null ? null : o.address().street(), o == null ? null : o.total(), d.assignedAt(), d.leftAt(), due.get(d.orderId()), doneAt(d), d.noAnswerAt());
            }).toList();
            int cash = deliveries.owed(s.id()).entrySet().stream().filter(e -> user.sees(e.getKey())).mapToInt(Map.Entry::getValue).sum();
            people.add(new Courier(s.courierId(), s.id(), s.name(), s.available(), s.openedAt(), s.seenAt(), cash, legs));
        }

        List<Waiting> waiting = all.stream().filter(d -> d.state() == State.WAITING && in(filter, d.branchId())).sorted(Comparator.comparing(Delivery::offerFrom)).map(d -> waiting(d, seen.get(d.orderId()), names, now)).toList();
        List<Returned> returned = db.sql("""
                select d.order_id, o.number, b.name as branch, o.address->>'street' as street, o.customer_phone, s.display_name, d.returned_at, exists (select 1 from delivery_photo p where p.order_id = d.order_id) as photo
                from delivery d join orders o on o.id = d.order_id join branch b on b.id = d.branch_id join staff s on s.id = d.courier_id
                where d.state = 'RETURNED' and (cast(:branches as bigint[]) is null or d.branch_id = any(:branches)) order by d.returned_at""").param("branches", filter)
            .query((rs, i) -> new Returned(rs.getObject("order_id", UUID.class), rs.getInt("number"), rs.getString("branch"), rs.getString("street"), rs.getString("customer_phone"), rs.getString("display_name"), Rows.instant(rs, "returned_at"), rs.getBoolean("photo"))).list();
        record Totals(int delivered, Integer minutes, int returned) {}
        Totals t = db.sql("""
                select count(*) filter (where d.state = 'DELIVERED')::int as delivered, round(avg(extract(epoch from d.delivered_at - greatest(d.offer_from, o.accepted_at)) / 60) filter (where d.state = 'DELIVERED' and d.courier_id is not null))::int as minutes,
                  count(*) filter (where exists (select 1 from delivery_event e where e.order_id = d.order_id and e.kind = 'RETURNED' and not e.ignored))::int as returned
                from delivery d join orders o on o.id = d.order_id where o.business_day = :day and (cast(:branches as bigint[]) is null or d.branch_id = any(:branches))""").param("day", time.today()).param("branches", filter).query(Totals.class).single();
        int minutes = load.minutes();
        return new View(now, minutes, minutes > maxMinutes, offerSeconds, people, waiting, returned, couriers.handovers(filter), t.delivered, t.minutes, t.returned);
    }

    private static boolean in(Long[] filter, long branch) {
        return filter == null || List.of(filter).contains(branch);
    }

    private Waiting waiting(Delivery d, Order o, Map<Long, String> names, Instant now) {
        record Asked(String name, Instant until) {}
        Asked asked = db.sql("select s.display_name, f.expires_at from delivery_offer f join staff s on s.id = f.courier_id where f.order_id = ? and f.answer is null").param(d.orderId()).query((rs, i) -> new Asked(rs.getString("display_name"), Rows.instant(rs, "expires_at"))).optional().orElse(null);
        Proposal proposal = dispatch.best(d, now, false).map(c -> new Proposal(c.shift().courierId(), c.shift().name(), c.km() == 0 ? 0 : Dispatch.minutes(c.km()))).orElse(null);
        return new Waiting(d.orderId(), o.number(), d.branchId(), names.get(d.branchId()), o.address() == null ? null : o.address().street(), d.distanceKm(), o.total(), o.status() != Status.PREPARING, couriers.readyAt(o, now), o.promisedAt(), d.offerFrom(),
            asked == null ? null : asked.name, asked == null ? null : asked.until, proposal);
    }

    private static Instant doneAt(Delivery d) {
        return d.deliveredAt() != null ? d.deliveredAt() : d.returnedAt();
    }

    /** Ndalesat bëhen me radhë: secila nis kur mbaron ajo para saj. */
    private Map<UUID, Instant> due(List<Delivery> open, Instant now) {
        Map<UUID, Instant> due = new HashMap<>();
        Instant at = open.stream().map(Delivery::leftAt).filter(Objects::nonNull).min(Comparator.naturalOrder()).orElse(null);
        for (Delivery d : open.stream().sorted(Comparator.comparing((Delivery d) -> d.leftAt() == null)).toList()) {
            if (d.leftAt() == null) {
                Instant ready = couriers.readyAt(orders.get(d.orderId()), now);
                if (at == null || at.isBefore(ready)) at = ready;
            }
            at = at.plus(Duration.ofMinutes(Dispatch.minutes(d.distanceKm() == null ? USUAL_KM : d.distanceKm())));
            due.put(d.orderId(), at);
        }
        return due;
    }

    public Optional<Tracking> track(UUID orderId) {
        return deliveries.find(orderId).filter(d -> d.courierId() != null && d.state() != State.RETURNED).map(d -> new Tracking(db.sql("select display_name from staff where id = ?").param(d.courierId()).query(String.class).single(), d.leftAt(),
            doneAt(d) != null ? null : due(deliveries.ofCourier(d.courierId()), time.now()).get(orderId), d.noAnswerAt()));
    }
}
