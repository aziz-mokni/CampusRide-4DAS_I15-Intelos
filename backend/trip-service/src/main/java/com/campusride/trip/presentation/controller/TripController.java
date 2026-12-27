package com.campusride.trip.presentation.controller;

import com.campusride.trip.application.usecase.*;
import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.presentation.dto.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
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
    @Operation(summary = "Créer un lieu de départ ou d'arrivée")
    @ApiResponse(responseCode = "201", description = "Lieu créé")
    @ApiResponse(responseCode = "400", description = "Champ manquant ou invalide")
    public ResponseEntity<LocationResponse> createLocation(@Valid @RequestBody CreateLocationRequest request) {
        Location created = createLocation.execute(
                request.campus(), request.ville(), request.adresse(), request.latitude(), request.longitude());
        URI locationUri = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}").buildAndExpand(created.getId()).toUri();
        return ResponseEntity.created(locationUri).body(LocationResponse.from(created));
    }

    @GetMapping("/locations")
    @Operation(summary = "Lister les lieux disponibles")
    @ApiResponse(responseCode = "200", description = "Lieux")
    public List<LocationResponse> listLocations() {
        return listLocations.execute().stream().map(LocationResponse::from).toList();
    }

    @PostMapping
    @Operation(summary = "Publier un trajet (conducteur vérifié)")
    @ApiResponse(responseCode = "201", description = "Trajet publié")
    @ApiResponse(responseCode = "400", description = "Champ invalide, ou lieux de départ et d'arrivée identiques")
    @ApiResponse(responseCode = "403", description = "Compte bloqué, sans profil ou sans véhicule")
    @ApiResponse(responseCode = "404", description = "Lieu de départ ou d'arrivée inconnu")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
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
    @Operation(summary = "Rechercher des trajets publiés")
    @ApiResponse(responseCode = "200", description = "Trajets trouvés, liste vide si aucun")
    @ApiResponse(responseCode = "400", description = "Filtre ou pagination invalide")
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
    @Operation(summary = "Lister mes trajets en tant que conducteur, tous statuts confondus")
    @ApiResponse(responseCode = "200", description = "Mes trajets, liste vide si aucun")
    @ApiResponse(responseCode = "400", description = "Filtre ou pagination invalide")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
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
    @Operation(summary = "Détail d'un trajet")
    @ApiResponse(responseCode = "200", description = "Trajet")
    @ApiResponse(responseCode = "404", description = "Trajet inconnu")
    public TripResponse getById(@PathVariable String id) {
        return TripResponse.from(getTrip.execute(id));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Modifier, annuler ou terminer un trajet (conducteur ou administrateur)")
    @ApiResponse(responseCode = "200", description = "Trajet modifié")
    @ApiResponse(responseCode = "400", description = "Champ ou statut invalide")
    @ApiResponse(responseCode = "403", description = "Trajet d'un autre conducteur")
    @ApiResponse(responseCode = "404", description = "Trajet ou lieu inconnu")
    @ApiResponse(responseCode = "409", description = "Trajet déjà annulé ou terminé, ou modifié en même temps")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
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
