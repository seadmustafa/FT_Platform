package al.frenchtacos.platform.delivery;

import static al.frenchtacos.platform.common.BusinessTime.db;

import al.frenchtacos.platform.alert.Alerts;
import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.branch.Branches.Branch;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Settings;
import al.frenchtacos.platform.delivery.Deliveries.Delivery;
import al.frenchtacos.platform.delivery.Deliveries.Shift;
import al.frenchtacos.platform.delivery.Deliveries.State;
import al.frenchtacos.platform.order.OrderModel.*;
import al.frenchtacos.platform.order.OrderService;
import al.frenchtacos.platform.order.Orders;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Gjen motoristin për çdo porosi me dërgesë. Porosia i ofrohet një motoristi njëherësh, për pak sekonda, në të njëjtin çast kur hyn
 * në kuzhinë. Kush nuk përgjigjet ia lë radhën tjetrit.
 */
@Service
public class Dispatch {
    /** Pas këtij afati i njëjti motorist mund të pyetet prapë për të njëjtën porosi. */
    private static final Duration ASK_AGAIN = Duration.ofMinutes(3);
    private static final Duration FRESH_LOCATION = Duration.ofMinutes(10);
    /** Për filialet pa vendndodhje, ose motoristët që nuk e kanë dhënë, merret një largësi mesatare. */
    private static final double UNKNOWN_KM = 3;
    private final JdbcClient db;
    private final Deliveries deliveries;
    private final Branches branches;
    private final Orders orders;
    private final Settings settings;
    private final Alerts alerts;
    private final Audit audit;
    private final BusinessTime time;

    Dispatch(JdbcClient db, Deliveries deliveries, Branches branches, Orders orders, Settings settings, Alerts alerts, Audit audit, BusinessTime time) {
        this.db = db;
        this.deliveries = deliveries;
        this.branches = branches;
        this.orders = orders;
        this.settings = settings;
        this.alerts = alerts;
        this.audit = audit;
        this.time = time;
    }

    record Candidate(Shift shift, double km) {}

    @EventListener
    void onStatus(OrderService.StatusChanged event) {
        Order order = event.order();
        if (order.fulfilment() != Fulfilment.DELIVERY || order.channel() == Channel.WOLT) return; // Wolt sjell motoristët e vet.
        switch (order.status()) {
            case PREPARING -> {
                Instant now = time.now();
                Instant from = order.scheduledFor() == null ? now : order.scheduledFor().minus(Duration.ofMinutes(settings.integer("delivery.leadMinutes")));
                Branch branch = branches.get(order.branchId());
                Address a = order.address();
                Double km = a == null || a.lat() == null || a.lng() == null || branch.lat() == null ? null : Branches.distanceKm(branch, a.lat(), a.lng());
                db.sql("insert into delivery (order_id, branch_id, distance_km, created_at, offer_from) values (?, ?, ?, ?, ?) on conflict do nothing").params(order.id(), order.branchId(), km, db(now), db(from.isBefore(now) ? now : from)).update();
            }
            case CANCELLED -> {
                deliveries.lock();
                withdraw(order.id());
                // Ushqimi që është rrugës duhet kthyer në filial edhe pse porosia u anulua.
                db.sql("update delivery set state = case when state in ('PICKED_UP','ON_THE_WAY','RETURNING') then 'RETURNING' else 'CANCELLED' end where order_id = ? and state <> 'DELIVERED'").param(order.id()).update();
            }
            case COMPLETED -> {
                deliveries.lock();
                withdraw(order.id());
                // Filiali e mbylli vetë. Ajo që është te një motorist mbetet e tij, sepse ai mund të ketë marrë paratë.
                db.sql("update delivery set state = 'DELIVERED', delivered_at = ? where order_id = ? and state in ('WAITING','RETURNED')").params(db(time.now()), order.id()).update();
            }
            default -> {}
        }
    }

    private void withdraw(UUID orderId) {
        db.sql("update delivery_offer set answer = 'WITHDRAWN', answered_at = ? where order_id = ? and answer is null").params(db(time.now()), orderId).update();
    }

    @Scheduled(fixedDelayString = "${app.delivery.poll:1s}", initialDelayString = "${app.delivery.poll:1s}")
    @Transactional
    public void run() {
        deliveries.lock();
        Instant now = time.now();
        db.sql("update delivery_offer set answer = 'EXPIRED', answered_at = ? where answer is null and expires_at <= ?").params(db(now), db(now)).update();
        int patience = settings.integer("delivery.alertMinutes");
        for (Delivery d : deliveries.open()) {
            if (d.state() != State.WAITING || d.offerFrom().isAfter(now)) continue;
            if (d.offerFrom().isBefore(now.minus(Duration.ofMinutes(patience)))) {
                alerts.raise("delivery:" + d.orderId() + ":" + d.offerFrom().getEpochSecond(), Alerts.Kind.DELIVERY_WAITING, d.branchId(), Map.of("number", orders.get(d.orderId()).number(), "minutes", patience));
            }
            if (db.sql("select exists (select 1 from delivery_offer where order_id = ? and answer is null)").param(d.orderId()).query(Boolean.class).single()) continue;
            best(d, now, true).ifPresent(c -> db.sql("insert into delivery_offer (order_id, courier_id, offered_at, expires_at) values (?, ?, ?, ?)")
                .params(d.orderId(), c.shift.courierId(), db(now), db(now.plusSeconds(settings.integer("delivery.offerSeconds")))).update());
        }
    }

