package tn.esprit.booking_service.client;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cloud.circuitbreaker.resilience4j.Resilience4JCircuitBreakerFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;
import tn.esprit.booking_service.exception.ForbiddenException;
import tn.esprit.booking_service.exception.NotFoundException;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** Vrais clients Feign et coupe-circuit, face a de faux services Trajets et Utilisateurs. */
@SpringBootTest(properties = {
        "fake.trips.enabled=false",
        "fake.users.enabled=false",
        "spring.cloud.openfeign.client.config.default.read-timeout=300",
        "spring.datasource.url=jdbc:h2:mem:clientsdb;MODE=PostgreSQL",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.rabbitmq.listener.simple.auto-startup=false",
        "eureka.client.enabled=false"
})
class RemoteClientsTest {

    private static final AtomicInteger calls = new AtomicInteger();
    private static volatile int status;
    private static volatile long delay;
    private static final HttpServer SERVER = server();

    @Autowired TripClient trips;
    @Autowired UserClient users;
    @Autowired Resilience4JCircuitBreakerFactory breakers;

    private static HttpServer server() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            server.setExecutor(Executors.newCachedThreadPool(r -> {
                Thread t = new Thread(r);
                t.setDaemon(true);
                return t;
            }));
            server.createContext("/api/v1/", x -> {
                calls.incrementAndGet();
                try {
                    Thread.sleep(delay);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                boolean token = "Bearer t".equals(x.getRequestHeaders().getFirst("Authorization"));
                byte[] body = (x.getRequestURI().getPath().endsWith("/users/me")
                        ? "{\"id\":\"u-1\",\"status\":\"ACTIVE\",\"email\":\"ignored\"}"
                        : "{\"id\":\"t-1\",\"prix\":4.5,\"places\":3,\"status\":\"PUBLISHED\",\"autre\":1}").getBytes();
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
    static void urls(DynamicPropertyRegistry registry) {
        registry.add("clients.users.url", () -> "http://localhost:" + SERVER.getAddress().getPort());
        registry.add("clients.trips.url", () -> "http://localhost:" + SERVER.getAddress().getPort());
    }

    @BeforeEach
    void healthy() {
        status = 200;
        delay = 0;
        calls.set(0);
        breakers.getCircuitBreakerRegistry().getAllCircuitBreakers().forEach(b -> b.reset());
        var request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer t");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }

    @AfterEach
    void clear() {
        RequestContextHolder.resetRequestAttributes();
    }

    private void unavailable() {
        assertEquals(503, assertThrows(ResponseStatusException.class, () -> trips.getTrip("t-1")).getStatusCode().value());
    }

    @Test
    void readsTheTripAndTheCallerWithTheirToken() {
        assertEquals("4.5", trips.getTrip("t-1").price().toPlainString());
        assertEquals("u-1", users.currentUser().id());
    }

    @Test
    void unknownTripOrProfile() {
        status = 404;
        assertThrows(NotFoundException.class, () -> trips.getTrip("t-1"));
        assertThrows(ForbiddenException.class, () -> users.currentUser());
    }

    @Test
    void unavailableWhenTripsFailsOrFreezes() {
        status = 500;
        unavailable();
        status = 200;
        delay = 2000;
        assertTimeout(Duration.ofMillis(1500), this::unavailable);
    }

    @Test
    void oneServiceDownDoesNotCutTheOther() {
        status = 500;
        for (int i = 0; i < 10; i++) unavailable();
        unavailable();
        assertEquals(10, calls.get()); // circuit ouvert : le 11e appel n'est pas parti
        status = 200;
        assertEquals("u-1", users.currentUser().id());
    }
}
