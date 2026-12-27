package com.campusride.reputation.infrastructure.security;

import com.campusride.reputation.domain.exception.ForbiddenException;
import com.campusride.reputation.infrastructure.client.FeignConfig;
import com.campusride.reputation.infrastructure.client.UsersClient;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cloud.circuitbreaker.resilience4j.Resilience4JCircuitBreakerFactory;
import org.springframework.cloud.openfeign.EnableFeignClients;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** The real Feign client and circuit breaker against a fake Users service. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE,
        properties = {"eureka.client.enabled=false", "spring.cloud.openfeign.client.config.default.read-timeout=300"})
class CallerTest {

    @Configuration
    @EnableFeignClients(clients = UsersClient.class)
    @Import(FeignConfig.class)
    @EnableAutoConfiguration
    static class Config {}

    private static final HttpServer USERS = users();
    private static final AtomicInteger calls = new AtomicInteger();
    private static volatile int status;
    private static volatile long delay;

    @Autowired UsersClient client;
    @Autowired Resilience4JCircuitBreakerFactory breakers;

    private static HttpServer users() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            server.setExecutor(Executors.newCachedThreadPool(r -> {
                Thread t = new Thread(r);
                t.setDaemon(true);
                return t;
            }));
            server.createContext("/api/v1/users/me", x -> {
                calls.incrementAndGet();
                try {
                    Thread.sleep(delay);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                boolean token = "Bearer t".equals(x.getRequestHeaders().getFirst("Authorization"));
                byte[] body = "{\"id\":\"u-1\",\"email\":\"ignored\"}".getBytes();
                x.getResponseHeaders().set("Content-Type", "application/json");
                x.sendResponseHeaders(token ? status : 401, body.length);
                x.getResponseBody().write(body);
                x.close();
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void url(DynamicPropertyRegistry registry) {
        registry.add("clients.users.url", () -> "http://localhost:" + USERS.getAddress().getPort());
    }

    @BeforeEach
    void healthy() {
        status = 200;
        delay = 0;
        calls.set(0);
        breakers.getCircuitBreakerRegistry().getAllCircuitBreakers().forEach(b -> b.reset());
    }

    @AfterEach
    void clear() {
        RequestContextHolder.resetRequestAttributes();
    }

    private Caller caller(boolean security, String... roles) {
        var request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer t");
        for (String role : roles) request.addUserRole(role);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        return new Caller(request, security, client, breakers);
    }

    private String id(boolean security) {
        return caller(security).id("claimed");
    }

    private void unavailable() {
        assertEquals(503, assertThrows(ResponseStatusException.class, () -> id(true)).getStatusCode().value());
    }

    @Test
    void privateDataIsForItsUserAndAdmins() {
        assertDoesNotThrow(() -> caller(true).requireSelfOrAdmin("u-1"));
        assertDoesNotThrow(() -> caller(true, "ADMIN").requireSelfOrAdmin("u-2"));
        assertThrows(ForbiddenException.class, () -> caller(true).requireSelfOrAdmin("u-2"));
    }

    @Test
    void theTokenDecidesNotTheRequest() {
        assertEquals("u-1", id(true));
        assertEquals("claimed", id(false));
    }

    @Test
    void unavailableWhenUsersFailsOrFreezes() {
        status = 500;
        unavailable();
        status = 200;
        delay = 2000;
        assertTimeout(Duration.ofMillis(1500), this::unavailable);
    }

    @Test
    void afterTenFailuresUsersIsNoLongerCalled() {
        status = 500;
        for (int i = 0; i < 10; i++) unavailable();
        assertEquals(10, calls.get());
        unavailable();
        assertEquals(10, calls.get());
    }

    @Test
    void missingProfilesDoNotOpenTheCircuit() {
        status = 404;
        for (int i = 0; i < 12; i++) assertThrows(ForbiddenException.class, () -> id(true));
        status = 200;
        assertEquals("u-1", id(true));
    }
}