    /**
     * Motoristi më i afërt me filialin që është i lirë, ose që po pret porosi të tjera po në këtë filial. Kush ka mbi kufirin e parave
     * nuk merr oferta të reja derisa t'i dorëzojë.
     */
    Optional<Candidate> best(Delivery d, Instant now, boolean skipAsked) {
        Branch branch = branches.get(d.branchId());
        int most = settings.integer("delivery.maxPerCourier");
        int limit = settings.integer("delivery.cashLimit");
        return deliveries.shifts().stream().filter(Shift::available)
            .filter(s -> {
                List<Delivery> has = deliveries.ofCourier(s.courierId());
                return has.size() < most && has.stream().allMatch(x -> x.branchId() == d.branchId() && (x.state() == State.ASSIGNED || x.state() == State.PICKED_UP));
            })
            .filter(s -> !db.sql("select exists (select 1 from delivery_offer where courier_id = :courier and (answer is null or :skip and order_id = :order and answer in ('DECLINED','EXPIRED') and answered_at > :since))")
                .param("courier", s.courierId()).param("skip", skipAsked).param("order", d.orderId()).param("since", db(now.minus(ASK_AGAIN))).query(Boolean.class).single())
            .filter(s -> deliveries.owed(s.id()).values().stream().mapToInt(Integer::intValue).sum() < limit)
            .map(s -> new Candidate(s, kmTo(branch, s, now)))
            .min(Comparator.comparingDouble(Candidate::km).thenComparing(c -> lastBusy(c.shift)));
    }

    private Instant lastBusy(Shift s) {
        return db.sql("select max(coalesce(delivered_at, returned_at)) from delivery where shift_id = ?").param(s.id()).query((rs, i) -> rs.getObject(1, java.time.OffsetDateTime.class)).optional().map(java.time.OffsetDateTime::toInstant).orElse(s.openedAt());
    }

    double kmTo(Branch branch, Shift s, Instant now) {
        // Kush pret tashmë porosi në këtë filial është aty.
        if (deliveries.ofCourier(s.courierId()).stream().anyMatch(x -> x.branchId() == branch.id() && x.leftAt() == null)) return 0;
        return branch.lat() == null || s.lat() == null || s.seenAt().isBefore(now.minus(FRESH_LOCATION)) ? UNKNOWN_KM : Branches.distanceKm(branch, s.lat(), s.lng());
    }

    /** Me motor në Tiranë: rreth 22 km në orë, rruga 30% më e gjatë se vija e drejtë, dhe pak minuta për t'u nisur e për të parkuar. */
    static int minutes(double km) {
        return (int) Math.round(3 + km * 1.3 * 60 / 22);
    }

    @Transactional
    public void answer(long offerId, boolean accepted, StaffUser courier) {
        deliveries.lock();
        record Open(UUID orderId, String answer) {}
        Open offer = db.sql("select order_id, answer from delivery_offer where id = ? and courier_id = ?").params(offerId, courier.id()).query(Open.class).optional().orElseThrow(ApiException::notFound);
        if (offer.answer != null) {
            if (offer.answer.equals("ACCEPTED") == accepted) return;
            throw ApiException.conflict("offer_gone");
        }
        db.sql("update delivery_offer set answer = ?, answered_at = ? where id = ?").params(accepted ? "ACCEPTED" : "DECLINED", db(time.now()), offerId).update();
        if (accepted) give(offer.orderId, courier.id());
    }

    private void give(UUID orderId, long courierId) {
        Shift shift = deliveries.shift(courierId).orElseThrow(() -> ApiException.conflict("courier_off_duty"));
        db.sql("update delivery set state = 'ASSIGNED', courier_id = ?, shift_id = ?, assigned_at = ?, picked_up_at = null, left_at = null, no_answer_at = null, no_answer_via = null, returned_at = null where order_id = ?")
            .params(courierId, shift.id(), db(time.now()), orderId).update();
    }

    /** Caktimi me dorë: edhe te një motorist që është rrugës, dhe edhe kur porosia i ishte dhënë një tjetri që s'e ka marrë ende. */
    @Transactional
    public void assign(UUID orderId, long courierId, StaffUser by) {
        Order order = orders.get(orderId);
        by.requireBranch(order.branchId());
        deliveries.lock();
        Delivery d = deliveries.find(orderId).orElseThrow(ApiException::notFound);
        if (d.state() == State.ASSIGNED && d.courierId() == courierId) return;
        if (d.state() != State.WAITING && d.state() != State.ASSIGNED) throw ApiException.conflict("delivery_started");
        withdraw(orderId);
        give(orderId, courierId);
        Instant now = time.now();
        db.sql("insert into delivery_offer (order_id, courier_id, offered_at, expires_at, answer, answered_at, assigned_by) values (?, ?, ?, ?, 'ACCEPTED', ?, ?)").params(orderId, courierId, db(now), db(now), db(now), by.id()).update();
        audit.record("delivery.assigned", String.valueOf(order.number()), order.branchId(), by.id(), null, null, Map.of("courier", deliveries.shift(courierId).orElseThrow().name()));
    }

    /** Një porosi që u kthye në filial niset edhe një herë, kur klienti u gjet. */
    @Transactional
    public void again(UUID orderId, StaffUser by) {
        Order order = orders.get(orderId);
        by.requireBranch(order.branchId());
        deliveries.lock();
        Delivery d = deliveries.find(orderId).orElseThrow(ApiException::notFound);
        if (d.state() != State.RETURNED) throw ApiException.conflict("delivery_started");
        release(orderId);
        audit.record("delivery.again", String.valueOf(order.number()), order.branchId(), by.id(), null, null, null);
    }

    /** E kthen dërgesën te radha, pa motorist. */
    void release(UUID orderId) {
        db.sql("update delivery set state = 'WAITING', courier_id = null, shift_id = null, offer_from = ?, assigned_at = null, picked_up_at = null, left_at = null, no_answer_at = null, no_answer_via = null, returned_at = null where order_id = ?")
            .params(db(time.now()), orderId).update();
    }
}
