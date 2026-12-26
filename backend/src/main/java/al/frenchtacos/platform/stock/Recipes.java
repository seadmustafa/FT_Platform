package al.frenchtacos.platform.stock;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.Json;
import al.frenchtacos.platform.common.Rows;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Përbërësit, kostot dhe recetat. Një recetë nuk ndryshohet: ruhet një version i ri dhe shitjet e vjetra mbajnë koston e tyre. */
@Service
public class Recipes {
    private final JdbcClient db;
    private final Json json;
    private final Audit audit;

    Recipes(JdbcClient db, Json json, Audit audit) {
        this.db = db;
        this.json = json;
        this.audit = audit;
    }

    public enum Unit {
        G(1000), ML(1000), PCS(1);

        /** Sa njësi bazë ka njësia me të cilën jepet kostoja (kg, litër, copë). */
        public final int per;

        Unit(int per) {
            this.per = per;
        }
    }

    /** "cost" është lekë pa TVSH për kg, litër ose copë; "lastPrice" është çmimi i faturës së fundit nga furnitori. */
    public record Ingredient(long id, String code, Map<String, String> name, Unit unit, double pack, boolean daily, boolean active, Double cost, Double lastPrice) {
        public double value(double quantity) {
            return cost == null ? 0 : quantity * cost / unit.per;
        }
    }
    public record Line(Long ingredientId, Long componentId, @DecimalMin("0.001") @DecimalMax("100000") double quantity) {}
    public record Recipe(long id, Long productId, Long optionId, int version, double portion, List<Line> lines, Map<String, String> steps, String note, String by, Instant at) {}
    record Option(long id, long groupId, String kind, Map<String, String> name) {}
    record Link(long productId, long groupId, int min) {}

    /** Sasitë e një rreshti të shitur. "complete" është false kur mungon një recetë ose një kosto. */
    public record Usage(Map<Long, Double> quantities, boolean complete) {}

    /** Të gjitha recetat e fundit, të lexuara njëherësh. */
    public final class Book {
        final Map<Long, Ingredient> ingredients;
        final Map<Long, Recipe> products = new HashMap<>();
        final Map<Long, Recipe> options = new HashMap<>();
        final Map<Long, Option> choices;
        final Map<Long, List<Link>> links;

        Book() {
            ingredients = ingredients().stream().collect(Collectors.toMap(Ingredient::id, i -> i));
            for (Recipe r : latest()) {
                if (r.productId != null) products.put(r.productId, r);
                else options.put(r.optionId, r);
            }
            choices = db.sql("select i.id, i.group_id, g.kind, i.name from option_item i join option_group g on g.id = i.group_id")
                .query((rs, i) -> new Option(rs.getLong("id"), rs.getLong("group_id"), rs.getString("kind"), json.text(rs, "name"))).list().stream().collect(Collectors.toMap(Option::id, o -> o));
            links = db.sql("select product_id, group_id, min_choices as min from product_option_group").query(Link.class).list().stream().collect(Collectors.groupingBy(Link::productId));
        }

        public Usage usage(long productId, List<Long> optionIds, int quantity) {
            Map<Long, Double> used = new TreeMap<>();
            Recipe recipe = products.get(productId);
            boolean complete = recipe != null && !recipe.lines.isEmpty() && add(used, recipe, 1, true);
            double portion = recipe == null ? 1 : recipe.portion;
            // "Pa patate" heq gjithë përbërësin nga receta bazë, para se të shtohen zgjedhjet.
            for (Long id : optionIds) if (kind(id).equals("REMOVE") && options.containsKey(id)) options.get(id).lines.forEach(l -> used.remove(l.ingredientId));
            for (Long id : optionIds) {
                String kind = kind(id);
                if (kind.equals("REMOVE")) continue;
                Recipe option = options.get(id);
                complete = option != null && add(used, option, kind.equals("CHOICE") ? portion : 1, false) && complete;
            }
            used.replaceAll((id, q) -> q * quantity);
            return new Usage(used, complete);
        }

        public Ingredient ingredient(long id) {
            return ingredients.get(id);
        }

