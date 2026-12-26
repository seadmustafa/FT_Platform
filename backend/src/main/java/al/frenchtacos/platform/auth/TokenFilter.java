package al.frenchtacos.platform.auth;

import al.frenchtacos.platform.customer.CustomerAccounts;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.stream.Stream;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

class TokenFilter extends OncePerRequestFilter {
    static final String STAFF = "STAFF";
    static final String CUSTOMER = "CUSTOMER";
    private final StaffAccounts accounts;
    private final CustomerAccounts customers;

    TokenFilter(StaffAccounts accounts, CustomerAccounts customers) {
        this.accounts = accounts;
        this.customers = customers;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        String token = token(request);
        if (token != null) {
            accounts.byToken(token).ifPresentOrElse(
                user -> authenticate(user, token, Stream.concat(Stream.of(STAFF), user.role().permissions.stream().map(Enum::name))),
                () -> customers.byToken(token).ifPresent(customer -> authenticate(customer, token, Stream.of(CUSTOMER))));
        }
        chain.doFilter(request, response);
    }

    private static void authenticate(Object principal, String token, Stream<String> authorities) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(principal, token, authorities.map(SimpleGrantedAuthority::new).toList()));
    }

    static String token(HttpServletRequest request) {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        return header != null && header.startsWith("Bearer ") ? header.substring(7) : null;
    }
}
