package tn.esprit.booking_service.client;

import org.slf4j.MDC;
import tn.esprit.booking_service.trace.CallTraceFilter;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import tn.esprit.booking_service.dto.TripInfo;
import tn.esprit.booking_service.exception.NotFoundException;

import java.math.BigDecimal;

/**
 * Vrai client du service Trajets (trip-service), actif quand FAKE_TRIPS_ENABLED=false.
 * Appelle GET /api/v1/trips/{id} sur l'URL configuree par clients.trips.url (TRIPS_URL).
 */
@Component
@ConditionalOnProperty(name = "fake.trips.enabled", havingValue = "false")
public class RemoteTripClient implements TripClient {

    private final RestClient restClient;

    public RemoteTripClient(@Value("${clients.trips.url:http://localhost:8082}") String baseUrl) {
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestInterceptor((request, body, execution) -> {
                    String trace = MDC.get(CallTraceFilter.KEY);
                    if (trace != null) {
                        request.getHeaders().set(CallTraceFilter.HEADER, trace);
                    }
                    // Propage le JWT de la requete entrante : trip-service exige un token quand SECURITY_ENABLED=true
                    if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
                        String auth = attrs.getRequest().getHeader(HttpHeaders.AUTHORIZATION);
                        if (auth != null) {
                            request.getHeaders().set(HttpHeaders.AUTHORIZATION, auth);
                        }
                    }
                    return execution.execute(request, body);
                })
                .build();
    }

    @Override
    public TripInfo getTrip(String tripId) {
        try {
            TripPayload trip = restClient.get()
                    .uri("/api/v1/trips/{id}", tripId)
                    .retrieve()
                    .body(TripPayload.class);
            if (trip == null) {
                throw new NotFoundException("Trajet introuvable : " + tripId);
            }
            return new TripInfo(trip.id(), trip.prix(), trip.places(), trip.status());
        } catch (HttpClientErrorException.NotFound e) {
            throw new NotFoundException("Trajet introuvable : " + tripId);
        }
    }

    /** Sous-ensemble de la reponse du trip-service (TripResponse) : les autres champs sont ignores. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record TripPayload(String id, BigDecimal prix, int places, String status) {
    }
}