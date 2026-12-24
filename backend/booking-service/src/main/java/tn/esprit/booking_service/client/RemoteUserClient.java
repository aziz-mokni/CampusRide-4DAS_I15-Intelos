package tn.esprit.booking_service.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Vrai client du service Utilisateurs, actif quand FAKE_USERS_ENABLED=false. */
@Component
@ConditionalOnProperty(name = "fake.users.enabled", havingValue = "false")
public class RemoteUserClient implements UserClient {

    private final RestClient restClient;

    public RemoteUserClient(@Value("${clients.users.url:http://localhost:8081}") String baseUrl) {
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestInterceptor((request, body, execution) -> {
                    // Propage le JWT du passager : /users/me repond pour l'utilisateur du jeton
                    if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
                        String auth = attrs.getRequest().getHeader(HttpHeaders.AUTHORIZATION);
                        if (auth != null) {
                            request.getHeaders().set(HttpHeaders.AUTHORIZATION, auth);
                        }
                    }
                    return execution.execute(request, body);
                })
                .build();
    }

    @Override
    public String currentUserStatus() {
        UserPayload me = restClient.get().uri("/api/v1/users/me").retrieve().body(UserPayload.class);
        return me == null ? null : me.status();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record UserPayload(String id, String status) {}
}