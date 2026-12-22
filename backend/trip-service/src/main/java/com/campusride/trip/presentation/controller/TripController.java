package com.campusride.trip.presentation.controller;

import com.campusride.trip.application.usecase.*;
import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.presentation.dto.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.math.BigDecimal;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/v1/trips")
@Tag(name = "Trips")
@RequiredArgsConstructor
public class TripController {

    /** Identifiant utilise uniquement quand security.enabled=false (dev sans Keycloak). */
    private static final String DEV_DRIVER_ID = "dev-driver-001";

    @Value("${security.enabled:true}")
    private boolean securityEnabled;

    private final CreateLocationUseCase createLocation;
    private final ListLocationsUseCase listLocations;
    private final PublishTripUseCase publishTrip;
    private final SearchTripsUseCase searchTrips;
    private final ListMyTripsUseCase listMyTrips;
    private final GetTripUseCase getTrip;
    private final UpdateTripUseCase updateTrip;

    @PostMapping("/locations")
    @Operation(summary = "Creer un lieu de depart ou d'arrivee (201, 400, 401)")
    public ResponseEntity<LocationResponse> createLocation(@Valid @RequestBody CreateLocationRequest request) {
        Location created = createLocation.execute(
                request.campus(), request.ville(), request.adresse(), request.latitude(), request.longitude());
        URI locationUri = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}").buildAndExpand(created.getId()).toUri();
        return ResponseEntity.created(locationUri).body(LocationResponse.from(created));
    }

    @GetMapping("/locations")
    @Operation(summary = "Lister les lieux disponibles (200, 401)")
    public List<LocationResponse> listLocations() {
        return listLocations.execute().stream().map(LocationResponse::from).toList();
    }

    @PostMapping
    @Operation(summary = "Publier un trajet - conducteur verifie (201, 400, 401, 403)")
    public ResponseEntity<TripResponse> publish(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody CreateTripRequest request) {
        Trip created = publishTrip.execute(
                resolveDriverId(jwt),
                request.departureId(),
                request.arrivalId(),
                request.date(),
                request.places(),
                request.prix()
        );
        URI locationUri = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}").buildAndExpand(created.getId()).toUri();
        return ResponseEntity.created(locationUri).body(TripResponse.from(created));
    }

    @GetMapping
    @Operation(summary = "Rechercher des trajets PUBLISHED (200, 400)")
    public List<TripResponse> search(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        if (maxPrice != null && maxPrice.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("maxPrice must be 0 or greater");
        }
        return searchTrips.execute(from, to, date, maxPrice, page, size)
                .stream()
                .map(TripResponse::from)
                .toList();
    }

    @GetMapping("/mine")
    @Operation(summary = "Lister mes trajets en tant que conducteur, tous statuts confondus (200, 400, 401)")
    public List<TripResponse> myTrips(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(required = false) TripStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        if (maxPrice != null && maxPrice.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("maxPrice must be 0 or greater");
        }
        return listMyTrips.execute(resolveDriverId(jwt), from, to, date, maxPrice, status, page, size)
                .stream()
                .map(TripResponse::from)
                .toList();
    }

    @GetMapping("/{id}")
    @Operation(summary = "Detail d'un trajet (200, 401, 404)")
    public TripResponse getById(@PathVariable String id) {
        return TripResponse.from(getTrip.execute(id));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Modifier, annuler ou terminer un trajet (200, 400, 401, 403, 404, 409)")
    public TripResponse update(
            @AuthenticationPrincipal Jwt jwt,
            Authentication authentication,
            @PathVariable String id,
            @Valid @RequestBody UpdateTripRequest request) {
        boolean isAdmin = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
        Trip updated = updateTrip.execute(
                id,
                resolveDriverId(jwt),
                isAdmin,
                request.date(),
                request.places(),
                request.prix(),
                request.departureId(),
                request.arrivalId(),
                request.status()
        );
        return TripResponse.from(updated);
    }

    private String resolveDriverId(Jwt jwt) {
        if (jwt != null) {
            return jwt.getSubject();
        }
        // N'autorise DEV_DRIVER_ID que si security.enabled=false ; sinon null -> 403
        return securityEnabled ? null : DEV_DRIVER_ID;
    }
}
