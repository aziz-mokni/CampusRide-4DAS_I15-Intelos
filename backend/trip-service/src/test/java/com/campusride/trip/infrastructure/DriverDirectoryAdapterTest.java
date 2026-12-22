package com.campusride.trip.infrastructure;

import com.campusride.trip.domain.exception.DriverVerificationException;
import com.campusride.trip.domain.exception.ForbiddenOperationException;
import com.campusride.trip.infrastructure.client.DriverDirectoryAdapter;
import com.campusride.trip.infrastructure.client.UserSummaryResponse;
import com.campusride.trip.infrastructure.client.UsersClient;
import com.campusride.trip.infrastructure.client.VehicleResponse;
import feign.FeignException;
import feign.Request;
import feign.RequestTemplate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cloud.client.circuitbreaker.CircuitBreaker;
import org.springframework.cloud.client.circuitbreaker.CircuitBreakerFactory;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DriverDirectoryAdapterTest {

    @Mock
    private UsersClient usersClient;

    @Mock
    private CircuitBreakerFactory<?, ?> circuitBreakerFactory;

    @SuppressWarnings("unchecked")
    private CircuitBreaker passThroughBreaker() {
        return new CircuitBreaker() {
            @Override
            public <T> T run(Supplier<T> toRun, Function<Throwable, T> fallback) {
                try {
                    return toRun.get();
                } catch (Throwable t) {
                    return fallback.apply(t);
                }
            }
        };
    }

    @Test
    void returnsInternalIdWhenDriverHasAtLeastOneVehicle() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        // getCurrentUser() retourne l'id interne "user-db-id" (différent du keycloakId "driver-1")
        when(usersClient.getCurrentUser()).thenReturn(new UserSummaryResponse("user-db-id", "driver-1", "ACTIVE"));
        when(usersClient.getUserVehicles("user-db-id"))
                .thenReturn(List.of(new VehicleResponse("v-1", "Renault", "Clio", "Noir", "123TU4567", 4)));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        // resolveVerifiedDriverId retourne l'id interne → sera stocké comme driverId dans trips
        assertEquals("user-db-id", adapter.resolveVerifiedDriverId("driver-1"));
    }

    @Test
    void throwsForbiddenWhenDriverIsBlocked() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        when(usersClient.getCurrentUser()).thenReturn(new UserSummaryResponse("user-db-id", "driver-1", "BLOCKED"));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        ForbiddenOperationException ex = assertThrows(ForbiddenOperationException.class,
                () -> adapter.resolveVerifiedDriverId("driver-1"));
        assertEquals("Driver account is blocked", ex.getMessage());
        verify(usersClient, never()).getUserVehicles(any());
    }

    @Test
    void returnsNullWhenDriverHasNoVehicle() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        when(usersClient.getCurrentUser()).thenReturn(new UserSummaryResponse("user-db-id", "driver-1", "ACTIVE"));
        when(usersClient.getUserVehicles("user-db-id")).thenReturn(List.of());

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        // null = conducteur non éligible (aucun véhicule)
        assertNull(adapter.resolveVerifiedDriverId("driver-1"));
    }

    @Test
    void returnsNullOn404WithoutRetrying() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        when(usersClient.getCurrentUser()).thenReturn(new UserSummaryResponse("user-db-id", "driver-1", "ACTIVE"));
        Request req = Request.create(Request.HttpMethod.GET, "/api/v1/users/user-db-id/vehicles",
                Map.of(), null, StandardCharsets.UTF_8, new RequestTemplate());
        when(usersClient.getUserVehicles("user-db-id"))
                .thenThrow(new FeignException.NotFound("Not Found", req, null, null));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        // null = conducteur non éligible (404)
        assertNull(adapter.resolveVerifiedDriverId("driver-1"));
        // Pas de retry sur 404 : getUserVehicles appelé 1 seule fois
        verify(usersClient, times(1)).getUserVehicles("user-db-id");
    }

    @Test
    void throwsDriverVerificationExceptionWhenUsersServiceIsDown() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        // Le service est totalement down : getCurrentUser() échoue en premier
        when(usersClient.getCurrentUser()).thenThrow(new RuntimeException("Connection refused"));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        assertThrows(DriverVerificationException.class,
                () -> adapter.resolveVerifiedDriverId("driver-1"));
        // getUserVehicles ne doit jamais être appelé si getCurrentUser() plante
        verify(usersClient, never()).getUserVehicles(any());
    }

    @Test
    void mockModeReturnsKeycloakIdWithoutRemoteCall() {
        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, true);

        // En mode mock on retourne le keycloakId lui-même (dev local sans user-auth-service)
        assertEquals("driver-1", adapter.resolveVerifiedDriverId("driver-1"));
        assertEquals("driver-1", adapter.resolveUserId("driver-1"));
        verifyNoInteractions(usersClient, circuitBreakerFactory);
    }

    @Test
    void resolveUserIdReturnsInternalIdWithoutCheckingVehicles() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        when(usersClient.getCurrentUser()).thenReturn(new UserSummaryResponse("user-db-id", "driver-1", "ACTIVE"));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        assertEquals("user-db-id", adapter.resolveUserId("driver-1"));
        verify(usersClient, never()).getUserVehicles(any());
    }
}
