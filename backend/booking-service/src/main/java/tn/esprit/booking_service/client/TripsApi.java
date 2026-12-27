package tn.esprit.booking_service.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.math.BigDecimal;

/** Service Trajets, trouve par son nom dans Eureka (lb://TRIPS) sauf si clients.trips.url est renseigne. */
@FeignClient(name = "TRIPS", url = "${clients.trips.url:}")
public interface TripsApi {

    @GetMapping("/api/v1/trips/{id}")
    TripPayload trip(@PathVariable("id") String id);

    /** Sous-ensemble de la reponse du trip-service (TripResponse) : les autres champs sont ignores. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record TripPayload(String id, BigDecimal prix, int places, String status) {
    }
}
