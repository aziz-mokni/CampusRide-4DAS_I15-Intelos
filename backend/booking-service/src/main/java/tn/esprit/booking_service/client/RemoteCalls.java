package tn.esprit.booking_service.client;

import feign.FeignException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cloud.client.circuitbreaker.CircuitBreakerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.function.Supplier;

/** Appel a un autre service, protege par un coupe-circuit : 503 s'il est en panne, trop lent ou absent d'Eureka. */
@Slf4j
@Component
@RequiredArgsConstructor
public class RemoteCalls {

    private final CircuitBreakerFactory<?, ?> breakers;

    public <T> T call(String service, Supplier<T> request) {
        return breakers.create(service).run(request, e -> {
            if (e instanceof FeignException.FeignClientException refused) {
                throw refused; // 4xx : le service a repondu, a l'appelant de l'interpreter
            }
            log.error("{} : {}", service, e.toString());
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Service temporairement indisponible");
        });
    }
}
