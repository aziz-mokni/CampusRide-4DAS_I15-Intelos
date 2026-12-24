package com.campusride.notification.infrastructure.client;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.client.ClientHttpRequestInterceptor;

/** Trace les appels SYNCHRONES vers Keycloak : lui ne logue pas nos identifiants de trace. */
final class KeycloakCallTrace {

    private static final Logger log = LoggerFactory.getLogger(KeycloakCallTrace.class);

    static final ClientHttpRequestInterceptor INTERCEPTOR = (request, body, execution) -> {
        long start = System.nanoTime();
        Object status = "exception";
        try {
            var response = execution.execute(request, body);
            status = response.getStatusCode().value();
            return response;
        } finally {
            log.info("[SYNC] [{}] Keycloak {} {} -> {} ({} ms)", MDC.get("trace"), request.getMethod(),
                    request.getURI().getPath(), status, (System.nanoTime() - start) / 1_000_000);
        }
    };

    private KeycloakCallTrace() {}
}
