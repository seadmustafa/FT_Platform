package al.frenchtacos.platform.alert;

import al.frenchtacos.platform.common.ApiException;
import java.math.BigInteger;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Njoftimet e shfletuesit (RFC 8030, 8291, 8292). Funksionojnë edhe kur paneli është i mbyllur, pa asnjë llogari të jashtme. */
@Component
public class WebPush {
    /** Serveri dërgon vetëm te shërbimet e shfletuesve, që askush të mos e përdorë për të thirrur adresa të tjera. */
    private static final Pattern HOSTS = Pattern.compile("fcm\\.googleapis\\.com|(.+\\.)?push\\.services\\.mozilla\\.com|(.+\\.)?push\\.apple\\.com|(.+\\.)?notify\\.windows\\.com");
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder UNB64 = Base64.getUrlDecoder();
    private final JdbcClient db;
    private final boolean enabled;
    private final String contact;
    private final RestClient http;
    private KeyPair key;

    WebPush(JdbcClient db, @Value("${app.push.enabled}") boolean enabled, @Value("${app.push.contact}") String contact) {
        this.db = db;
        this.enabled = enabled;
        this.contact = contact;
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory();
        factory.setReadTimeout(Duration.ofSeconds(10));
        this.http = RestClient.builder().requestFactory(factory).build();
    }

    public record Subscription(String endpoint, long staffId, String p256dh, String auth, String locale) {}

    public String publicKey() {
        return B64.encodeToString(raw((ECPublicKey) key().getPublic()));
    }

    void subscribe(Subscription s) {
        try {
            URI uri = URI.create(s.endpoint);
            if (!"https".equals(uri.getScheme()) || uri.getHost() == null || !HOSTS.matcher(uri.getHost()).matches() || UNB64.decode(s.auth).length != 16) throw ApiException.bad("invalid_fields");
            point(UNB64.decode(s.p256dh));
        } catch (IllegalArgumentException e) {
            throw ApiException.bad("invalid_fields");
        }
        db.sql("insert into web_push (endpoint, staff_id, p256dh, auth, locale) values (?, ?, ?, ?, ?) on conflict (endpoint) do update set staff_id = excluded.staff_id, p256dh = excluded.p256dh, auth = excluded.auth, locale = excluded.locale")
            .params(s.endpoint, s.staffId, s.p256dh, s.auth, s.locale).update();
    }

    void unsubscribe(String endpoint, long staffId) {
        db.sql("delete from web_push where endpoint = ? and staff_id = ?").params(endpoint, staffId).update();
    }

    List<Subscription> subscriptions() {
        return enabled ? db.sql("select endpoint, staff_id, p256dh, auth, locale from web_push").query(Subscription.class).list() : List.of();
    }

    void send(Subscription s, String payload) {
        KeyPair once = generate();
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        byte[] body = encrypt(payload.getBytes(StandardCharsets.UTF_8), UNB64.decode(s.p256dh), UNB64.decode(s.auth), once, salt);
        HttpStatusCode status = http.post().uri(URI.create(s.endpoint)).header("TTL", "86400").header("Urgency", "high").header("Content-Encoding", "aes128gcm")
            .header("Authorization", "vapid t=" + token(URI.create(s.endpoint)) + ", k=" + publicKey()).body(body).exchange((request, response) -> response.getStatusCode());
        // Abonimi nuk ekziston më: aplikacioni u fshi ose leja u hoq.
        if (status.value() == 404 || status.value() == 410) db.sql("delete from web_push where endpoint = ?").param(s.endpoint).update();
        else if (status.isError()) throw new IllegalStateException("Push service answered " + status.value());
    }

