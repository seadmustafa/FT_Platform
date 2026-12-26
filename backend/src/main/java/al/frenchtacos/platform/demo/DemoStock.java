package al.frenchtacos.platform.demo;

import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.stock.Recipes;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;

/** Recetat shembull, pesë javë lëvizjesh në magazinë dhe shpenzimet e provës. */
@Component
@Profile("demo")
class DemoStock {
    private static final int DAYS = 36;
    private final JdbcTemplate jdbc;
    private final Json json;
    private final Recipes recipes;
    private final BusinessTime time;

    DemoStock(JdbcTemplate jdbc, Json json, Recipes recipes, BusinessTime time) {
        this.jdbc = jdbc;
        this.json = json;
        this.recipes = recipes;
        this.time = time;
    }

    void load() {
        recipes();
        movements();
        expenses();
        jdbc.update("insert into payment (id, order_id, method, amount, staff_id, at) select gen_random_uuid(), id, case payment_method when 'CARD_TERMINAL' then 'CARD_TERMINAL' else 'CASH' end, total, created_by, paid_at from orders where paid_at is not null and total > 0 and business_day >= ?", time.today().minusDays(1));
        jdbc.update("update setting set value = '30' where key = 'wolt.commission'");
    }

    private void recipes() {
        String[] parts;
        try {
            parts = new ClassPathResource("demo/recipes.txt").getContentAsString(StandardCharsets.UTF_8).split("\n---\n");
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Instant start = BusinessTime.startOf(time.today().minusDays(60));
        for (String line : parts[0].lines().filter(l -> !l.startsWith("#")).toList()) {
            String[] f = line.split(" \\| ");
            Long id = jdbc.queryForObject("insert into ingredient (code, name, unit, pack, daily) values (?, cast(? as jsonb), ?, ?, ?) returning id", Long.class, f[0], json.write(Map.of("sq", f[1], "en", f[2], "it", f[3])), f[4], Double.valueOf(f[5]), f[6].equals("po"));
            jdbc.update("insert into ingredient_cost (ingredient_id, cost, valid_from) values (?, ?, ?)", id, Double.valueOf(f[7]), BusinessTime.db(start));
        }
        for (String line : parts[1].lines().filter(l -> !l.startsWith("#") && !l.isBlank()).toList()) {
            String[] f = line.split(" \\| ");
            boolean option = f[0].startsWith("option ");
            Long id = jdbc.queryForObject(option ? "insert into recipe (option_id, version, portion, note, created_at) select id, 1, ?, 'Shembull', ? from option_item where code = ? returning id"
                : "insert into recipe (product_id, version, portion, note, created_at) select id, 1, ?, 'Shembull', ? from product where code = ? returning id", Long.class, Double.valueOf(f[1]), BusinessTime.db(start), f[0].replace("option ", ""));
            int position = 1;
            for (String item : f[2].split(", ")) {
                String[] q = item.trim().split(" ");
                boolean component = q[0].startsWith("+");
                jdbc.update("insert into recipe_line (recipe_id, position, " + (component ? "component_id" : "ingredient_id") + ", quantity) select ?, ?, id, ? from " + (component ? "product" : "ingredient") + " where code = ?", id, position++, Double.valueOf(q[1]), q[0].replace("+", ""));
            }
        }
    }

    private void movements() {
        Recipes.Book book = recipes.book();
        LocalDate today = time.today();
        // Përdorimi për filial, ditë dhe përbërës. Ditët e kaluara shkruhen si një rresht, sot për çdo porosi.
        Map<Long, Map<Long, double[]>> used = new HashMap<>();
        List<Object[]> costs = new ArrayList<>();
        List<Object[]> entries = new ArrayList<>();
        jdbc.query("select o.id, o.branch_id, o.business_day, o.created_at, o.status, i.line, i.product_id, i.quantity, i.options, c.food_fate from orders o join order_item i on i.order_id = o.id left join order_cancellation c on c.order_id = o.id where o.status not in ('PENDING','REJECTED') order by o.created_at, i.line", rs -> {
            List<Map<String, Object>> options = json.read(rs.getString("options"), new TypeReference<>() {});
            Recipes.Usage usage = book.usage(rs.getLong("product_id"), options.stream().map(o -> ((Number) o.get("id")).longValue()).toList(), rs.getInt("quantity"));
            UUID order = rs.getObject("id", UUID.class);
            costs.add(new Object[] {order, rs.getInt("line"), book.cost(usage), usage.complete()});
            int back = (int) ChronoUnit.DAYS.between(rs.getObject("business_day", LocalDate.class), today);
            boolean thrown = "DISCARDED".equals(rs.getString("food_fate"));
            if (rs.getString("food_fate") != null && !thrown) return;
            long branch = rs.getLong("branch_id");
            Object at = rs.getObject("created_at", java.time.OffsetDateTime.class);
            usage.quantities().forEach((id, q) -> {
                used.computeIfAbsent(branch, k -> new HashMap<>()).computeIfAbsent(id, k -> new double[DAYS])[back] += q;
                if (back == 0 || thrown) entries.add(entry(book, branch, id, thrown ? "WASTE" : "SALE", -q, order, thrown ? "CANCELLED" : null, at));
                if (back > 0 && thrown) used.get(branch).get(id)[back] -= q;
            });
        });
        Random random = new Random(7);
        used.forEach((branch, byIngredient) -> byIngredient.forEach((id, days) -> {
            double pack = book.ingredient(id).pack();
            double average = java.util.Arrays.stream(days, 1, DAYS).average().orElse(0);
            double stock = Math.ceil(average * 5 / pack) * pack;
            entries.add(entry(book, branch, id, "COUNT", stock, null, "OPENING", at(today.minusDays(DAYS), 8)));
            for (int back = DAYS - 1; back >= 0; back--) {
                LocalDate day = today.minusDays(back);
                // Dy furnizime në javë; te filiali i parë salca e djathit sot është afër fundit.
                boolean delivery = day.getDayOfWeek().getValue() == 1 || day.getDayOfWeek().getValue() == 4;
                boolean scarce = branch == 1 && back < 7 && book.ingredient(id).code().equals("cheese");
                double target = scarce ? java.util.Arrays.stream(days, 0, back + 1).sum() + average * 0.4 : average * 6;
                if (delivery && stock < target || stock < days[back]) {
                    double q = scarce ? Math.ceil((target - stock) / 1000) * 1000 : Math.ceil((Math.max(target, days[back]) - stock) / pack) * pack;
                    stock += q;
                    entries.add(entry(book, branch, id, "DELIVERY", q, null, null, at(day, 9)));
                }
                stock -= days[back];
                if (back == 0) break;
                if (days[back] > 0) entries.add(entry(book, branch, id, "SALE", -days[back], null, null, at(day, 22)));
                if (random.nextInt(25) == 0 && average > 0) {
                    double q = book.ingredient(id).unit() == Recipes.Unit.PCS ? 1 + random.nextInt(3) : Math.round(average * 0.05);
                    stock -= q;
                    entries.add(entry(book, branch, id, "WASTE", -q, null, random.nextBoolean() ? "EXPIRED" : "DROPPED", at(day, 21)));
                }
                double lost = Math.round(average * 0.02);
                if (day.getDayOfWeek().getValue() == 7 && random.nextInt(3) == 0 && lost > 0) {
                    entries.add(entry(book, branch, id, "COUNT", -lost, null, null, at(day, 23)));
                    stock -= lost;
                }
            }
        }));
        for (Recipes.Ingredient i : recipes.ingredients()) {
            used.forEach((branch, byIngredient) -> {
                if (!byIngredient.containsKey(i.id())) entries.add(entry(book, branch, i.id(), "COUNT", i.pack() * 2, null, "OPENING", at(today.minusDays(DAYS), 8)));
            });
        }
        jdbc.batchUpdate("insert into item_cost (order_id, line, cost, complete) values (?, ?, ?, ?)", costs);
        jdbc.batchUpdate("insert into stock_entry (branch_id, ingredient_id, kind, quantity, value, order_id, reason, at) values (?, ?, ?, ?, ?, ?, ?, ?)", entries);
        jdbc.update("update stock_level set counted_at = ?", at(today.minusDays(1), 23));
    }

    private static Object at(LocalDate day, int hour) {
        return BusinessTime.db(day.atTime(hour, 0).atZone(BusinessTime.TIRANA).toInstant());
    }

    private static Object[] entry(Recipes.Book book, long branch, long ingredient, String kind, double quantity, UUID order, String reason, Object at) {
        return new Object[] {branch, ingredient, kind, quantity, book.ingredient(ingredient).value(quantity), order, reason, at};
    }

    private void expenses() {
        LocalDate today = time.today();
        for (int back = 0; back < 2; back++) {
            LocalDate from = today.withDayOfMonth(1).minusMonths(back);
            LocalDate to = from.plusMonths(1).minusDays(1);
            jdbc.update("""
                insert into expense (id, branch_id, category, amount, description, paid_from, from_day, to_day, staff_id, at)
                select gen_random_uuid(), b.id, x.category, (x.amount * (8 - b.id) / 11.0)::int, x.description, x.paid, ?, ?, (select id from staff where username = 'drita'), ?
                from branch b, (values ('WAGES', 520000, 'Pagat e muajit', 'BANK'), ('RENT', 140000, 'Qiraja e muajit', 'BANK'), ('ENERGY', 78000, 'Energjia elektrike', 'BANK')) x(category, amount, description, paid)""", from, to, at(from, 10));
        }
        jdbc.update("""
            insert into expense (id, branch_id, category, amount, description, paid_from, from_day, to_day, staff_id, at) select gen_random_uuid(), x.*, d.day, d.day, (select id from staff where username = 'mira'), d.day + interval '14 hours'
            from (values (1, 'REPAIR', 8400, 'Servis pllake, djathtas', 'BANK'), (1, 'SUPPLIES', 2600, 'Detergjentë dhe doreza', 'OWNER'), (2, 'FUEL', 3000, 'Naftë për gjeneratorin', 'BANK'), (3, 'SUPPLIES', 1900, 'Letra për arkën', 'BANK')) x(branch, category, amount, description, paid),
              (select cast(? as date) - g as day from generate_series(1, 29, 14) g) d""", today);
    }
}
