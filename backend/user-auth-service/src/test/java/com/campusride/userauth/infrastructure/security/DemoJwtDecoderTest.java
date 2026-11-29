package com.campusride.userauth.infrastructure.security;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

class DemoJwtDecoderTest {

    private final JwtDecoder decoder = new DemoSecurityConfig().demoJwtDecoder();

    @SuppressWarnings("unchecked")
    private List<String> roles(Jwt jwt) {
        Map<String, Object> realm = jwt.getClaim("realm_access");
        return (List<String>) realm.get("roles");
    }

    @Test
    void adminToken_hasAdminRole() {
        Jwt jwt = decoder.decode("admin");

        assertEquals("kc-admin", jwt.getSubject());
        assertEquals("admin@esprit.tn", jwt.getClaimAsString("email"));
        assertEquals(List.of("ADMIN"), roles(jwt));
    }

    @Test
    void otherToken_isAnOrdinaryUser() {
        Jwt jwt = decoder.decode("user1");

        assertEquals("kc-user1", jwt.getSubject());
        assertEquals("user1@esprit.tn", jwt.getClaimAsString("email"));
        assertEquals(List.of("USER"), roles(jwt));
    }
}