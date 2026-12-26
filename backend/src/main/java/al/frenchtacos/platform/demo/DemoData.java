package al.frenchtacos.platform.demo;

import al.frenchtacos.platform.auth.Role;
import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.catalog.Catalog;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.order.OrderModel.LineInput;
import al.frenchtacos.platform.order.OrderModel.PricedLine;
import al.frenchtacos.platform.order.Pricing;
import al.frenchtacos.platform.staff.StaffService;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Të dhëna prove për ta parë platformën në punë. Ngarkohen vetëm me profilin "demo" dhe vetëm në një bazë pa staf. */
@Component
@Profile("demo")
@Order(2)
public class DemoData implements ApplicationRunner {
    public static final String PASSWORD = "frenchtacos";
    private static final int[] WEIGHT = {141, 118, 109, 97, 84, 71, 58};
    private static final int[] HOUR_WEIGHT = {4, 7, 12, 16, 12, 8, 7, 10, 16, 18, 14, 9, 5};
    private static final double[] DAY_WEIGHT = {0.85, 0.82, 0.87, 0.93, 1.0, 1.25, 1.18};
    private static final String[] NAMES = {"Arta", "Besa", "Luan", "Gerti", "Nora", "Eri", "Klejdi", "Ina", "Redi", "Sidorela"};
    private final StaffService staff;
    private final Branches branches;
    private final Catalog catalog;
    private final Json json;
    private final JdbcTemplate jdbc;
    private final BusinessTime time;
    private final DemoStock stock;
    private final DemoDeliveries deliveries;

    DemoData(StaffService staff, Branches branches, Catalog catalog, Json json, JdbcTemplate jdbc, BusinessTime time, DemoStock stock, DemoDeliveries deliveries) {
        this.staff = staff;
        this.branches = branches;
        this.catalog = catalog;
        this.json = json;
        this.jdbc = jdbc;
        this.time = time;
        this.stock = stock;
        this.deliveries = deliveries;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (Boolean.TRUE.equals(jdbc.queryForObject("select exists (select 1 from staff)", Boolean.class))) return;
        people();
        orders();
        customers();
        stock.load();
        deliveries.load();
        LoggerFactory.getLogger(DemoData.class).info("Demo data loaded. Sign in as 'drita' / '{}'", PASSWORD);
    }

    private void people() {
        person("drita", "Drita", Role.HQ, "9999");
        person("agron", "Agron", Role.OWNER, "8888", 1, 3);
        person("mira", "Mira", Role.MANAGER, "2222", 1);
        person("elira", "Elira", Role.CASHIER, "1111", 1);
        person("denis", "Denis", Role.CASHIER, "1212", 1);
        person("ilir", "Ilir", Role.KITCHEN, "3333", 1);
        person("jona", "Jona", Role.KITCHEN, "3434", 1);
        String[][] managers = {{"altin", "Altin"}, {"vesa", "Vesa"}, {"ermal", "Ermal"}, {"besnik", "Besnik"}, {"sokol", "Sokol"}, {"teuta", "Teuta"}};
        for (int i = 0; i < managers.length; i++) person(managers[i][0], managers[i][1], Role.MANAGER, "2222", i + 2);
        for (String[] c : DemoDeliveries.COURIERS) person(c[0], c[1], Role.COURIER, "4444");
    }

    private void person(String username, String name, Role role, String pin, long... branchIds) {
        staff.create(null, new StaffService.Save(username, name, role, java.util.Arrays.stream(branchIds).boxed().toList(), PASSWORD, pin, true));
    }

    private long id(String username) {
        return jdbc.queryForObject("select id from staff where username = ?", Long.class, username);
    }

