package al.frenchtacos.platform.common;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.context.support.ReloadableResourceBundleMessageSource;
import org.springframework.stereotype.Component;

/**
 * Tekstet që dërgon vetë serveri te klienti (SMS, njoftime, WhatsApp). Shqipja është customer.properties;
 * një gjuhë e re është një skedar customer_xx.properties dhe një kod te LOCALES.
 */
@Component
public class Texts {
    public static final List<String> LOCALES = List.of("sq", "en", "it");
    private final ReloadableResourceBundleMessageSource source = new ReloadableResourceBundleMessageSource();

    public Texts() {
        source.setBasename("classpath:messages/customer");
        source.setDefaultEncoding("UTF-8");
        source.setFallbackToSystemLocale(false);
        source.setAlwaysUseMessageFormat(true);
    }

    public String get(String locale, String key, Object... args) {
        return source.getMessage(key, args, Locale.of(supported(locale)));
    }

    public Map<String, String> all(java.util.function.Function<String, String> perLocale) {
        Map<String, String> result = new LinkedHashMap<>();
        for (String locale : LOCALES) result.put(locale, perLocale.apply(locale));
        return result;
    }

    public static String supported(String locale) {
        return locale != null && LOCALES.contains(locale) ? locale : "sq";
    }

    /** 1290 -> 1.290 */
    public static String lek(int amount) {
        return String.format(Locale.ITALY, "%,d", amount);
    }
}
