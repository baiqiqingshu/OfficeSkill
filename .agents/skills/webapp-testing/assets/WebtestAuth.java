package example.webtest;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Test source set only. One dedicated account per backend instance. */
@RestController
@Profile("webtest & !prod & !production")
@ConditionalOnProperty(name = "webtest.auth.enabled", havingValue = "true")
@RequestMapping("/api/__webtest")
public class WebtestAuth {
    private final byte[] secret;
    private final String username;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Instant> expires = new HashMap<>();

    public WebtestAuth(@Value("${webtest.auth.secret:}") String secret,
                       @Value("${webtest.auth.user:}") String username) {
        if (!secret.matches("[!-~]{32,256}") || !username.matches("wt-[A-Za-z0-9_.-]{1,60}")) {
            throw new IllegalArgumentException("Configure a test secret and dedicated wt- account");
        }
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.username = username;
    }

    @PostMapping("/token")
    public synchronized ResponseEntity<?> issue(
            @RequestHeader(name = "X-Webtest-Secret", defaultValue = "") String supplied) {
        if (!MessageDigest.isEqual(secret, supplied.getBytes(StandardCharsets.UTF_8))) {
            return ResponseEntity.status(401).build();
        }
        Instant now = Instant.now();
        expires.values().removeIf(deadline -> !deadline.isAfter(now));
        if (expires.size() >= 1024) {
            return ResponseEntity.status(429).build();
        }
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = "wt_" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        expires.put(token, now.plusSeconds(900));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(Map.of("token", token, "expiresIn", 900));
    }

    /** Call from the application's existing bearer resolver before loading user details. */
    public synchronized Optional<String> resolve(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer wt_")) {
            return Optional.empty();
        }
        String token = authorization.substring("Bearer ".length());
        Instant deadline = expires.get(token);
        if (deadline == null || !deadline.isAfter(Instant.now())) {
            expires.remove(token);
            return Optional.empty();
        }
        return Optional.of(username);
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(@RequestHeader(name = "Authorization", defaultValue = "") String header) {
        return resolve(header)
                .map(user -> ResponseEntity.ok().cacheControl(CacheControl.noStore())
                        .body(Map.of("username", user)))
                .orElseGet(() -> ResponseEntity.status(401).build());
    }
}