        private String kind(Long optionId) {
            Option option = choices.get(optionId);
            return option == null ? "EXTRA" : option.kind;
        }

        private boolean add(Map<Long, Double> used, Recipe recipe, double times, boolean components) {
            boolean complete = true;
            for (Line line : recipe.lines) {
                if (line.ingredientId != null) {
                    used.merge(line.ingredientId, line.quantity * times, Double::sum);
                    complete &= ingredients.get(line.ingredientId).cost != null;
                } else {
                    Recipe part = products.get(line.componentId);
                    complete &= components && part != null && add(used, part, times * line.quantity, false);
                }
            }
            return complete;
        }

        public double cost(Usage usage) {
            return usage.quantities.entrySet().stream().mapToDouble(e -> ingredients.get(e.getKey()).value(e.getValue())).sum();
        }

        /** Rreshtat e kostos për një produkt të zakonshëm: receta bazë dhe mesatarja e zgjedhjeve të detyrueshme. */
        List<CostRow> rows(long productId) {
            Recipe recipe = products.get(productId);
            if (recipe == null) return List.of();
            List<CostRow> rows = new ArrayList<>();
            for (Line line : recipe.lines) {
                if (line.ingredientId != null) {
                    Ingredient i = ingredients.get(line.ingredientId);
                    rows.add(new CostRow("INGREDIENT", i.id, i.name, line.quantity, i.unit, i.cost == null ? null : i.value(line.quantity), 0));
                } else {
                    Usage usage = usage(line.componentId, List.of(), 1);
                    rows.add(new CostRow("COMPONENT", line.componentId, productNames().get(line.componentId), line.quantity, null, usage.complete ? cost(usage) * line.quantity : null, 0));
                }
            }
            for (Link link : links.getOrDefault(productId, List.of())) {
                List<Option> of = choices.values().stream().filter(o -> o.groupId == link.groupId).toList();
                if (link.min == 0 || of.isEmpty() || !of.getFirst().kind.equals("CHOICE")) continue;
                double sum = 0;
                boolean known = true;
                for (Option o : of) {
                    Recipe r = options.get(o.id);
                    Map<Long, Double> used = new TreeMap<>();
                    known &= r != null && add(used, r, recipe.portion, false);
                    sum += cost(new Usage(used, known));
                }
                rows.add(new CostRow("CHOICE", link.groupId, groupNames().get(link.groupId), link.min, null, known ? sum / of.size() * link.min : null, of.size()));
            }
            return rows;
        }

        private Map<Long, Map<String, String>> names;
        private Map<Long, Map<String, String>> groups;

        Map<Long, Map<String, String>> productNames() {
            if (names == null) names = names("product");
            return names;
        }

        Map<Long, Map<String, String>> groupNames() {
            if (groups == null) groups = names("option_group");
            return groups;
        }

        private Map<Long, Map<String, String>> names(String table) {
            Map<Long, Map<String, String>> result = new HashMap<>();
            db.sql("select id, name from " + table).query(rs -> {
                result.put(rs.getLong("id"), json.text(rs, "name"));
            });
            return result;
        }
    }

    public Book book() {
        return new Book();
    }

    /** "choices" është numri i zgjedhjeve që janë mesatarizuar; 0 për rreshtat e tjerë. */
    public record CostRow(String kind, long id, Map<String, String> name, double quantity, Unit unit, Double cost, int choices) {}
    public record ProductCost(long productId, Map<String, String> name, String category, String art, Integer price, double vatRate, Integer version, Double cost) {}
    public record ProductRecipe(ProductCost product, List<CostRow> rows, Recipe recipe, List<Recipe> versions) {}
    public record OptionRecipe(long optionId, String group, String kind, Map<String, String> name, Recipe recipe, Double cost) {}

    public List<ProductCost> costs() {
        return costs(book(), null);
    }

