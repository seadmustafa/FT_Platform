package al.frenchtacos.platform.whatsapp;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

@Configuration
class WhatsAppConfig {
    /** Me çelës: Claude. Pa çelës: rregulla të thjeshta në demo, dhe në punë reale çdo bisedë e merr stafi. */
    @Bean
    Interpreter interpreter(@Value("${app.ai.key}") String key, @Value("${app.ai.model}") String model, Environment environment) {
        if (!key.isBlank()) return new ClaudeInterpreter(key, model);
        if (environment.acceptsProfiles(Profiles.of("demo"))) return new RuleInterpreter();
        return context -> null;
    }
}
