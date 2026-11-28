package com.campusride.trip.infrastructure;

import com.campusride.trip.domain.exception.DriverVerificationException;
import com.campusride.trip.infrastructure.client.DriverDirectoryAdapter;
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
    void returnsTrueWhenDriverHasAtLeastOneVehicle() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        when(usersClient.getUserVehicles("driver-1"))
                .thenReturn(List.of(new VehicleResponse("v-1", "Renault", "Clio", "Noir", "123TU4567", 4)));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        assertTrue(adapter.isVerifiedDriver("driver-1"));
    }

    @Test
    void returnsFalseWhenDriverHasNoVehicle() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        when(usersClient.getUserVehicles("driver-1")).thenReturn(List.of());

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        assertFalse(adapter.isVerifiedDriver("driver-1"));
    }

    @Test
    void returnsFalseOn404WithoutRetrying() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        Request req = Request.create(Request.HttpMethod.GET, "/api/v1/users/u1/vehicles", Map.of(), null, StandardCharsets.UTF_8, new RequestTemplate());
        when(usersClient.getUserVehicles("u1")).thenThrow(new FeignException.NotFound("Not Found", req, null, null));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        assertFalse(adapter.isVerifiedDriver("u1"));
        verify(usersClient, times(1)).getUserVehicles("u1");
    }

    @Test
    void throwsDriverVerificationExceptionWhenUsersServiceIsDown() {
        when(circuitBreakerFactory.create("users")).thenReturn(passThroughBreaker());
        when(usersClient.getUserVehicles("driver-1")).thenThrow(new RuntimeException("Connection refused"));

        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, false);

        assertThrows(DriverVerificationException.class, () -> adapter.isVerifiedDriver("driver-1"));
        verify(usersClient, times(2)).getUserVehicles("driver-1");
    }

    @Test
    void mockModeSkipsRemoteCall() {
        DriverDirectoryAdapter adapter = new DriverDirectoryAdapter(usersClient, circuitBreakerFactory, true);

        assertTrue(adapter.isVerifiedDriver("driver-1"));
        verifyNoInteractions(usersClient, circuitBreakerFactory);
    }
}
