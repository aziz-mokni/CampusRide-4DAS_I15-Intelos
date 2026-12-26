package com.campusride.reputation.infrastructure.security;

import com.campusride.reputation.domain.exception.ForbiddenException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;

import java.net.InetSocketAddress;

import static org.junit.jupiter.api.Assertions.*;

class CallerTest {

    private HttpServer users;
    private volatile int status = 200;

    @BeforeEach
    void start() throws Exception {
        users = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        users.createContext("/api/v1/users/me", x -> {
            boolean token = "Bearer t".equals(x.getRequestHeaders().getFirst("Authorization"));
            byte[] body = "{\"id\":\"u-1\",\"email\":\"ignored\"}".getBytes();
            x.getResponseHeaders().set("Content-Type", "application/json");
            x.sendResponseHeaders(token ? status : 401, body.length);
            x.getResponseBody().write(body);
            x.close();
        });
        users.start();
    }

    @AfterEach
    void stop() {
        users.stop(0);
    }

    private Caller caller(boolean security, String... roles) {
        var request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer t");
        for (String role : roles) request.addUserRole(role);
        return new Caller(request, security, "http://localhost:" + users.getAddress().getPort());
    }

    private String id(boolean security) {
        return caller(security).id("claimed");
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
    void refusedWithoutProfileOrWithoutAnswer() {
        status = 404;
        assertThrows(ForbiddenException.class, () -> id(true));
        status = 500;
        assertEquals(503, assertThrows(ResponseStatusException.class, () -> id(true)).getStatusCode().value());
    }
}
