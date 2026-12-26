package al.frenchtacos.platform.customer;

import al.frenchtacos.platform.auth.Sessions;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.delivery.Board;
import al.frenchtacos.platform.loyalty.Campaigns;
import al.frenchtacos.platform.loyalty.Coupons;
import al.frenchtacos.platform.loyalty.Loyalty;
import al.frenchtacos.platform.order.OrderModel.*;
import al.frenchtacos.platform.order.OrderService;
import al.frenchtacos.platform.order.Orders;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** API-ja e aplikacionit të klientit. Çdo pyetje filtrohet me klientin e sesionit. */
@RestController
@RequestMapping("/api/customer")
class CustomerController {
    private final JdbcClient db;
    private final Json json;
    private final CustomerAccounts accounts;
    private final Orders orders;
    private final OrderService service;
    private final Loyalty loyalty;
    private final Coupons coupons;
    private final Campaigns campaigns;
    private final Sessions sessions;
    private final Board board;

    CustomerController(JdbcClient db, Json json, CustomerAccounts accounts, Orders orders, OrderService service, Loyalty loyalty, Coupons coupons, Campaigns campaigns, Sessions sessions, Board board) {
        this.db = db;
        this.json = json;
        this.accounts = accounts;
        this.orders = orders;
        this.service = service;
        this.loyalty = loyalty;
        this.coupons = coupons;
        this.campaigns = campaigns;
        this.sessions = sessions;
        this.board = board;
    }

    enum Label { HOME, WORK, OTHER }
    record SavedAddress(long id, Label label, Address address) {}
    record AddressInput(@NotNull Label label, @NotNull @Valid Address address) {}
    record Profile(String phone, String name, String locale, LocalDate birthday, Long favoriteBranchId, boolean offersEnabled, boolean orderUpdatesEnabled, int points, List<SavedAddress> addresses) {}
    record ProfileInput(@NotNull @Size(max = 80) String name, @NotNull String locale, @Past LocalDate birthday, Long favoriteBranchId, boolean offersEnabled, boolean orderUpdatesEnabled) {}
    record Points(int balance, List<Loyalty.Reward> rewards, List<Loyalty.Entry> history) {}
    record CodeInput(@NotBlank @Size(max = 20) String code) {}
    record TokenInput(@NotBlank @Pattern(regexp = "Expo(nent)?PushToken\\[.+]") String token) {}
    record Notice(long id, String kind, String title, String body, UUID orderId, Instant createdAt, boolean read) {}
    record ReviewInput(@Min(1) @Max(5) int food, @Min(1) @Max(5) Integer delivery, @NotNull @Size(max = 5) List<@Pattern(regexp = "COLD|SOGGY_FRIES|MISSING|SAUCE|WRONG") String> tags, @Size(max = 500) String comment) {}
    record Review(int food, Integer delivery, List<String> tags, String comment, String reply) {}
    record OrderDetail(Order order, List<Event> events, Review review, Board.Tracking courier) {}

    @GetMapping("/me")
    Profile me(@AuthenticationPrincipal CustomerUser user) {
        List<SavedAddress> addresses = db.sql("select * from customer_address where customer_id = ? order by id").param(user.id())
            .query((rs, i) -> new SavedAddress(rs.getLong("id"), Label.valueOf(rs.getString("label")), json.read(rs.getString("address"), Address.class))).list();
        int points = loyalty.balance(user.id());
        return db.sql("select * from customer where id = ?").param(user.id())
            .query((rs, i) -> new Profile(rs.getString("phone"), rs.getString("name"), rs.getString("locale"), rs.getObject("birthday", LocalDate.class), Rows.id(rs, "favorite_branch_id"),
                rs.getBoolean("offers_enabled"), rs.getBoolean("order_updates_enabled"), points, addresses)).single();
    }

    @PutMapping("/me")
    Profile update(@AuthenticationPrincipal CustomerUser user, @Valid @RequestBody ProfileInput body) {
        // Ditëlindja vihet një herë, që kuponi i ditëlindjes të mos merret çdo muaj.
        db.sql("update customer set name = ?, locale = ?, birthday = coalesce(birthday, ?), favorite_branch_id = ?, offers_enabled = ?, order_updates_enabled = ? where id = ?")
            .params(body.name.trim(), Texts.supported(body.locale), body.birthday, body.favoriteBranchId, body.offersEnabled, body.orderUpdatesEnabled, user.id()).update();
        return me(user);
    }

    @DeleteMapping("/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal CustomerUser user) {
        accounts.delete(user.id());
    }

    @PostMapping("/addresses")
    Profile addAddress(@AuthenticationPrincipal CustomerUser user, @Valid @RequestBody AddressInput body) {
        if (db.sql("select count(*) from customer_address where customer_id = ?").param(user.id()).query(Integer.class).single() >= 10) throw ApiException.bad("too_many_addresses");
        db.sql("insert into customer_address (customer_id, label, address) values (?, ?, cast(? as jsonb))").params(user.id(), body.label.name(), json.write(body.address)).update();
        return me(user);
    }

