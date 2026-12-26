package al.frenchtacos.platform.auth;

import static al.frenchtacos.platform.auth.Permission.*;

import java.util.EnumSet;
import java.util.Set;

/** Gjashtë role. Fshirja nga historiku nuk është leje, sepse nuk e ka askush. */
public enum Role {
    CASHIER(SELL, ACCEPT_ORDERS, REQUEST_CANCEL),
    KITCHEN(RUN_KITCHEN),
    MANAGER(SELL, ACCEPT_ORDERS, REQUEST_CANCEL, RUN_KITCHEN, APPROVE_CANCEL, VIEW_REVENUE, ADD_EXPENSES, SET_AVAILABILITY, MANAGE_STOCK, DISPATCH),
    OWNER(APPROVE_CANCEL, VIEW_REVENUE, ADD_EXPENSES, SET_AVAILABILITY, MANAGE_STOCK, DISPATCH),
    HQ(APPROVE_CANCEL, REQUEST_CANCEL, ACCEPT_ORDERS, SELL, RUN_KITCHEN, VIEW_REVENUE, ADD_EXPENSES, SET_AVAILABILITY, MANAGE_STOCK, ALL_BRANCHES, EDIT_CATALOG, MANAGE_STAFF, MANAGE_OFFERS, EDIT_SETTINGS, DISPATCH),
    /** Motoristët punojnë për të gjitha filialet, por nuk shohin xhiron ose porositë e asnjërit. */
    COURIER(DELIVER);

    public final Set<Permission> permissions;

    Role(Permission first, Permission... rest) {
        permissions = EnumSet.of(first, rest);
    }
}
