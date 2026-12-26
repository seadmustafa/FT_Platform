package al.frenchtacos.platform.whatsapp;

import al.frenchtacos.platform.branch.Branches;
import al.frenchtacos.platform.catalog.Catalog;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Kupton bisedën dhe thotë çfarë do klienti. Nuk llogarit çmime dhe nuk krijon porosi: këto i bën serveri. */
interface Interpreter {
    enum Intent { CHAT, PROPOSE, CONFIRM, CANCEL, HANDOFF }
    enum Reason { ASKED, ALLERGY, COMPLAINT, REFUND, UNCLEAR }

    record Item(String product, int quantity, List<String> options, String note) {}
    record Wish(String branch, boolean delivery, List<Item> items, String street, String entrance, String floor, String apartment, String landmark, int inMinutes) {}
    record Answer(Intent intent, Reason reason, String language, String reply, Wish order) {}

    record Turn(boolean fromCustomer, String text) {}
    record Context(List<Turn> turns, String customerName, Branches.Branch branch, String draft, List<Branches.Branch> branches, Map<Long, Catalog.Menu> menus, Instant now, String problem) {}

    Answer interpret(Context context);
}
