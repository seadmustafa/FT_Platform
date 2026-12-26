package al.frenchtacos.platform.fiscal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class TestFiscalProviderTest {
    @Test
    void theTillComputesTheSameCode() {
        // E njëjta shifër kontrollohet te packages/shared/src/shared.test.ts.
        assertThat(new TestFiscalProvider("test").nslf("L00000000X", Instant.ofEpochSecond(1_800_000_000), "KAV-1", 12, 1890)).isEqualTo("TEST-136FC59332CF62B296B348850E2CBB4F");
    }

    @Test
    void realModeDoesNotStartWithoutACertifiedProvider() {
        assertThatThrownBy(() -> new TestFiscalProvider("live")).isInstanceOf(IllegalStateException.class);
    }
}
