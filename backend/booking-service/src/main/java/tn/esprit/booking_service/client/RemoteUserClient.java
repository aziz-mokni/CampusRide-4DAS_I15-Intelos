package tn.esprit.booking_service.client;

import org.slf4j.MDC;
import tn.esprit.booking_service.trace.CallTraceFilter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tn.esprit.booking_service.exception.ForbiddenException;

/** Vrai client du service Utilisateurs, actif quand FAKE_USERS_ENABLED=false. */
@Component
@ConditionalOnProperty(name = "fake.users.enabled", havingValue = "false")
public class RemoteUserClient implements UserClient {

    private final RestClient restClient;

    public RemoteUserClient(@Value("${clients.users.url:http://localhost:8081}") String baseUrl) {
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestInterceptor((request, body, execution) -> {
                    String trace = MDC.get(CallTraceFilter.KEY);
                    if (trace != null) {
                        request.getHeaders().set(CallTraceFilter.HEADER, trace);
                    }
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
    public CurrentUser currentUser() {
        try {
            CurrentUser me = restClient.get().uri("/api/v1/users/me").retrieve().body(CurrentUser.class);
            if (me != null && me.id() != null) {
                return me;
            }
        } catch (HttpClientErrorException.NotFound e) {
            // compte Keycloak sans profil USERS : refuse ci-dessous
        }
        throw new ForbiddenException("Profil utilisateur requis");
    }
}