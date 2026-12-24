package com.campusride.trip.infrastructure.client;

import com.campusride.trip.trace.CallTraceFilter;
import org.slf4j.MDC;
import feign.RequestInterceptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

@Configuration
public class FeignConfig {

    /** Propage le JWT Keycloak de la requete courante vers le service appele. */
    @Bean
    public RequestInterceptor bearerTokenInterceptor() {
        return template -> {
            String trace = MDC.get(CallTraceFilter.KEY);
            if (trace != null) {
                template.header(CallTraceFilter.HEADER, trace);
            }
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth instanceof JwtAuthenticationToken jwtAuth) {
                template.header("Authorization", "Bearer " + jwtAuth.getToken().getTokenValue());
            }
        };
    }
}
