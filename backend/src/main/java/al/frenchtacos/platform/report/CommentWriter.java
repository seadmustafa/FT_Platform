package al.frenchtacos.platform.report;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.MessageCreateParams;
import java.time.Duration;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Kthen null kur nuk ka tekst për të treguar. */
interface CommentWriter {
    String write(String facts, String language);

    @Configuration
    class Config {
        @Bean
        CommentWriter commentWriter(@Value("${app.ai.key}") String key, @Value("${app.ai.model}") String model) {
            return key.isBlank() ? (facts, language) -> null : new Claude(AnthropicOkHttpClient.builder().apiKey(key).timeout(Duration.ofSeconds(40)).maxRetries(1).build(), model);
        }
    }

    record Claude(AnthropicClient client, String model) implements CommentWriter {
        private static final String RULES = """
            You write the "to discuss" note in the weekly sales report of a fast food chain in Tirana. The readers are the branch owner and manager, who already see the tables.

            Write two or three plain sentences: what stands out this week, and one concrete thing to check or try. Point at a cause only as a question, since the numbers do not show causes.
            Use only numbers that appear in the report, copied as they are written there. Do not calculate new ones, not even sums, differences or averages. Write amounts as "12.300 L".
            No heading, no list, no greeting, no praise.""";

        @Override
        public String write(String facts, String language) {
            var request = MessageCreateParams.builder();
            if (!model.contains("haiku")) request.addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01).fallbacksDefault();
            var response = client.beta().messages().create(request.model(model).maxTokens(4000L)
                .outputConfig(BetaOutputConfig.builder().effort(BetaOutputConfig.Effort.MEDIUM).build())
                .system(RULES).addUserMessage("<report>\n" + facts + "</report>\n\nWrite the note in " + language + ".").build());
            if (!BetaStopReason.END_TURN.equals(response.stopReason().orElse(null))) return null;
            String text = response.content().stream().flatMap(b -> b.text().stream()).map(b -> b.text()).collect(Collectors.joining()).trim();
            return text.isEmpty() || text.length() > 1200 ? null : text;
        }
    }
}