    private List<ProductCost> costs(Book book, Long only) {
        return db.sql("select p.*, price_at(p.id, null, now()) as price, c.code as category from product p join category c on c.id = p.category_id where p.active and (cast(:only as bigint) is null or p.id = :only) order by p.position, p.id").param("only", only).query((rs, i) -> {
            long id = rs.getLong("id");
            List<CostRow> rows = book.rows(id);
            Double cost = rows.isEmpty() || rows.stream().anyMatch(r -> r.cost == null) ? null : rows.stream().mapToDouble(CostRow::cost).sum();
            Recipe recipe = book.products.get(id);
            return new ProductCost(id, json.text(rs, "name"), rs.getString("category"), rs.getString("art"), Rows.integer(rs, "price"), rs.getDouble("vat_rate"), recipe == null ? null : recipe.version, cost);
        }).list();
    }

    public ProductRecipe product(long productId) {
        Book book = book();
        ProductCost product = costs(book, productId).stream().findFirst().orElseThrow(ApiException::notFound);
        return new ProductRecipe(product, book.rows(productId), book.products.get(productId), read("where r.product_id = ? order by r.version desc", productId));
    }

    public List<OptionRecipe> options() {
        Book book = book();
        return book.choices.values().stream().sorted(java.util.Comparator.comparingLong(Option::id)).map(o -> {
            Recipe r = book.options.get(o.id);
            Map<Long, Double> used = new TreeMap<>();
            boolean known = r != null && book.add(used, r, 1, false);
            return new OptionRecipe(o.id, book.groupNames().get(o.groupId).get("sq"), o.kind, o.name, r, known && !o.kind.equals("REMOVE") ? book.cost(new Usage(used, true)) : null);
        }).toList();
    }

    public record SaveRecipe(@DecimalMin("0.1") @DecimalMax("10") double portion, @NotNull @Size(max = 40) List<@Valid Line> lines, Map<String, @Size(max = 4000) String> steps, @Size(max = 300) String note) {}

    @Transactional
    public void save(boolean option, long id, SaveRecipe in, StaffUser by) {
        String column = option ? "option_id" : "product_id";
        Map<String, String> name = db.sql("select name from " + (option ? "option_item" : "product") + " where id = ? for update").param(id).query((rs, i) -> json.text(rs, "name")).optional().orElseThrow(ApiException::notFound);
        Set<Long> seen = new HashSet<>();
        for (Line line : in.lines) {
            boolean component = line.componentId != null;
            if (component == (line.ingredientId != null) || !seen.add(component ? -line.componentId : line.ingredientId)) throw ApiException.bad("invalid_fields");
            // Vetëm një shkallë: një përbërës menuje nuk përbëhet vetë nga produkte të tjera.
            if (component && (option || line.componentId == id || hasComponents(line.componentId))) throw ApiException.bad("recipe_too_deep");
        }
        if (!option && in.lines.stream().anyMatch(l -> l.componentId != null)
            && db.sql("select exists (select 1 from recipe_line l join recipe r on r.id = l.recipe_id where l.component_id = ? and r.version = (select max(version) from recipe x where x.product_id = r.product_id))").param(id).query(Boolean.class).single()) {
            throw ApiException.bad("recipe_too_deep");
        }
        int version = db.sql("select coalesce(max(version), 0) + 1 from recipe where " + column + " = ?").param(id).query(Integer.class).single();
        long recipe = db.sql("insert into recipe (" + column + ", version, portion, steps, note, created_by) values (?, ?, ?, cast(? as jsonb), ?, ?) returning id")
            .params(id, version, in.portion, json.write(in.steps), in.note, by.id()).query(Long.class).single();
        int position = 1;
        for (Line line : in.lines) {
            db.sql("insert into recipe_line (recipe_id, position, ingredient_id, component_id, quantity) values (?, ?, ?, ?, ?)").params(recipe, position++, line.ingredientId, line.componentId, line.quantity).update();
        }
        audit.record("recipe.saved", name.get("sq"), null, by.id(), null, null, Map.of("version", version));
    }

    private boolean hasComponents(long productId) {
        return latest().stream().anyMatch(r -> r.productId != null && r.productId == productId && r.lines.stream().anyMatch(l -> l.componentId != null));
    }

    private List<Recipe> latest() {
        return read("where r.version = (select max(version) from recipe x where x.product_id is not distinct from r.product_id and x.option_id is not distinct from r.option_id)");
    }

