package al.frenchtacos.platform.whatsapp;

import al.frenchtacos.platform.catalog.Catalog;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Zëvendësues i thjeshtë me fjalë kyçe, vetëm për profilin demo pa çelës të Claude. Kupton fjali të zakonshme si
 * "2 medium me doner dhe garlic, vij e marr vete te rruga e kavajes"; për gjithçka tjetër pyet ose e kalon te një person.
 */
class RuleInterpreter implements Interpreter {
    @Override
    public Answer interpret(Context c) {
        List<String> mine = c.turns().stream().filter(Turn::fromCustomer).map(t -> plain(t.text())).toList();
        String last = mine.getLast();
        // Mesazhet që nga porosia e fundit e shërbyer lexohen bashkë, që "me garlic" t'i shtohet asaj që u tha më parë.
        // Kur përmendet përsëri një produkt, porosia nis nga ai mesazh.
        Catalog.Menu menu = c.menus().values().iterator().next();
        int start = mine.size() - 1;
        while (start > 0 && items(menu, mine.get(start)).isEmpty()) start--;
        String all = String.join(" . ", mine.subList(start, mine.size()));
        String language = has(last, "hello|please|want|with|without|pickup") ? "en" : has(last, "ciao|vorrei|senza|grazie") ? "it" : "sq";
        if (has(last, "alergji|allergy|allergi|gluten|arra|kikirik")) return handoff(Reason.ALLERGY, language);
        if (has(last, "ankes|ftoht|vones|keq|complain|reclamo")) return handoff(Reason.COMPLAINT, language);
        if (has(last, "rimburs|lekt e mia|refund|rimborso")) return handoff(Reason.REFUND, language);
        if (has(last, "person|operator|njeri")) return handoff(Reason.ASKED, language);
        if (c.draft() != null && has(last, "^(po|ok|okej|dakord|yes|si|konfirmoj)\\b")) return new Answer(Intent.CONFIRM, null, language, "", null);
        if (c.draft() != null && has(last, "^(jo|anulo|no|cancel)\\b")) return new Answer(Intent.CANCEL, null, language, "", null);

        List<Item> items = items(menu, all);
        if (items.isEmpty()) return new Answer(Intent.CHAT, null, language, say(language, "Përshëndetje! Çfarë do të porosisësh? Për shembull: 1 medium me döner dhe garlic.", "Hello! What would you like? For example: 1 medium with doner and garlic.", "Ciao! Cosa vuoi ordinare? Per esempio: 1 medium con doner e garlic."), null);
        for (Item item : items) {
            Catalog.Product product = menu.products().stream().filter(p -> p.code().equals(item.product())).findFirst().orElseThrow();
            for (Catalog.GroupLink link : product.groups()) {
                Catalog.OptionGroup group = menu.optionGroups().stream().filter(g -> g.id() == link.groupId()).findFirst().orElseThrow();
                if (group.options().stream().filter(o -> item.options().contains(o.code())).count() < link.min()) {
                    String choices = group.options().stream().map(o -> o.name().getOrDefault(language, o.name().get("sq"))).reduce((a, b) -> a + ", " + b).orElse("");
                    String name = product.name().get("sq");
                    return new Answer(Intent.CHAT, null, language, say(language, "Për " + name + ", cilën do: " + choices + "?", "For " + name + ", which one: " + choices + "?", "Per " + name + ", quale: " + choices + "?"), null);
                }
            }
        }
        Matcher street = Pattern.compile("(?:shtepi|dergo|sill|deliver)[^.]*?\\b(rr\\.? |rruga )([a-z ]{3,40})").matcher(all);
        boolean delivery = has(all, "shtepi|dergo|ma sill|deliver");
        if (delivery && !street.find()) return new Answer(Intent.CHAT, null, language, say(language, "Në cilën rrugë ta sjellim, dhe çfarë ka afër?", "Which street should we deliver to, and what is nearby?", "In quale via lo portiamo, e cosa c'è vicino?"), null);
        String branch = c.branches().stream().filter(b -> all.contains(plain(b.name()).replaceFirst("^rr\\. (e )?", ""))).map(b -> b.code()).findFirst().orElse(c.branch() == null ? null : c.branch().code());
        if (branch == null) {
            String names = c.branches().stream().map(b -> b.name()).reduce((a, b) -> a + ", " + b).orElse("");
            return new Answer(Intent.CHAT, null, language, say(language, "Cili filial të vjen më afër: " + names + "?", "Which branch is closest to you: " + names + "?", "Quale filiale ti è più vicina: " + names + "?"), null);
        }
        Matcher minutes = Pattern.compile("(\\d{2,3}) ?min").matcher(all);
        return new Answer(Intent.PROPOSE, null, language, "", new Wish(branch, delivery, items, delivery ? "Rr. " + capital(street.group(2).trim()) : null, null, null, null, null, minutes.find() ? Integer.parseInt(minutes.group(1)) : 0));
    }

    private static List<Item> items(Catalog.Menu menu, String text) {
        List<Item> items = new ArrayList<>();
        String rest = text;
        List<Catalog.Product> longest = menu.products().stream().filter(p -> !p.code().startsWith("sauce-")).sorted(Comparator.comparingInt((Catalog.Product p) -> p.name().get("sq").length()).reversed()).toList();
        for (Catalog.Product p : longest) {
            Matcher m = Pattern.compile("(?:\\b(\\d{1,2}|nje|dy|tre) (?:x |tacos |tako )?)?\\b" + Pattern.quote(plain(p.name().get("sq"))) + "\\b").matcher(rest);
            // Një pije e përmendur pas një menuje është pija e saj, jo produkt më vete.
            if (!m.find() || p.art().equals("cup") && items.stream().anyMatch(i -> i.product().endsWith("-menu"))) continue;
            int quantity = m.group(1) == null || m.group(1).equals("nje") ? 1 : m.group(1).equals("dy") ? 2 : m.group(1).equals("tre") ? 3 : Integer.parseInt(m.group(1));
            List<String> options = new ArrayList<>();
            for (Catalog.GroupLink link : p.groups()) {
                Catalog.OptionGroup group = menu.optionGroups().stream().filter(g -> g.id() == link.groupId()).findFirst().orElseThrow();
                group.options().stream().filter(o -> text.contains(group.kind().equals("CHOICE") ? firstWord(o) : plain(o.name().get("sq")))).limit(link.max()).forEach(o -> options.add(o.code()));
            }
            items.add(new Item(p.code(), Math.clamp(quantity, 1, 20), options, null));
            rest = rest.replace(m.group(), " ");
        }
        return items;
    }

    private static String firstWord(Catalog.Option option) {
        return plain(option.name().get("sq")).split(" ")[0];
    }

    private static Answer handoff(Reason reason, String language) {
        return new Answer(Intent.HANDOFF, reason, language, "", null);
    }

    private static boolean has(String text, String regex) {
        return Pattern.compile(regex).matcher(text).find();
    }

    private static String say(String language, String sq, String en, String it) {
        return language.equals("en") ? en : language.equals("it") ? it : sq;
    }

    private static String capital(String text) {
        StringBuilder s = new StringBuilder();
        for (String word : text.split(" ")) if (!word.isBlank()) s.append(Character.toUpperCase(word.charAt(0))).append(word.substring(1)).append(' ');
        return s.toString().trim();
    }

    static String plain(String text) {
        return Normalizer.normalize(text.toLowerCase(), Normalizer.Form.NFD).replaceAll("\\p{M}", "").replaceAll("\\s+", " ").trim();
    }
}
