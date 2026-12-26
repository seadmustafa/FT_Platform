package al.frenchtacos.platform.branch;

import al.frenchtacos.platform.auth.StaffUser;
import al.frenchtacos.platform.common.Audit;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.Settings;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class BranchController {
    private final Branches branches;
    private final JdbcClient db;
    private final Audit audit;
    private final Settings settings;

    BranchController(Branches branches, JdbcClient db, Audit audit, Settings settings) {
        this.branches = branches;
        this.db = db;
        this.audit = audit;
        this.settings = settings;
    }

    record Entity(long id, String name, String nipt) {}
    record HoursInput(@Min(1) @Max(7) int weekday, @NotNull LocalTime opens, @NotNull LocalTime closes) {}
    record BranchInput(@NotBlank String name, @NotNull String address, @NotNull String phone, Double lat, Double lng, boolean onlineOrdering,
                       boolean active, long legalEntityId, @NotNull List<@Valid HoursInput> hours) {}
    record EntityInput(@NotBlank String name, @jakarta.validation.constraints.Pattern(regexp = "[A-Z]\\d{8}[A-Z]") String nipt) {}
    record SettingInput(@NotNull Object value) {}

    @GetMapping("/branches")
    List<Branches.Branch> list(@AuthenticationPrincipal StaffUser user) {
        return branches.all().stream().filter(b -> user.sees(b.id())).toList();
    }

    @PutMapping("/branches/{id}")
    @PreAuthorize("hasAuthority('EDIT_SETTINGS')")
    @Transactional
    public Branches.Branch update(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody BranchInput body) {
        Branches.Branch before = branches.get(id);
        db.sql("update branch set name = ?, address = ?, phone = ?, lat = ?, lng = ?, online_ordering = ?, active = ?, legal_entity_id = ? where id = ?")
            .params(body.name, body.address, body.phone, body.lat, body.lng, body.onlineOrdering, body.active, body.legalEntityId, id).update();
        db.sql("delete from branch_hours where branch_id = ?").param(id).update();
        for (HoursInput h : body.hours) {
            db.sql("insert into branch_hours (branch_id, weekday, opens, closes) values (?, ?, ?, ?)").params(id, h.weekday, h.opens, h.closes).update();
        }
        Branches.Branch after = branches.get(id);
        audit.record("branch.updated", after.name(), id, user.id(), null, summary(before), summary(after));
        return after;
    }

    private static Map<String, Object> summary(Branches.Branch b) {
        return Map.of("name", b.name(), "address", b.address(), "active", b.active(), "onlineOrdering", b.onlineOrdering(), "legalEntityId", b.legalEntityId());
    }

    @GetMapping("/legal-entities")
    @PreAuthorize("hasAuthority('EDIT_SETTINGS')")
    List<Entity> entities() {
        return db.sql("select * from legal_entity order by id").query(Entity.class).list();
    }

    @PostMapping("/legal-entities")
    @PreAuthorize("hasAuthority('EDIT_SETTINGS')")
    @Transactional
    public Entity createEntity(@AuthenticationPrincipal StaffUser user, @Valid @RequestBody EntityInput body) {
        Entity created = db.sql("insert into legal_entity (name, nipt) values (?, ?) returning *").params(body.name, body.nipt).query(Entity.class).single();
        audit.record("entity.created", body.name, null, user.id(), null, null, body.nipt == null ? Map.of() : Map.of("nipt", body.nipt));
        return created;
    }

    @PutMapping("/legal-entities/{id}")
    @PreAuthorize("hasAuthority('EDIT_SETTINGS')")
    @Transactional
    public Entity updateEntity(@AuthenticationPrincipal StaffUser user, @PathVariable long id, @Valid @RequestBody EntityInput body) {
        Entity saved = db.sql("update legal_entity set name = ?, nipt = ? where id = ? returning *").params(body.name, body.nipt, id)
            .query(Entity.class).optional().orElseThrow(ApiException::notFound);
        audit.record("entity.updated", body.name, null, user.id(), null, null, body.nipt == null ? Map.of() : Map.of("nipt", body.nipt));
        return saved;
    }

    @GetMapping("/settings")
    Map<String, Object> settings() {
        return settings.all();
    }

    @PutMapping("/settings/{key}")
    @PreAuthorize("hasAuthority('EDIT_SETTINGS')")
    @Transactional
    public Map<String, Object> setting(@AuthenticationPrincipal StaffUser user, @PathVariable String key, @Valid @RequestBody SettingInput body) {
        Object before = settings.update(key, body.value);
        audit.record("setting.updated", key, null, user.id(), null, Map.of("value", before), Map.of("value", body.value));
        return settings.all();
    }
}
