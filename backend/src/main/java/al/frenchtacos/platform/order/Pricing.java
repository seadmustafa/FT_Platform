package al.frenchtacos.platform.order;

import al.frenchtacos.platform.catalog.Catalog;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.order.OrderModel.ChosenOption;
import al.frenchtacos.platform.order.OrderModel.LineInput;
import al.frenchtacos.platform.order.OrderModel.PricedLine;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** Çmimi llogaritet gjithmonë në server nga menuja e filialit, kurrë nga shifra që dërgon pajisja. */
@Component
public class Pricing {
    private final Catalog catalog;

    public Pricing(Catalog catalog) {
        this.catalog = catalog;
    }

    public List<PricedLine> price(long branchId, List<LineInput> lines) {
        return price(catalog.menu(branchId), lines);
    }

    public static List<PricedLine> price(Catalog.Menu menu, List<LineInput> lines) {
        Map<Long, Catalog.Product> products = menu.products().stream().collect(Collectors.toMap(Catalog.Product::id, Function.identity()));
        Map<Long, Catalog.OptionGroup> groups = menu.optionGroups().stream().collect(Collectors.toMap(Catalog.OptionGroup::id, Function.identity()));
        return lines.stream().map(line -> price(products.get(line.productId()), groups, line)).toList();
    }

    private static PricedLine price(Catalog.Product product, Map<Long, Catalog.OptionGroup> groups, LineInput line) {
        if (product == null) throw ApiException.bad("product_not_on_menu", Map.of("productId", line.productId()));
        if (!product.available()) throw ApiException.bad("product_sold_out", Map.of("productId", product.id(), "name", product.name()));
        Set<Long> wanted = new HashSet<>(line.optionIds());
        if (wanted.size() != line.optionIds().size()) throw ApiException.bad("option_repeated", Map.of("name", product.name()));
        List<ChosenOption> chosen = new ArrayList<>();
        int unit = product.price();
        for (Catalog.GroupLink link : product.groups()) {
            Catalog.OptionGroup group = groups.get(link.groupId());
            int count = 0;
            for (Catalog.Option option : group.options()) {
                if (!wanted.remove(option.id())) continue;
                count++;
                unit += option.price();
                chosen.add(new ChosenOption(option.id(), group.code(), group.kind(), option.name(), option.price()));
            }
            if (count < link.min() || count > link.max()) {
                throw ApiException.bad("option_count", Map.of("name", product.name(), "group", group.name(), "min", link.min(), "max", link.max()));
            }
        }
        if (!wanted.isEmpty()) throw ApiException.bad("option_not_allowed", Map.of("name", product.name()));
        String note = line.note() == null || line.note().isBlank() ? null : line.note().trim();
        return new PricedLine(product.id(), product.name(), line.quantity(), unit, product.vatRate(), chosen, note);
    }
}
