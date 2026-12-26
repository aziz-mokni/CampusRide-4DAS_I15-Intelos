package com.campusride.reputation.infrastructure.security;

import com.campusride.reputation.domain.exception.ForbiddenException;
import com.campusride.reputation.trace.CallTraceFilter;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;

/** Who is calling: the USERS id behind the JWT (the token itself only carries the Keycloak id). */
@Component
public class Caller {

    private static final Logger log = LoggerFactory.getLogger(Caller.class);

    record Me(String id) {}

    private final HttpServletRequest request; // proxy to the current request
    private final boolean securityEnabled;
    private final RestClient users;

    public Caller(HttpServletRequest request, @Value("${security.enabled:true}") boolean securityEnabled,
                  @Value("${clients.users.url}") String usersUrl) {
        this.request = request;
        this.securityEnabled = securityEnabled;
        var http = new SimpleClientHttpRequestFactory();
        http.setConnectTimeout(Duration.ofSeconds(2));
        http.setReadTimeout(Duration.ofSeconds(5));
        this.users = RestClient.builder().baseUrl(usersUrl).requestFactory(http).build();
    }

    /** @param withoutSecurity the id to trust when SECURITY_ENABLED=false (no token to tell who is calling) */
    public String id(String withoutSecurity) {
        if (!securityEnabled) return withoutSecurity;
        try {
            Me me = users.get().uri("/api/v1/users/me")
                    .headers(h -> {
                        h.set(HttpHeaders.AUTHORIZATION, request.getHeader(HttpHeaders.AUTHORIZATION));
                        String trace = MDC.get(CallTraceFilter.KEY);
                        if (trace != null) h.set(CallTraceFilter.HEADER, trace);
                    })
                    .retrieve().body(Me.class);
            if (me != null && me.id() != null) return me.id();
        } catch (HttpClientErrorException.NotFound e) {
            // Keycloak account without a USERS profile: refused below
        } catch (RestClientException e) {
            log.error("Users service: {}", e.getMessage());
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The Users service is unavailable, try again later");
        }
        throw new ForbiddenException("A user profile is required");
    }

    /** Private data: only the user it is about, or an admin. */
    public void requireSelfOrAdmin(String userId) {
        if (!request.isUserInRole("ADMIN") && !id(userId).equals(userId)) {
            throw new ForbiddenException("Only the user concerned or an admin can see this");
        }
    }
}