    @DeleteMapping("/addresses/{id}")
    Profile removeAddress(@AuthenticationPrincipal CustomerUser user, @PathVariable long id) {
        db.sql("delete from customer_address where id = ? and customer_id = ?").params(id, user.id()).update();
        return me(user);
    }

    @PostMapping("/quote")
    OrderService.Quote quote(@AuthenticationPrincipal CustomerUser user, @Valid @RequestBody OrderInput body) {
        return service.quote(body, user.id());
    }

    @PostMapping("/orders")
    Order order(@AuthenticationPrincipal CustomerUser user, @Valid @RequestBody OrderInput in) {
        String name = user.name().isBlank() ? null : user.name();
        return service.place(new OrderInput(in.id(), in.branchId(), Channel.APP, in.fulfilment(), in.lines(), name, user.phone(), in.address(), in.note(), Payment.CASH, in.cashTendered(), in.scheduledFor(), in.couponId()), null, user);
    }

    @GetMapping("/orders")
    List<Order> orders(@AuthenticationPrincipal CustomerUser user) {
        return orders.ofCustomer(user.id(), 30);
    }

    @GetMapping("/orders/{id}")
    OrderDetail order(@AuthenticationPrincipal CustomerUser user, @PathVariable UUID id) {
        Order order = own(user, id);
        Review review = db.sql("select * from review where order_id = ?").param(id)
            .query((rs, i) -> new Review(rs.getInt("food"), Rows.integer(rs, "delivery"), List.of((String[]) rs.getArray("tags").getArray()), rs.getString("comment"), rs.getString("reply"))).optional().orElse(null);
        // Emrat e stafit nuk i tregohen klientit.
        List<Event> events = orders.events(id).stream().map(e -> new Event(e.from(), e.to(), null, e.at(), null)).toList();
        return new OrderDetail(order, events, review, board.track(id).orElse(null));
    }

    @PostMapping("/orders/{id}/review")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void review(@AuthenticationPrincipal CustomerUser user, @PathVariable UUID id, @Valid @RequestBody ReviewInput body) {
        Order order = own(user, id);
        OrderService.require(order, Status.COMPLETED);
        db.sql("insert into review (order_id, customer_id, food, delivery, tags, comment) values (?, ?, ?, ?, ?, ?)")
            .params(id, user.id(), body.food, order.fulfilment() == Fulfilment.DELIVERY ? body.delivery : null, body.tags.toArray(String[]::new), body.comment == null || body.comment.isBlank() ? null : body.comment.trim()).update();
    }

    private Order own(CustomerUser user, UUID id) {
        return orders.find(id).filter(o -> o.customerId() != null && o.customerId() == user.id()).orElseThrow(ApiException::notFound);
    }

    @GetMapping("/points")
    Points points(@AuthenticationPrincipal CustomerUser user) {
        return new Points(loyalty.balance(user.id()), loyalty.rewards(), loyalty.history(user.id()));
    }

    @PostMapping("/rewards/{id}/redeem")
    List<Coupons.Coupon> redeem(@AuthenticationPrincipal CustomerUser user, @PathVariable long id) {
        loyalty.redeem(user.id(), id);
        return coupons.usable(user.id());
    }

    @GetMapping("/coupons")
    List<Coupons.Coupon> coupons(@AuthenticationPrincipal CustomerUser user) {
        return coupons.usable(user.id());
    }

    @PostMapping("/coupons/code")
    List<Coupons.Coupon> code(@AuthenticationPrincipal CustomerUser user, @Valid @RequestBody CodeInput body) {
        campaigns.claimCode(user.id(), body.code);
        return coupons.usable(user.id());
    }

    @GetMapping("/notifications")
    List<Notice> notifications(@AuthenticationPrincipal CustomerUser user) {
        return db.sql("select * from notification where customer_id = ? order by id desc limit 50").param(user.id())
            .query((rs, i) -> new Notice(rs.getLong("id"), rs.getString("kind"), rs.getString("title"), rs.getString("body"), rs.getObject("order_id", UUID.class), Rows.instant(rs, "created_at"), rs.getObject("read_at") != null)).list();
    }

    @PostMapping("/notifications/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void read(@AuthenticationPrincipal CustomerUser user) {
        db.sql("update notification set read_at = now() where customer_id = ? and read_at is null").param(user.id()).update();
    }

    @PutMapping("/push-token")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void pushToken(@AuthenticationPrincipal CustomerUser user, @Valid @RequestBody TokenInput body) {
        db.sql("insert into push_token (token, customer_id) values (?, ?) on conflict (token) do update set customer_id = excluded.customer_id").params(body.token, user.id()).update();
    }

    /** Dalja heq edhe telefonin nga njoftimet, që tjetri që e përdor të mos i shohë. */
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(@AuthenticationPrincipal CustomerUser user, Authentication authentication, @RequestParam(required = false) String pushToken) {
        sessions.close((String) authentication.getCredentials());
        if (pushToken != null) db.sql("delete from push_token where token = ? and customer_id = ?").params(pushToken, user.id()).update();
    }
}
