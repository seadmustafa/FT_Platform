package al.frenchtacos.platform.fiscal;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Vetëm për provë: asgjë nuk i dërgohet administratës dhe çdo kod nis me "TEST-", që të mos ngatërrohet me një kupon të vlefshëm.
 * Algoritmi përsëritet te arka (packages/shared/src/fiscal.ts), sepse ajo lëshon kupon edhe pa internet.
 */
@Component
class TestFiscalProvider implements FiscalProvider {
    TestFiscalProvider(@Value("${app.fiscal.mode}") String mode) {
        if (!mode.equals("test")) throw new IllegalStateException("app.fiscal.mode=" + mode + ": nuk ka ende ofrues të certifikuar, lejohet vetëm 'test'");
    }

    @Override
    public boolean test() {
        return true;
    }

    @Override
    public String nslf(String nipt, Instant issuedAt, String series, int ordinal, int total) {
        String fields = String.join("|", nipt, String.valueOf(issuedAt.getEpochSecond()), series, String.valueOf(ordinal), String.valueOf(total));
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(fields.getBytes(StandardCharsets.UTF_8));
            return "TEST-" + HexFormat.of().withUpperCase().formatHex(hash, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public String register(Fiscal.Document document) {
        return "TEST-" + UUID.nameUUIDFromBytes(document.nslf().getBytes(StandardCharsets.UTF_8));
    }
}
