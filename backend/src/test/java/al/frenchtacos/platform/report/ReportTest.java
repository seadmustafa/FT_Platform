package al.frenchtacos.platform.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import al.frenchtacos.platform.IntegrationTest;
import al.frenchtacos.platform.auth.Role;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.JsonNode;

class ReportTest extends IntegrationTest {
    @MockitoBean CommentWriter writer;

    /** Një shitje në një ditë të kaluar. Data vendoset me insert, sepse porosia nuk ndryshohet më pas. */
    private void sold(long branch, LocalDate day, int total) {
        db.sql("insert into orders (id, branch_id, number, business_day, channel, fulfilment, status, subtotal, total, created_at) values (gen_random_uuid(), ?, 5, ?, 'COUNTER', 'PICKUP', 'COMPLETED', ?, ?, (cast(? as date) + time '14:00') at time zone 'Europe/Tirane')")
            .params(branch, day, total, total, day).update();
    }

    @Test
    void aFinishedWeekIsComparedWithTheWholeWeekBefore() {
        long branch = newBranch();
        Actor manager = actor(Role.MANAGER, branch);
        LocalDate monday = LocalDate.now().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(3);
        sold(branch, monday, 1000);
        sold(branch, monday.plusDays(5), 3000);
        sold(branch, monday.minusDays(2), 2500);
        JsonNode report = get("/api/reports/period?period=WEEK&day=" + monday.plusDays(3), manager.token()).body();
        assertThat(report.path("from").asString()).isEqualTo(monday.toString());
        assertThat(report.path("revenue").asInt()).isEqualTo(4000);
        assertThat(report.path("previousRevenue").asInt()).isEqualTo(2500);
        assertThat(report.path("days").size()).isEqualTo(7);
        assertThat(report.path("days").path(5).path("previous").asInt()).isEqualTo(2500);
        assertThat(report.path("branches").size()).isEqualTo(1);
        assertThat(get("/api/reports/period?branchId=1", manager.token()).status()).isEqualTo(403);
        assertThat(get("/api/reports/period?period=DAY&day=" + LocalDate.now().plusDays(3), manager.token()).code()).isEqualTo("invalid_dates");
        assertThat(get("/api/reports/excel?period=MONTH", manager.token()).status()).isEqualTo(200);
    }

    @Test
    void theCommentIsKeptOnlyWhenItsNumbersAreInTheReport() {
        long branch = newBranch();
        Actor manager = actor(Role.MANAGER, branch);
        LocalDate monday = LocalDate.now().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(2);
        sold(branch, monday, 12_300);
        String path = "/api/reports/comment?locale=en&day=" + monday;
        when(writer.write(anyString(), eq("English"))).thenReturn("Revenue was 99.999 L.").thenReturn("Monday brought 12.300 L. Is the rest of the week staffed?");
        assertThat(get(path, manager.token()).body().path("text").isMissingNode()).isTrue();
        assertThat(get(path, manager.token()).body().path("text").asString()).startsWith("Monday");
        assertThat(get(path, manager.token()).body().path("text").asString()).startsWith("Monday");
        verify(writer, times(2)).write(any(), any());
        // Java që vazhdon nuk komentohet.
        assertThat(get("/api/reports/comment?day=" + LocalDate.now(), manager.token()).body()).isEmpty();
    }

    @Test
    void cancellationsAreShownAgainstTheNetworkWithoutItsFigures() {
        long branch = newBranch();
        Actor manager = actor(Role.MANAGER, branch);
        String id = order(manager.token(), branch, "COUNTER", product("fries-s"), 1).body().path("id").asString();
        order(manager.token(), branch, "COUNTER", product("fries-s"), 1);
        post("/api/orders/" + id + "/cancel", manager.token(), Map.of("reason", "WRONG_ORDER", "foodFate", "DISCARDED", "approverId", manager.id(), "approverPin", manager.pin()));
        JsonNode body = get("/api/branches/" + branch + "/cancellations", manager.token()).body();
        assertThat(body.path("share").asDouble()).isEqualTo(0.5);
        assertThat(body.path("people").path(0).path("selfApproved").asInt()).isEqualTo(1);
        assertThat(body.path("networkShare").asDouble()).isBetween(0.0, 1.0);
        assertThat(get("/api/branches/1/cancellations", manager.token()).status()).isEqualTo(403);
    }
}