    private String token(URI endpoint) {
        String claims = B64.encodeToString("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes(StandardCharsets.UTF_8)) + "."
            + B64.encodeToString(("{\"aud\":\"https://" + endpoint.getHost() + "\",\"exp\":" + Instant.now().plus(Duration.ofHours(12)).getEpochSecond() + ",\"sub\":\"" + contact + "\"}").getBytes(StandardCharsets.UTF_8));
        try {
            Signature signature = Signature.getInstance("SHA256withECDSAinP1363Format");
            signature.initSign(key().getPrivate());
            signature.update(claims.getBytes(StandardCharsets.UTF_8));
            return claims + "." + B64.encodeToString(signature.sign());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Kriptimi "aes128gcm" i RFC 8291: vetëm shfletuesi i marrësit e lexon tekstin, jo shërbimi që e përcjell. */
    static byte[] encrypt(byte[] text, byte[] receiver, byte[] auth, KeyPair sender, byte[] salt) {
        try {
            KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
            agreement.init(sender.getPrivate());
            agreement.doPhase(point(receiver), true);
            byte[] senderPublic = raw((ECPublicKey) sender.getPublic());
            byte[] secret = hkdf(auth, agreement.generateSecret(), concat("WebPush: info\0".getBytes(StandardCharsets.US_ASCII), receiver, senderPublic), 32);
            byte[] contentKey = hkdf(salt, secret, "Content-Encoding: aes128gcm\0".getBytes(StandardCharsets.US_ASCII), 16);
            byte[] nonce = hkdf(salt, secret, "Content-Encoding: nonce\0".getBytes(StandardCharsets.US_ASCII), 12);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(contentKey, "AES"), new GCMParameterSpec(128, nonce));
            byte[] sealed = cipher.doFinal(concat(text, new byte[] {2}));
            return concat(salt, ByteBuffer.allocate(5).putInt(4096).put((byte) senderPublic.length).array(), senderPublic, sealed);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] hkdf(byte[] salt, byte[] input, byte[] info, int length) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(salt, "HmacSHA256"));
        byte[] extracted = mac.doFinal(input);
        mac.init(new SecretKeySpec(extracted, "HmacSHA256"));
        return Arrays.copyOf(mac.doFinal(concat(info, new byte[] {1})), length);
    }

    private static byte[] concat(byte[]... parts) {
        ByteBuffer buffer = ByteBuffer.allocate(Arrays.stream(parts).mapToInt(p -> p.length).sum());
        for (byte[] part : parts) buffer.put(part);
        return buffer.array();
    }

    // ---------- çelësat ----------

    private synchronized KeyPair key() {
        if (key != null) return key;
        KeyPair fresh = generate();
        db.sql("insert into push_key (id, public_key, private_key) values (1, ?, ?) on conflict do nothing").params(raw((ECPublicKey) fresh.getPublic()), fresh.getPrivate().getEncoded()).update();
        key = db.sql("select public_key, private_key from push_key").query((rs, i) -> new KeyPair(point(rs.getBytes("public_key")), secret(rs.getBytes("private_key")))).single();
        return key;
    }

    static KeyPair generate() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
            generator.initialize(new ECGenParameterSpec("secp256r1"));
            return generator.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static PrivateKey secret(byte[] encoded) {
        try {
            return KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(encoded));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static byte[] raw(ECPublicKey key) {
        byte[] result = new byte[65];
        result[0] = 4;
        copy(key.getW().getAffineX(), result, 1);
        copy(key.getW().getAffineY(), result, 33);
        return result;
    }

    private static void copy(BigInteger value, byte[] target, int offset) {
        byte[] bytes = value.toByteArray();
        int skip = Math.max(0, bytes.length - 32);
        System.arraycopy(bytes, skip, target, offset + 32 - (bytes.length - skip), bytes.length - skip);
    }

    static ECPublicKey point(byte[] raw) {
        if (raw.length != 65 || raw[0] != 4) throw new IllegalArgumentException("Not an uncompressed P-256 point");
        try {
            AlgorithmParameters curve = AlgorithmParameters.getInstance("EC");
            curve.init(new ECGenParameterSpec("secp256r1"));
            ECPoint point = new ECPoint(new BigInteger(1, raw, 1, 32), new BigInteger(1, raw, 33, 32));
            return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(point, curve.getParameterSpec(ECParameterSpec.class)));
        } catch (GeneralSecurityException e) {
            throw new IllegalArgumentException(e);
        }
    }
}
