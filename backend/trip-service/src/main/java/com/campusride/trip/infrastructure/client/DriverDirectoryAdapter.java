package com.campusride.trip.infrastructure.client;

import com.campusride.trip.domain.exception.DriverVerificationException;
import com.campusride.trip.domain.exception.ForbiddenOperationException;
import com.campusride.trip.domain.port.DriverDirectory;
import com.campusride.trip.trace.CallTraceFilter;
import feign.FeignException;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.circuitbreaker.CircuitBreaker;
import org.springframework.cloud.client.circuitbreaker.CircuitBreakerFactory;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.function.Supplier;

/** Appel à Utilisateurs protégé par un coupe-circuit Resilience4j, avec 2 essais pour les véhicules. */
@Slf4j
@Component
public class DriverDirectoryAdapter implements DriverDirectory {

    private static final int MAX_ATTEMPTS = 2;

    private final UsersClient usersClient;
    private final CircuitBreakerFactory<?, ?> circuitBreakerFactory;
    private final boolean mockEnabled;

    public DriverDirectoryAdapter(
            UsersClient usersClient,
            CircuitBreakerFactory<?, ?> circuitBreakerFactory,
            @Value("${clients.users.mock-enabled:false}") boolean mockEnabled) {
        this.usersClient = usersClient;
        this.circuitBreakerFactory = circuitBreakerFactory;
        this.mockEnabled = mockEnabled;
    }

    private record VerificationResult(String driverId, boolean blocked) {}

    @Override
    public String resolveVerifiedDriverId(String keycloakId) {
        VerificationResult result = runProtected(
                keycloakId,
                () -> callWithRetry(keycloakId),
                () -> new VerificationResult(keycloakId, false));
        if (result.blocked()) {
            throw new ForbiddenOperationException("Driver account is blocked");
        }
        return result.driverId();
    }

    @Override
    public String resolveUserId(String keycloakId) {
        return runProtected(keycloakId, () -> fetchInternalUserId(keycloakId), () -> keycloakId);
    }

    private <T> T runProtected(String keycloakId, Supplier<T> action, Supplier<T> mockFallback) {
        if (mockEnabled) {
            log.warn("USERS mock mode enabled: skipping remote verification for driver {}", keycloakId);
            return mockFallback.get();
        }
        CircuitBreaker circuitBreaker = circuitBreakerFactory.create("users");
        // Le coupe-circuit execute l'appel sur un autre thread : on y recopie le SecurityContext
        // pour que FeignConfig puisse transmettre le JWT (sinon USERS repond 401).
        SecurityContext context = SecurityContextHolder.getContext();
        String trace = MDC.get(CallTraceFilter.KEY);
        Supplier<T> withContext = () -> {
            if (trace != null) MDC.put(CallTraceFilter.KEY, trace);
            SecurityContextHolder.setContext(context);
            try {
                return action.get();
            } finally {
                SecurityContextHolder.clearContext();
                MDC.remove(CallTraceFilter.KEY);
            }
        };
        return circuitBreaker.run(
                withContext,
                throwable -> {
                    log.warn("Users service unavailable for driver {}: {}", keycloakId, throwable.toString());
                    throw new DriverVerificationException("Users service unavailable", throwable);
                });
    }

    private UserSummaryResponse fetchCurrentUser(String keycloakId) {
        try {
            return usersClient.getCurrentUser();
        } catch (FeignException.NotFound e) {
            return null;
        } catch (RuntimeException e) {
            log.warn("Impossible de résoudre l'id interne pour le driver {}: {}", keycloakId, e.toString());
            throw e; // laisse le circuit breaker gérer
        }
    }

    private String fetchInternalUserId(String keycloakId) {
        UserSummaryResponse me = fetchCurrentUser(keycloakId);
        if (me == null) {
            return null;
        }
        return me.id() != null ? me.id() : keycloakId;
    }

    private VerificationResult callWithRetry(String keycloakId) {
        UserSummaryResponse me = fetchCurrentUser(keycloakId);
        if (me == null || me.id() == null) {
            return new VerificationResult(null, false);
        }
        if (!me.isActive()) {
            log.warn("Driver {} rejected: account status is {} (403)", me.id(), me.status());
            return new VerificationResult(null, true);
        }
        String internalId = me.id();

        RuntimeException last = null;
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                List<VehicleResponse> vehicles = usersClient.getUserVehicles(internalId);
                if (vehicles == null || vehicles.isEmpty()) {
                    log.warn("Driver {} rejected: no registered vehicle (403)", internalId);
                    return new VerificationResult(null, false); // conducteur sans véhicule → non éligible
                }
                log.info("Driver {} verified (status={}, vehicles={})", internalId, me.status(), vehicles.size());
                return new VerificationResult(internalId, false);
            } catch (FeignException.NotFound | FeignException.Forbidden e) {
                return new VerificationResult(null, false); // utilisateur inconnu ou interdit → non éligible
            } catch (RuntimeException e) {
                last = e;
                log.debug("Attempt {}/{} failed for driver {}: {}", attempt, MAX_ATTEMPTS, internalId, e.toString());
                if (attempt < MAX_ATTEMPTS) {
                    try {
                        Thread.sleep(200);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            }
        }
        throw last != null ? last : new IllegalStateException("Driver verification failed");
    }
}
