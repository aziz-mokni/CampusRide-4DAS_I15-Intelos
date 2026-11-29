package com.campusride.trip.infrastructure.client;

import com.campusride.trip.domain.exception.DriverVerificationException;
import com.campusride.trip.domain.port.DriverDirectory;
import feign.FeignException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.circuitbreaker.CircuitBreaker;
import org.springframework.cloud.client.circuitbreaker.CircuitBreakerFactory;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.function.Supplier;

/**
 * Appel synchrone au service Utilisateurs protege par Resilience4j :
 * timeout + coupe-circuit (CircuitBreakerFactory) et nouvelle tentative limitee
 * (2 essais).
 * 403/404 ou liste vide -> false (conducteur non autorise), service
 * indisponible -> DriverVerificationException.
 */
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

    @Override
    public String resolveVerifiedDriverId(String keycloakId) {
        return runProtected(keycloakId, () -> callWithRetry(keycloakId));
    }

    @Override
    public String resolveUserId(String keycloakId) {
        return runProtected(keycloakId, () -> fetchInternalUserId(keycloakId));
    }

    private String runProtected(String keycloakId, Supplier<String> action) {
        if (mockEnabled) {
            log.warn("USERS mock mode enabled: skipping remote verification for driver {}", keycloakId);
            // En mode mock on retourne le keycloakId tel quel (comportement local inchangé)
            return keycloakId;
        }
        CircuitBreaker circuitBreaker = circuitBreakerFactory.create("users");
        // Le coupe-circuit execute l'appel sur un autre thread : on y recopie le SecurityContext
        // pour que FeignConfig puisse transmettre le JWT (sinon USERS repond 401).
        SecurityContext context = SecurityContextHolder.getContext();
        Supplier<String> withContext = () -> {
            SecurityContextHolder.setContext(context);
            try {
                return action.get();
            } finally {
                SecurityContextHolder.clearContext();
            }
        };
        return circuitBreaker.run(
                withContext,
                throwable -> {
                    log.warn("Users service unavailable for driver {}: {}", keycloakId, throwable.toString());
                    throw new DriverVerificationException("Users service unavailable", throwable);
                });
    }

    private String fetchInternalUserId(String keycloakId) {
        // Résout l'id interne (UUID en base) depuis le token JWT courant.
        // FeignJwtInterceptor transfère automatiquement le header Authorization.
        try {
            UserSummaryResponse me = usersClient.getCurrentUser();
            return (me != null && me.id() != null) ? me.id() : keycloakId;
        } catch (FeignException.NotFound e) {
            return null;
        } catch (RuntimeException e) {
            log.warn("Impossible de résoudre l'id interne pour le driver {}: {}", keycloakId, e.toString());
            throw e; // laisse le circuit breaker gérer
        }
    }

    private String callWithRetry(String keycloakId) {
        // Étape 1 : résoudre l'id interne (UUID en base) depuis le token JWT courant.
        String internalId = fetchInternalUserId(keycloakId);
        if (internalId == null) {
            return null;
        }

        // Étape 2 : vérifier les véhicules avec l'id interne (jusqu'à MAX_ATTEMPTS essais).
        RuntimeException last = null;
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                List<VehicleResponse> vehicles = usersClient.getUserVehicles(internalId);
                if (vehicles == null || vehicles.isEmpty()) {
                    return null; // conducteur sans véhicule → non éligible
                }
                return internalId; // ✅ retourne l'id interne pour le stocker dans trips
            } catch (FeignException.NotFound | FeignException.Forbidden e) {
                return null; // utilisateur inconnu ou interdit → non éligible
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