    private void orders() {
        Random random = new Random(42);
        Instant now = time.now();
        LocalDate today = time.today();
        List<Object[]> rows = new ArrayList<>();
        List<Object[]> items = new ArrayList<>();
        List<Object[]> events = new ArrayList<>();
        List<Object[]> cancellations = new ArrayList<>();
        for (Branches.Branch branch : branches.all()) {
            int index = (int) branch.id() - 1;
            Catalog.Menu menu = catalog.menu(branch.id());
            long manager = id(new String[] {"mira", "altin", "vesa", "ermal", "besnik", "sokol", "teuta"}[index]);
            long cashier = index == 0 ? id("elira") : manager;
            for (int back = 35; back >= 0; back--) {
                LocalDate day = today.minusDays(back);
                int count = (int) (WEIGHT[index] * DAY_WEIGHT[day.getDayOfWeek().getValue() - 1] * (0.92 + random.nextDouble() * 0.16));
                List<Instant> times = new ArrayList<>();
                for (int i = 0; i < count; i++) times.add(BusinessTime.startOf(day).plusSeconds(5L * 3600 + hour(random) * 3600L + random.nextInt(3600)));
                times.sort(null);
                int counter = 0;
                int remote = 59;
                for (int i = 0; i < times.size(); i++) {
                    Instant at = times.get(i);
                    if (at.isAfter(now)) break;
                    String channel = pick(random, new String[] {"COUNTER", "APP", "WHATSAPP", "WOLT", "PHONE"}, new int[] {53, 17, 14, 9, 7});
                    int number = channel.equals("COUNTER") ? (counter = counter % 59 + 1) : (remote = remote >= 99 ? 60 : remote + 1);
                    boolean delivery = !channel.equals("COUNTER") && random.nextInt(3) == 0;
                    List<PricedLine> lines = Pricing.price(menu, basket(menu, random));
                    int subtotal = lines.stream().mapToInt(PricedLine::total).sum();
                    int fee = delivery ? 200 : 0;
                    long age = now.getEpochSecond() - at.getEpochSecond();
                    boolean cancelled = age > 1200 && random.nextInt(1000) < (index == 4 && back == 0 ? 80 : 22);
                    String status = cancelled ? "CANCELLED" : age > 2400 ? "COMPLETED" : age > 700 ? "READY" : channel.equals("APP") || channel.equals("WHATSAPP") ? (age < 240 ? "PENDING" : "PREPARING") : "PREPARING";
                    UUID order = new UUID(random.nextLong(), random.nextLong());
                    boolean closed = status.equals("COMPLETED");
                    String name = channel.equals("COUNTER") ? null : NAMES[random.nextInt(NAMES.length)];
                    rows.add(new Object[] {order, branch.id(), number, day, channel, delivery ? "DELIVERY" : "PICKUP", status, name, name == null ? null : "+35569555" + (1000 + random.nextInt(9000)),
                        delivery ? "{\"street\":\"Rr. Myslym Shyri\",\"entrance\":\"2\",\"floor\":\"4\",\"landmark\":\"Ngjitur me farmacinë\"}" : null, subtotal, fee, subtotal + fee,
                        random.nextInt(3) == 0 && channel.equals("COUNTER") ? "CARD_TERMINAL" : "CASH", channel.equals("COUNTER") || channel.equals("PHONE") ? cashier : null,
                        BusinessTime.db(at), status.equals("PENDING") ? null : BusinessTime.db(at.plusSeconds(40)), closed || status.equals("READY") ? BusinessTime.db(at.plusSeconds(420 + random.nextInt(480))) : null,
                        closed ? BusinessTime.db(at.plusSeconds(1000 + random.nextInt(900))) : null});
                    int line = 1;
                    for (PricedLine l : lines) items.add(new Object[] {order, line++, l.productId(), json.write(l.name()), l.quantity(), l.unitPrice(), l.vatRate(), json.write(l.options())});
                    events.add(new Object[] {order, status, BusinessTime.db(at)});
                    if (cancelled) {
                        cancellations.add(new Object[] {order, number + "-K", new String[] {"CUSTOMER_LEFT", "WRONG_ORDER", "OUT_OF_STOCK"}[random.nextInt(3)],
                            random.nextBoolean() ? "DISCARDED" : "NOT_COOKED", subtotal + fee, cashier, manager, BusinessTime.db(at.plusSeconds(600))});
                    }
                }
                if (back == 0) {
                    jdbc.update("insert into order_counter values (?, 'COUNTER', ?), (?, 'REMOTE', ?)", branch.id(), Math.max(1, counter), branch.id(), Math.max(60, remote));
                }
            }
        }
        jdbc.batchUpdate("""
            insert into orders (id, branch_id, number, business_day, channel, fulfilment, status, customer_name, customer_phone, address, subtotal, delivery_fee, total,
              payment_method, created_by, created_at, accepted_at, ready_at, completed_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?, ?, ?, ?, ?, ?, ?, ?)""", rows);
        jdbc.batchUpdate("insert into order_item (order_id, line, product_id, name, quantity, unit_price, vat_rate, options) values (?, ?, ?, cast(? as jsonb), ?, ?, ?, cast(? as jsonb))", items);
        jdbc.batchUpdate("insert into order_event (order_id, to_status, at) values (?, ?, ?)", events);
        jdbc.batchUpdate("insert into order_cancellation (order_id, document_no, reason, food_fate, refund, requested_by, approved_by, at) values (?, ?, ?, ?, ?, ?, ?, ?)", cancellations);
        jdbc.update("""
            insert into audit_log (at, branch_id, staff_id, approved_by, action, subject, before, after)
            select c.at, o.branch_id, c.requested_by, c.approved_by, 'order.cancelled', o.number::text, jsonb_build_object('total', o.total),
              jsonb_build_object('total', 0, 'document', c.document_no, 'reason', c.reason)
            from order_cancellation c join orders o on o.id = c.order_id order by c.at""");
    }

