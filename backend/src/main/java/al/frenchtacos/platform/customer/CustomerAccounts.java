package al.frenchtacos.platform.customer;

import al.frenchtacos.platform.auth.Sessions;
import al.frenchtacos.platform.common.ApiException;
import al.frenchtacos.platform.common.BusinessTime;
import al.frenchtacos.platform.common.Texts;
import al.frenchtacos.platform.notify.SmsSender;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Hyrja me numër telefoni dhe kod. Pa fjalëkalim dhe pa email. */
@Service
public class CustomerAccounts {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int CODES_PER_PHONE = 3;
    private static final int CODES_PER_IP = 12;
    private static final int ATTEMPTS = 5;
    private final JdbcClient db;
    private final Sessions sessions;
    private final SmsSender sms;
    private final Texts texts;
    private final BusinessTime time;
    private final List<String> prefixes;

    CustomerAccounts(JdbcClient db, Sessions sessions, SmsSender sms, Texts texts, BusinessTime time, @Value("${app.sms.prefixes}") List<String> prefixes) {
        this.db = db;
        this.sessions = sessions;
        this.sms = sms;
        this.texts = texts;
        this.time = time;
        this.prefixes = prefixes;
    }

    public Optional<CustomerUser> byToken(String token) {
        return db.sql("select c.id, c.phone, c.name, c.locale from customer c join auth_session a on a.customer_id = c.id where a.token_hash = ? and a.expires_at > now() and c.deleted_at is null")
            .param(Sessions.hash(token)).query(CustomerUser.class).optional();
    }

    public void requestCode(String phone, String locale, String ip) {
        if (prefixes.stream().noneMatch(phone::startsWith)) throw ApiException.bad("phone_not_supported");
        int perPhone = db.sql("select count(*) from login_code where phone = ? and created_at > now() - interval '10 minutes'").param(phone).query(Integer.class).single();
        int perIp = db.sql("select count(*) from login_code where ip = ? and created_at > now() - interval '1 hour'").param(ip).query(Integer.class).single();
        if (perPhone >= CODES_PER_PHONE || perIp >= CODES_PER_IP && !sms.isDemo()) throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "too_many_codes", Map.of());
        String code = sms.isDemo() ? "123456" : String.format("%06d", RANDOM.nextInt(1_000_000));
        db.sql("insert into login_code (phone, code_hash, ip, expires_at) values (?, ?, ?, ?)")
            .params(phone, Sessions.hash(phone + code), ip, BusinessTime.db(time.now().plus(Duration.ofMinutes(10)))).update();
        sms.send(phone, texts.get(locale, "sms.code", code));
    }

    /** Provat numërohen para krahasimit; kodi vlen një herë. */
    public String verify(String phone, String code, String locale) {
        record Code(long id, String codeHash) {}
        Code last = db.sql("""
                update login_code set attempts = attempts + 1 where id = (select id from login_code where phone = ? order by id desc limit 1)
                  and expires_at > now() and attempts < ? returning id, code_hash""")
            .params(phone, ATTEMPTS).query(Code.class).optional().orElseThrow(() -> ApiException.unauthorized("code_expired"));
        if (!last.codeHash.equals(Sessions.hash(phone + code))) throw ApiException.unauthorized("bad_code");
        db.sql("delete from login_code where phone = ?").param(phone).update();
        long id = db.sql("insert into customer (phone, locale) values (?, ?) on conflict (phone) do update set locale = excluded.locale returning id")
            .params(phone, Texts.supported(locale)).query(Long.class).single();
        return sessions.openForCustomer(id, Duration.ofDays(180));
    }

    /**
     * Fshirja heq emrin, numrin dhe adresat, edhe nga porositë e vjetra. Shumat dhe kuponët fiskalë mbeten, sepse i kërkon ligji.
     */
    @Transactional
    public void delete(long id) {
        if (db.sql("select exists (select 1 from orders where customer_id = ? and status in ('PENDING','PREPARING','READY','OUT_FOR_DELIVERY'))").param(id).query(Boolean.class).single()) {
            throw ApiException.conflict("order_in_progress");
        }
        db.sql("delete from conversation where phone = (select phone from customer where id = ?)").param(id).update();
        db.sql("update orders set customer_name = null, customer_phone = null, address = null where customer_id = ?").param(id).update();
        db.sql("update review set comment = null where customer_id = ?").param(id).update();
        db.sql("delete from customer_address where customer_id = ?").param(id).update();
        db.sql("delete from push_token where customer_id = ?").param(id).update();
        db.sql("delete from notification where customer_id = ?").param(id).update();
        db.sql("delete from auth_session where customer_id = ?").param(id).update();
        db.sql("update customer set phone = null, name = '', birthday = null, deleted_at = now() where id = ?").param(id).update();
    }
}
