package al.frenchtacos.platform.loyalty;

import al.frenchtacos.platform.catalog.Catalog;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.order.OrderModel.PricedLine;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class Coupons {
    private final JdbcClient db;
    private final Json json;

    Coupons(JdbcClient db, Json json) {
        this.db = db;
        this.json = json;
    }

    public enum Kind { FREE_PRODUCT, PERCENT, AMOUNT }
    public record Coupon(long id, Map<String, String> title, Map<String, String> body, Kind kind, int value, Long productId, Long requiredCategoryId, int minSubtotal, Instant validUntil) {}

    public List<Coupon> usable(long customerId) {
        return db.sql("select * from coupon where customer_id = ? and used_order_id is null and valid_until > now() order by valid_until, id").param(customerId).query(this::map).list();
    }

    private Coupon map(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new Coupon(rs.getLong("id"), json.text(rs, "title"), json.text(rs, "body"), Kind.valueOf(rs.getString("kind")), rs.getInt("value"), Rows.id(rs, "product_id"),
            Rows.id(rs, "required_category_id"), rs.getInt("min_subtotal"), Rows.instant(rs, "valid_until"));
    }

    /** Zbritja që jep kuponi për këtë shportë. Kuponi kyçet, që dy porosi njëkohësisht të mos e përdorin. */
    public int discount(long couponId, Long customerId, List<PricedLine> lines, Catalog.Menu menu) {
        Coupon coupon = db.sql("select * from coupon where id = ? and customer_id = ? and used_order_id is null and valid_until > now() for update")
            .param(couponId).param(customerId).query(this::map).optional().orElseThrow(() -> ApiException.bad("coupon_not_valid"));
        int subtotal = lines.stream().mapToInt(PricedLine::total).sum();
        int free = 0;
        if (coupon.kind == Kind.FREE_PRODUCT) {
            PricedLine line = lines.stream().filter(l -> l.productId() == coupon.productId).findFirst().orElseThrow(() -> ApiException.bad("coupon_product_missing"));
            // Falas është produkti; shtesat me pagesë mbeten me pagesë.
            free = line.unitPrice() - line.options().stream().mapToInt(o -> o.price()).sum();
        }
        if (subtotal - free < coupon.minSubtotal) throw ApiException.bad("coupon_min_subtotal", Map.of("min", coupon.minSubtotal));
        if (coupon.requiredCategoryId != null) {
            boolean has = lines.stream().anyMatch(l -> menu.products().stream().anyMatch(p -> p.id() == l.productId() && p.categoryId() == coupon.requiredCategoryId));
            if (!has) throw ApiException.bad("coupon_category_missing");
        }
        return switch (coupon.kind) {
            case FREE_PRODUCT -> free;
            case PERCENT -> subtotal * coupon.value / 100;
            case AMOUNT -> Math.min(coupon.value, subtotal);
        };
    }

    public void use(long couponId, UUID orderId) {
        db.sql("update coupon set used_order_id = ? where id = ?").params(orderId, couponId).update();
    }

    void release(UUID orderId) {
        db.sql("update coupon set used_order_id = null where used_order_id = ?").param(orderId).update();
    }
}