    /** Klientët e provës. Besa (+355 69 555 0177, kodi 123456) ka porosi, pikë dhe kuponë. */
    private void customers() {
        jdbc.update("""
            insert into customer (phone, name, birthday, favorite_branch_id, created_at)
            select customer_phone, min(customer_name), date '1994-01-01' + (abs(hashtext(customer_phone)) % 3600), 1, min(created_at) from orders where customer_phone is not null group by customer_phone""");
        jdbc.update("insert into customer (phone, name, birthday, favorite_branch_id) values ('+355695550177', 'Besa', '1998-03-03', 1) on conflict (phone) do update set name = 'Besa'");
        jdbc.update("""
            update orders o set customer_id = c.id, customer_phone = '+355695550177', customer_name = 'Besa' from customer c where c.phone = '+355695550177' and o.id in
              (select id from orders where branch_id = 1 and channel in ('APP','WHATSAPP') and status = 'COMPLETED' order by created_at desc limit 9)""");
        jdbc.update("update orders o set customer_id = c.id from customer c where c.phone = o.customer_phone and o.customer_id is null");
        jdbc.update("update orders set paid_at = completed_at where status = 'COMPLETED'");
        jdbc.update("insert into points_entry (customer_id, order_id, delta, reason, at) select customer_id, id, subtotal / 10, 'EARNED', completed_at from orders where customer_id is not null and status = 'COMPLETED' and subtotal >= 10");
        jdbc.update("insert into points_entry (customer_id, delta, reason) select id, 776 - (select coalesce(sum(delta), 0) from points_entry where customer_id = c.id) - 1, 'ADJUSTED' from customer c where phone = '+355695550177'");
        jdbc.update("""
            insert into customer_address (customer_id, label, address) select id, 'HOME',
              '{"street":"Rr. Medar Shtylla","entrance":"2","floor":"5","apartment":"14","landmark":"Përballë shkollës, pallati me fasadë jeshile","lat":41.3121,"lng":19.8075}' from customer where phone = '+355695550177'""");
        jdbc.update("""
            insert into campaign (title, body, audience, kind, value, product_id, required_category_id, min_subtotal, code, send_at, valid_until, sent_at, recipients) values
            ('{"sq":"Pije falas me Signature","en":"Free drink with any Signature","it":"Bibita gratis con un Signature"}', '{"sq":"Na ke munguar. Pepsi e ke nga ne.","en":"We missed you. The Pepsi is on us.","it":"Ci sei mancato. La Pepsi la offriamo noi."}',
              'INACTIVE_30_DAYS', 'FREE_PRODUCT', 0, (select id from product where code = 'pepsi'), (select category_id from product where code = 'zidane'), 0, null, now() - interval '6 days', now() + interval '8 days', now() - interval '6 days', 0),
            ('{"sq":"100 L zbritje","en":"100 L off","it":"100 L di sconto"}', '{"sq":"Për çdo porosi mbi 1.000 L.","en":"On any order over 1,000 L.","it":"Su ogni ordine oltre 1.000 L."}',
              'CODE', 'AMOUNT', 100, null, null, 1000, 'TIRANA100', now() - interval '6 days', now() + interval '60 days', now() - interval '6 days', 0)""");
        jdbc.update("""
            insert into coupon (customer_id, campaign_id, title, body, kind, value, product_id, required_category_id, valid_until)
            select c.id, k.id, k.title, k.body, k.kind, k.value, k.product_id, k.required_category_id, k.valid_until from campaign k, customer c where k.code is null and (c.phone = '+355695550177' or c.id % 9 = 0)""");
        jdbc.update("update campaign k set recipients = (select count(*) from coupon where campaign_id = k.id)");
        jdbc.update("""
            insert into review (order_id, customer_id, food, delivery, tags, comment, created_at)
            select id, customer_id, 3 + abs(hashtext(id::text)) % 3, case when fulfilment = 'DELIVERY' then 4 + abs(hashtext(id::text)) % 2 end,
              case when abs(hashtext(id::text)) % 3 = 0 then '{SOGGY_FRIES}'::text[] else '{}' end,
              case abs(hashtext(id::text)) % 3 when 0 then 'Tacos super, por patatet u zbutën rrugës.' when 1 then 'Shumë shpejt dhe i ngrohtë.' end, completed_at + interval '20 minutes'
            from (select * from orders where customer_id is not null and status = 'COMPLETED' and customer_phone <> '+355695550177' order by created_at desc limit 60) o""");
    }

