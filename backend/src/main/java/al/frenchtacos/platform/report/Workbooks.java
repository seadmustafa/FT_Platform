package al.frenchtacos.platform.report;

import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.finance.Expenses;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;
import org.springframework.stereotype.Component;

/** Raporti si skedar Excel, me titujt në gjuhën e personit. */
@Component
class Workbooks {
    private final Texts texts;

    Workbooks(Texts texts) {
        this.texts = texts;
    }

    byte[] report(Reports.Report r, Reports.Profit p, List<Expenses.Expense> expenses, String locale) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (Workbook book = new Workbook(out, "French Tacos", "1.0")) {
            Worksheet summary = sheet(book, locale, "summary", 34, 16);
            row(summary, 0, t(locale, "period"), r.from() + " / " + r.to());
            row(summary, 1, t(locale, "revenue"), r.revenue());
            row(summary, 2, t(locale, "orders"), r.orders());
            row(summary, 3, t(locale, "previous"), r.previousRevenue());
            row(summary, 4, t(locale, "cancelled"), r.cancelled());
            row(summary, 6, t(locale, "net"), p.net());
            int line = 7;
            if (p.invoices() != 0) row(summary, line++, t(locale, "invoices"), p.invoices());
            for (Reports.Cost c : p.costs()) row(summary, line++, t(locale, "cost." + c.key()), -c.amount());
            row(summary, line, t(locale, "left"), p.left());
            summary.range(line, 0, line, 1).style().bold().set();

            Worksheet days = sheet(book, locale, "days", 14, 14, 12, 18);
            head(days, locale, "day", "revenue", "orders", "previous");
            for (int i = 0; i < r.days().size(); i++) row(days, i + 1, r.days().get(i).day(), r.days().get(i).revenue(), r.days().get(i).orders(), r.days().get(i).previous());

            Worksheet branches = sheet(book, locale, "branches", 26, 14, 12, 18);
            head(branches, locale, "branch", "revenue", "orders", "previous");
            for (int i = 0; i < r.branches().size(); i++) row(branches, i + 1, r.branches().get(i).name(), r.branches().get(i).revenue(), r.branches().get(i).orders(), r.branches().get(i).previous());

            Worksheet products = sheet(book, locale, "products", 30, 10, 14, 16, 16, 12);
            head(products, locale, "product", "pieces", "revenue", "net", "ingredients", "margin");
            int n = 1;
            for (Reports.ProductRow x : r.products()) {
                row(products, n, x.name().getOrDefault(locale, x.name().get("sq")), x.pieces(), x.revenue(), Math.round(x.net()));
                if (x.cost() != null && x.net() > 0) {
                    products.value(n, 4, Math.round(x.cost()));
                    products.value(n, 5, 1 - x.cost() / x.net());
                    products.style(n, 4).format("#,##0").set();
                    products.style(n, 5).format("0%").set();
                }
                n++;
            }

            Worksheet spent = sheet(book, locale, "expenses", 14, 22, 20, 40, 14, 14);
            head(spent, locale, "day", "branch", "category", "description", "paidFrom", "amount");
            n = 1;
            for (Expenses.Expense e : expenses) {
                if (e.voidedAt() == null) row(spent, n++, e.fromDay(), e.branch(), t(locale, "cost." + e.category()), e.description(), t(locale, "paid." + e.paidFrom()), e.amount());
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }

    private String t(String locale, String key) {
        return texts.get(locale, "report." + key);
    }

    private Worksheet sheet(Workbook book, String locale, String name, int... widths) {
        Worksheet sheet = book.newWorksheet(t(locale, name));
        for (int i = 0; i < widths.length; i++) sheet.width(i, widths[i]);
        return sheet;
    }

    private void head(Worksheet sheet, String locale, String... keys) {
        for (int i = 0; i < keys.length; i++) sheet.value(0, i, t(locale, keys[i]));
        sheet.range(0, 0, 0, keys.length - 1).style().bold().set();
        sheet.freezePane(0, 1);
    }

    private void row(Worksheet sheet, int row, Object... values) {
        for (int i = 0; i < values.length; i++) {
            switch (values[i]) {
                case Number n -> {
                    sheet.value(row, i, n);
                    sheet.style(row, i).format("#,##0").set();
                }
                case java.time.LocalDate d -> {
                    sheet.value(row, i, d);
                    sheet.style(row, i).format("yyyy-mm-dd").set();
                }
                default -> sheet.value(row, i, String.valueOf(values[i]));
            }
        }
    }
}
