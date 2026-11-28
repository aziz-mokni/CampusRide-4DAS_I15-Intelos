package com.campusride.trip.infrastructure.client;

import com.campusride.trip.domain.exception.DriverVerificationException;
import com.campusride.trip.domain.port.DriverDirectory;
import feign.FeignException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.circuitbreaker.CircuitBreaker;
import org.springframework.cloud.client.circuitbreaker.CircuitBreakerFactory;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Appel synchrone au service Utilisateurs protege par Resilience4j :
 * timeout + coupe-circuit (CircuitBreakerFactory) et nouvelle tentative limitee (2 essais).
 * 403/404 ou liste vide -> false (conducteur non autorise), service indisponible -> DriverVerificationException.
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
    public boolean isVerifiedDriver(String userId) {
        if (mockEnabled) {
            log.warn("USERS mock mode enabled: skipping remote verification for driver {}", userId);
            return true;
        }
        CircuitBreaker circuitBreaker = circuitBreakerFactory.create("users");
        return circuitBreaker.run(
                () -> callWithRetry(userId),
                throwable -> {
                    log.warn("Users service unavailable for driver {}: {}", userId, throwable.toString());
                    throw new DriverVerificationException("Users service unavailable", throwable);
                });
    }

    private boolean callWithRetry(String userId) {
        RuntimeException last = null;
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                List<VehicleResponse> vehicles = usersClient.getUserVehicles(userId);
                return vehicles != null && !vehicles.isEmpty();
            } catch (FeignException.NotFound | FeignException.Forbidden e) {
                return false;
            } catch (RuntimeException e) {
                last = e;
                log.debug("Attempt {}/{} failed for driver {}: {}", attempt, MAX_ATTEMPTS, userId, e.toString());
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
