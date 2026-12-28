package com.campusride.userauth.infrastructure.keycloak;

import com.campusride.userauth.application.port.out.IdentityProviderPort;
import com.campusride.userauth.domain.exception.EmailAlreadyUsedException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.util.List;
import java.util.Map;

/** API d'administration Keycloak, avec le compte admin du realm master. */
// ponytail: compte admin master, passer à un client service-account (manage-users) avant la prod
@Component
public class KeycloakAdminClient implements IdentityProviderPort {

    private final RestClient http;
    private final String realm;
    private final String adminUser;
    private final String adminPassword;
    private final String clientId;

    public KeycloakAdminClient(@Value("${keycloak.url:http://localhost:8180}") String url,
                               @Value("${keycloak.realm:covoiturage}") String realm,
                               @Value("${keycloak.admin.username:admin}") String adminUser,
                               @Value("${keycloak.admin.password:admin}") String adminPassword,
                               @Value("${keycloak.client-id:campusride-api}") String clientId) {
        this.http = RestClient.builder().baseUrl(url).requestInterceptor(KeycloakCallTrace.INTERCEPTOR).build();
        this.realm = realm;
        this.adminUser = adminUser;
        this.adminPassword = adminPassword;
        this.clientId = clientId;
    }

    @Override
    public String createAccount(String email, String password, String firstName, String lastName) {
        String token = adminToken();
        URI location;
        try {
            location = http.post().uri("/admin/realms/{realm}/users", realm)
                    .headers(h -> h.setBearerAuth(token))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("username", email, "email", email, "firstName", firstName,
                            "lastName", lastName, "enabled", true, "emailVerified", true,
                            "credentials", List.of(Map.of("type", "password", "value", password, "temporary", false))))
                    .retrieve().toBodilessEntity().getHeaders().getLocation();
        } catch (HttpClientErrorException.Conflict e) {
            throw new EmailAlreadyUsedException(email);
        }
        String id = location.getPath().substring(location.getPath().lastIndexOf('/') + 1);

        Map<?, ?> userRole = http.get().uri("/admin/realms/{realm}/roles/USER", realm)
                .headers(h -> h.setBearerAuth(token)).retrieve().body(Map.class);
        http.post().uri("/admin/realms/{realm}/users/{id}/role-mappings/realm", realm, id)
                .headers(h -> h.setBearerAuth(token))
                .contentType(MediaType.APPLICATION_JSON)
                .body(List.of(userRole))
                .retrieve().toBodilessEntity();
        return id;
    }

    @Override
    public void deleteAccount(String keycloakId) {
        try {
            http.delete().uri("/admin/realms/{realm}/users/{id}", realm, keycloakId)
                    .headers(h -> h.setBearerAuth(adminToken()))
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException.NotFound e) {
            // déjà absent de Keycloak : rien à faire
        }
    }

    @Override
    public void disableAccount(String keycloakId) {
        String token = adminToken();
        try {
            http.put().uri("/admin/realms/{realm}/users/{id}", realm, keycloakId)
                    .headers(h -> h.setBearerAuth(token))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("enabled", false))
                    .retrieve().toBodilessEntity();
            // ferme ses sessions ouvertes : il ne peut plus renouveler son jeton
            http.post().uri("/admin/realms/{realm}/users/{id}/logout", realm, keycloakId)
                    .headers(h -> h.setBearerAuth(token))
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException.NotFound e) {
            // déjà absent de Keycloak : rien à faire
        }
    }

    @Override
    public boolean checkPassword(String username, String password) {
        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "password");
        form.add("client_id", clientId);
        form.add("username", username);
        form.add("password", password);
        try {
            http.post().uri("/realms/{realm}/protocol/openid-connect/token", realm)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form).retrieve().toBodilessEntity();
            return true;
        } catch (HttpClientErrorException.Unauthorized | HttpClientErrorException.BadRequest e) {
            return false;   // mot de passe faux (401) ou compte désactivé (400)
        }
    }

    @Override
    public void setPassword(String keycloakId, String password) {
        try {
            http.put().uri("/admin/realms/{realm}/users/{id}/reset-password", realm, keycloakId)
                    .headers(h -> h.setBearerAuth(adminToken()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("type", "password", "value", password, "temporary", false))
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException.BadRequest e) {
            // politique de mot de passe du realm non respectée (longueur, historique...)
            throw new IllegalArgumentException("Ce mot de passe ne respecte pas les règles de sécurité");
        }
    }

    private String adminToken() {
        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "password");
        form.add("client_id", "admin-cli");
        form.add("username", adminUser);
        form.add("password", adminPassword);
        Map<?, ?> res = http.post().uri("/realms/master/protocol/openid-connect/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form).retrieve().body(Map.class);
        return (String) res.get("access_token");
    }
}