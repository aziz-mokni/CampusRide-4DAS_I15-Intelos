package com.campusride.notification.infrastructure.client;

import com.campusride.notification.trace.CallTraceFilter;
import org.slf4j.MDC;
import feign.RequestInterceptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Configuration
public class FeignConfig {

    /**
     * Pendant une requete HTTP : on transmet le JWT de l'utilisateur (necessaire pour GET /users/me).
     * Hors requete (traitement d'un evenement RabbitMQ) : jeton "service" Keycloak (client credentials).
     */
    @Bean
    public RequestInterceptor bearerTokenInterceptor(KeycloakServiceTokenProvider tokenProvider) {
        return template -> {
            String trace = MDC.get(CallTraceFilter.KEY);
            if (trace != null) {
                template.header(CallTraceFilter.HEADER, trace);
            }
            if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
                String auth = attrs.getRequest().getHeader(HttpHeaders.AUTHORIZATION);
                if (auth != null && auth.startsWith("Bearer ")) {
                    template.header(HttpHeaders.AUTHORIZATION, auth);
                    return;
                }
            }
            template.header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenProvider.getToken());
        };
    }
}