    private static List<LineInput> basket(Catalog.Menu menu, Random random) {
        String[] codes = {"medium-menu", "medium", "large-menu", "zidane", "zidane-menu", "large", "small-menu", "big-crunch-box", "magnifique", "fries-s", "mozza-sticks", "pepsi", "churros-lotus", "eiffel-menu", "bowl-medium"};
        int[] weights = {18, 9, 11, 12, 7, 6, 8, 7, 4, 6, 4, 6, 4, 3, 3};
        List<LineInput> lines = new ArrayList<>();
        for (int i = 0, n = 1 + random.nextInt(2); i < n; i++) {
            String code = pick(random, codes, weights);
            Catalog.Product product = menu.products().stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
            List<Long> options = new ArrayList<>();
            for (Catalog.GroupLink link : product.groups()) {
                List<Catalog.Option> all = menu.optionGroups().stream().filter(g -> g.id() == link.groupId()).findFirst().orElseThrow().options();
                int start = random.nextInt(all.size());
                for (int k = 0; k < link.min() + (link.min() > 0 && link.max() > 1 ? random.nextInt(2) : 0); k++) options.add(all.get((start + k) % all.size()).id());
            }
            lines.add(new LineInput(product.id(), 1, options, null));
        }
        return lines;
    }

    private static int hour(Random random) {
        int total = 0;
        for (int w : HOUR_WEIGHT) total += w;
        int roll = random.nextInt(total);
        int hour = 0;
        while (roll >= HOUR_WEIGHT[hour]) roll -= HOUR_WEIGHT[hour++];
        return hour;
    }

    private static String pick(Random random, String[] values, int[] weights) {
        int total = 0;
        for (int w : weights) total += w;
        int roll = random.nextInt(total);
        int i = 0;
        while (roll >= weights[i]) roll -= weights[i++];
        return values[i];
    }
}
