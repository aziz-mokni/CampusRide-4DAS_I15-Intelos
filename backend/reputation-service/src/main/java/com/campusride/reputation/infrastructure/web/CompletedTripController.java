package com.campusride.reputation.infrastructure.web;

import com.campusride.reputation.application.CompletedTripService;
import com.campusride.reputation.domain.model.CompletedTrip;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.time.Instant;
import java.util.List;

/**
 * Completed trips are recorded from events (see TripEventsListener).
 * POST and DELETE stay for tests and for trips booked before that, admins only (see SecurityConfig).
 */
@RestController
@RequestMapping("/api/v1/completed-trips")
class CompletedTripController {

    record RecordTrip(@NotBlank String tripId, @NotBlank String driverId,
                      @NotEmpty List<@NotBlank String> passengerIds, @NotNull Instant completedAt) {}

    private final CompletedTripService trips;

    CompletedTripController(CompletedTripService trips) {
        this.trips = trips;
    }

    @Operation(summary = "Enregistrer un trajet terminé à la main (administrateur)")
    @ApiResponse(responseCode = "201", description = "Trajet enregistré")
    @ApiResponse(responseCode = "400", description = "Champ invalide")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    @ApiResponse(responseCode = "409", description = "Trajet déjà enregistré")
    @PostMapping
    ResponseEntity<CompletedTrip> record(@Valid @RequestBody RecordTrip body) {
        CompletedTrip trip = trips.record(body.tripId(), body.driverId(), body.passengerIds(), body.completedAt());
        var location = ServletUriComponentsBuilder.fromCurrentRequest().path("/{tripId}").buildAndExpand(trip.tripId()).toUri();
        return ResponseEntity.created(location).body(trip);
    }

    @Operation(summary = "Consulter un trajet terminé et la date limite des avis")
    @ApiResponse(responseCode = "200", description = "Trajet terminé")
    @ApiResponse(responseCode = "404", description = "Trajet inconnu ou non terminé")
    @GetMapping("/{tripId}")
    CompletedTrip get(@PathVariable String tripId) {
        return trips.get(tripId);
    }

    @Operation(summary = "Supprimer un trajet terminé (administrateur)")
    @ApiResponse(responseCode = "204", description = "Trajet supprimé")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    @ApiResponse(responseCode = "404", description = "Trajet inconnu")
    @DeleteMapping("/{tripId}")
    ResponseEntity<Void> delete(@PathVariable String tripId) {
        trips.delete(tripId);
        return ResponseEntity.noContent().build();
    }
}