    private List<Recipe> read(String where, Object... params) {
        record Row(long recipeId, Line line) {}
        Map<Long, List<Row>> lines = db.sql("select l.* from recipe_line l join recipe r on r.id = l.recipe_id " + where.replaceFirst(" order by.*", "") + " order by l.recipe_id, l.position").params(params)
            .query((rs, i) -> new Row(rs.getLong("recipe_id"), new Line(Rows.id(rs, "ingredient_id"), Rows.id(rs, "component_id"), rs.getDouble("quantity")))).list().stream().collect(Collectors.groupingBy(Row::recipeId));
        return db.sql("select r.*, s.display_name from recipe r left join staff s on s.id = r.created_by " + where).params(params)
            .query((rs, i) -> new Recipe(rs.getLong("id"), Rows.id(rs, "product_id"), Rows.id(rs, "option_id"), rs.getInt("version"), rs.getDouble("portion"),
                lines.getOrDefault(rs.getLong("id"), List.of()).stream().map(Row::line).toList(), json.text(rs, "steps"), rs.getString("note"), rs.getString("display_name"), Rows.instant(rs, "created_at"))).list();
    }

    // ---------- përbërësit ----------

    public List<Ingredient> ingredients() {
        return db.sql("""
                select i.*, (select cost from ingredient_cost c where c.ingredient_id = i.id and c.valid_from <= now() order by valid_from desc, id desc limit 1) as cost,
                  (select l.price from delivery_line l join delivery_note n on n.id = l.delivery_id where l.ingredient_id = i.id order by n.at desc limit 1) as last_price
                from ingredient i order by i.daily desc, i.name->>'sq'""")
            .query((rs, i) -> new Ingredient(rs.getLong("id"), rs.getString("code"), json.text(rs, "name"), Unit.valueOf(rs.getString("unit")), rs.getDouble("pack"), rs.getBoolean("daily"), rs.getBoolean("active"),
                rs.getObject("cost") == null ? null : rs.getDouble("cost"), rs.getObject("last_price") == null ? null : rs.getDouble("last_price"))).list();
    }

    public record SaveIngredient(@NotNull @Size(min = 1, max = 3) Map<String, @Size(max = 80) String> name, @NotNull Unit unit, @DecimalMin("0.001") @DecimalMax("1000000") double pack, boolean daily, boolean active,
                                 @DecimalMin("0") @DecimalMax("1000000") Double cost) {}

    @Transactional
    public long saveIngredient(Long id, SaveIngredient in, StaffUser by) {
        if (in.name.getOrDefault("sq", "").isBlank()) throw ApiException.bad("invalid_fields");
        Double before = null;
        if (id == null) {
            id = db.sql("insert into ingredient (code, name, unit, pack, daily, active) values (?, cast(? as jsonb), ?, ?, ?, ?) returning id")
                .params("i-" + java.util.UUID.randomUUID().toString().substring(0, 8), json.write(in.name), in.unit.name(), in.pack, in.daily, in.active).query(Long.class).single();
        } else {
            long key = id;
            Ingredient old = ingredients().stream().filter(i -> i.id == key).findFirst().orElseThrow(ApiException::notFound);
            // Njësia nuk ndryshon, sepse lëvizjet e vjetra janë shkruar me të.
            if (old.unit != in.unit) throw ApiException.bad("unit_fixed");
            before = old.cost;
            db.sql("update ingredient set name = cast(? as jsonb), pack = ?, daily = ?, active = ? where id = ?").params(json.write(in.name), in.pack, in.daily, in.active, id).update();
        }
        if (in.cost != null && !in.cost.equals(before)) {
            db.sql("insert into ingredient_cost (ingredient_id, cost, changed_by, valid_from) values (?, ?, ?, clock_timestamp())").params(id, in.cost, by.id()).update();
            audit.record("ingredient.cost", in.name.get("sq"), null, by.id(), null, before == null ? null : Map.of("cost", before), Map.of("cost", in.cost));
        }
        return id;
    }
}
