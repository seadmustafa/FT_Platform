package al.frenchtacos.platform.order;

import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.order.OrderModel.*;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;

/** Leximi i porosive. */
@Component
public class Orders {
    private static final String SELECT = """
        select o.*, s.display_name as created_by_name,
          (select jsonb_agg(jsonb_build_object('productId', i.product_id, 'name', i.name, 'quantity', i.quantity, 'unitPrice', i.unit_price,
            'vatRate', i.vat_rate, 'options', i.options, 'note', i.note) order by i.line) from order_item i where i.order_id = o.id) as lines,
          c.document_no, c.reason, c.note as cancel_note, c.food_fate, c.refund, c.at as cancelled_at, rq.display_name as requested_by_name, ap.display_name as approved_by_name
        from orders o left join staff s on s.id = o.created_by
        left join order_cancellation c on c.order_id = o.id left join staff rq on rq.id = c.requested_by left join staff ap on ap.id = c.approved_by
        """;
    private final JdbcClient db;
    private final Json json;

    public Orders(JdbcClient db, Json json) {
        this.db = db;
        this.json = json;
    }

    public record Filter(Long[] branches, LocalDate day, boolean openOnly, Status status, Channel channel, String search) {}

    public List<Order> search(Filter f) {
        String digits = f.search == null ? "" : f.search.replaceAll("\\D", "");
        return db.sql(SELECT + """
                 where (cast(:branches as bigint[]) is null or o.branch_id = any(:branches))
                   and (cast(:day as date) is null or o.business_day = :day)
                   and (not :open or o.status in ('PENDING','PREPARING','READY','OUT_FOR_DELIVERY'))
                   and (cast(:status as text) is null or o.status = :status)
                   and (cast(:channel as text) is null or o.channel = :channel)
                   and (:digits = '' or o.number::text = :digits or length(:digits) > 2 and regexp_replace(coalesce(o.customer_phone, ''), '\\D', '', 'g') like '%' || :digits || '%')
                 order by o.created_at desc limit 500""")
            .param("branches", f.branches).param("day", f.day).param("open", f.openOnly)
            .param("status", f.status == null ? null : f.status.name()).param("channel", f.channel == null ? null : f.channel.name()).param("digits", digits)
            .query(this::map).list();
    }

    public List<Order> ofCustomer(long customerId, int limit) {
        return db.sql(SELECT + " where o.customer_id = ? order by o.created_at desc limit ?").params(customerId, limit).query(this::map).list();
    }

    public Order get(UUID id) {
        return find(id).orElseThrow(ApiException::notFound);
    }

    public java.util.Optional<Order> find(UUID id) {
        return db.sql(SELECT + " where o.id = ?").param(id).query(this::map).optional();
    }

    public List<Event> events(UUID id) {
        return db.sql("select e.*, s.display_name from order_event e left join staff s on s.id = e.staff_id where e.order_id = ? order by e.id").param(id)
            .query((rs, i) -> new Event(rs.getString("from_status"), rs.getString("to_status"), rs.getString("display_name"), Rows.instant(rs, "at"), json.any(rs, "detail"))).list();
    }

    private Order map(ResultSet rs, int row) throws SQLException {
        Cancellation cancellation = rs.getString("document_no") == null ? null : new Cancellation(rs.getString("document_no"), CancelReason.valueOf(rs.getString("reason")),
            rs.getString("cancel_note"), FoodFate.valueOf(rs.getString("food_fate")), rs.getInt("refund"), rs.getString("requested_by_name"), rs.getString("approved_by_name"), Rows.instant(rs, "cancelled_at"));
        return new Order(rs.getObject("id", UUID.class), rs.getLong("branch_id"), rs.getInt("number"), rs.getObject("business_day", LocalDate.class),
            Channel.valueOf(rs.getString("channel")), Fulfilment.valueOf(rs.getString("fulfilment")), Status.valueOf(rs.getString("status")),
            rs.getString("customer_name"), rs.getString("customer_phone"), json.read(rs.getString("address"), Address.class), rs.getString("note"),
            rs.getInt("subtotal"), rs.getInt("discount"), rs.getInt("delivery_fee"), rs.getInt("total"), Payment.valueOf(rs.getString("payment_method")),
            Rows.integer(rs, "cash_tendered"), Rows.instant(rs, "promised_at"), rs.getString("reject_reason"), rs.getString("created_by_name"),
            Rows.instant(rs, "created_at"), Rows.instant(rs, "scheduled_for"), Rows.id(rs, "customer_id"), Rows.instant(rs, "accepted_at"), Rows.instant(rs, "ready_at"), Rows.instant(rs, "completed_at"),
            Rows.instant(rs, "paid_at"), Rows.instant(rs, "called_at"), rs.getBoolean("offline"),
            json.read(rs.getString("lines"), new TypeReference<List<PricedLine>>() {}), cancellation);
    }

    static java.time.OffsetDateTime ts(java.time.Instant at) {
        return BusinessTime.db(at);
    }
}
