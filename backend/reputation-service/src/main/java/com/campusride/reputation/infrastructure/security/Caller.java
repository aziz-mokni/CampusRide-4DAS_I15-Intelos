package com.campusride.reputation.infrastructure.security;

import com.campusride.reputation.domain.exception.ForbiddenException;
import com.campusride.reputation.infrastructure.client.UsersClient;
import com.campusride.reputation.infrastructure.client.UsersClient.Me;
import feign.FeignException;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.circuitbreaker.CircuitBreakerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Who is calling: the USERS id behind the JWT (the token itself only carries the Keycloak id). */
@Component
public class Caller {

    private static final Logger log = LoggerFactory.getLogger(Caller.class);

    private final HttpServletRequest request; // proxy to the current request
    private final boolean securityEnabled;
    private final UsersClient users;
    private final CircuitBreakerFactory<?, ?> breakers;

    public Caller(HttpServletRequest request, @Value("${security.enabled:true}") boolean securityEnabled,
                  UsersClient users, CircuitBreakerFactory<?, ?> breakers) {
        this.request = request;
        this.securityEnabled = securityEnabled;
        this.users = users;
        this.breakers = breakers;
    }

    /** @param withoutSecurity the id to trust when SECURITY_ENABLED=false (no token to tell who is calling) */
    public String id(String withoutSecurity) {
        if (!securityEnabled) return withoutSecurity;
        Me me = breakers.create("users").run(users::me, Caller::noAnswer);
        if (me == null || me.id() == null) throw new ForbiddenException("A user profile is required");
        return me.id();
    }

    /** Users failed, timed out, or the circuit is open. */
    private static Me noAnswer(Throwable e) {
        if (e instanceof FeignException.NotFound) return null; // Keycloak account without a USERS profile
        log.error("Users service: {}", e.toString());
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The Users service is unavailable, try again later");
    }

    /** Private data: only the user it is about, or an admin. */
    public void requireSelfOrAdmin(String userId) {
        if (!request.isUserInRole("ADMIN") && !id(userId).equals(userId)) {
            throw new ForbiddenException("Only the user concerned or an admin can see this");
        }
    }
}
