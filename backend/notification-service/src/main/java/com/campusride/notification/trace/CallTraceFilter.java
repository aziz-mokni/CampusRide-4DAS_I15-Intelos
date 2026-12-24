package com.campusride.notification.trace;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;

/**
 * Trace les appels SYNCHRONES recus : [SYNC] [trace] GET /chemin -> 200 (12 ms).
 * L'identifiant vient du frontend (en-tete X-Trace-Id) et suit l'action de service en service,
 * y compris dans les evenements RabbitMQ. Copie identique dans chaque service. Voir documentation/sync-async.md.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CallTraceFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Trace-Id";
    /** Cle MDC : identifiant de l'action en cours sur ce thread. */
    public static final String KEY = "trace";

    private static final Logger log = LoggerFactory.getLogger(CallTraceFilter.class);

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String id = request.getHeader(HEADER);
        // Valeur fournie par le client : format strict, sinon on pourrait injecter de fausses lignes de log.
        if (id == null || !id.matches("[A-Za-z0-9-]{1,36}")) {
            id = UUID.randomUUID().toString().substring(0, 8);
        }
        MDC.put(KEY, id);
        long start = System.nanoTime();
        boolean completed = false;
        try {
            chain.doFilter(request, response);
            completed = true;
        } finally {
            log.info("[SYNC] [{}] {} {} -> {} ({} ms)", id, request.getMethod(), request.getRequestURI(),
                    completed ? response.getStatus() : "exception", (System.nanoTime() - start) / 1_000_000);
            MDC.remove(KEY);
        }
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/"); // ni healthchecks, ni Swagger
    }
}
