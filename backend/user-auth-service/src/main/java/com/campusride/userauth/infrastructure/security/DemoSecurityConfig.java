package com.campusride.userauth.infrastructure.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * UNIQUEMENT pour les tests locaux (profil "demo"). Ne jamais activer ailleurs.
 *
 * Le jeton est un simple mot (lettres et chiffres) :
 *  - "admin"  -> sujet kc-admin, e-mail admin@esprit.tn, rôle ADMIN
 *  - "user1"  -> sujet kc-user1, e-mail user1@esprit.tn, rôle USER
 *  - tout autre mot -> un utilisateur USER portant ce nom
 */
@Configuration
@Profile("demo")
public class DemoSecurityConfig {

    private static final Logger log = LoggerFactory.getLogger(DemoSecurityConfig.class);

    @Bean
    public JwtDecoder demoJwtDecoder() {
        log.warn("PROFIL DEMO ACTIF : les jetons ne sont PAS vérifiés. Test local uniquement.");
        return token -> {
            String role = token.equalsIgnoreCase("admin") ? "ADMIN" : "USER";
            Instant now = Instant.now();
            return Jwt.withTokenValue(token)
                    .header("alg", "none")
                    .subject("kc-" + token)
                    .claim("email", token + "@esprit.tn")
                    .claim("realm_access", Map.of("roles", List.of(role)))
                    .issuedAt(now)
                    .expiresAt(now.plusSeconds(3600))
                    .build();
        };
    }
}