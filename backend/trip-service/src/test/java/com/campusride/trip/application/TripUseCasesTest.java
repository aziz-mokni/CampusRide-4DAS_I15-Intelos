package com.campusride.trip.application;

import com.campusride.trip.application.usecase.CreateLocationUseCase;
import com.campusride.trip.application.usecase.ListMyTripsUseCase;
import com.campusride.trip.application.usecase.PublishTripUseCase;
import com.campusride.trip.application.usecase.UpdateTripUseCase;
import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.exception.BusinessConflictException;
import com.campusride.trip.domain.exception.ForbiddenOperationException;
import com.campusride.trip.domain.exception.ResourceNotFoundException;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.DriverDirectory;
import com.campusride.trip.domain.port.LocationRepository;
import com.campusride.trip.domain.port.TripEventPublisher;
import com.campusride.trip.domain.port.TripRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TripUseCasesTest {

    @Mock
    private TripRepository tripRepository;
    @Mock
    private LocationRepository locationRepository;
    @Mock
    private DriverDirectory driverDirectory;
    @Mock
    private TripEventPublisher eventPublisher;

    private CreateLocationUseCase createLocationUseCase;
    private PublishTripUseCase publishTripUseCase;
    private ListMyTripsUseCase listMyTripsUseCase;
    private UpdateTripUseCase updateTripUseCase;

    private final Location dep = Location.builder().id("loc-1").campus("ESPRIT").ville("Ariana").adresse("Ghazela").build();
    private final Location arr = Location.builder().id("loc-2").campus("INSAT").ville("Tunis").adresse("Centre Urbain").build();

    @BeforeEach
    void setUp() {
        createLocationUseCase = new CreateLocationUseCase(locationRepository);
        publishTripUseCase = new PublishTripUseCase(tripRepository, locationRepository, driverDirectory);
        listMyTripsUseCase = new ListMyTripsUseCase(tripRepository, driverDirectory);
        updateTripUseCase = new UpdateTripUseCase(tripRepository, locationRepository, eventPublisher, driverDirectory);
    }

    @Test
    void publishTripSucceedsForVerifiedDriver() {
        // resolveVerifiedDriverId retourne l'id interne quand le conducteur est vérifié
        when(driverDirectory.resolveVerifiedDriverId("driver-1")).thenReturn("user-db-id");
        when(locationRepository.findById("loc-1")).thenReturn(Optional.of(dep));
        when(locationRepository.findById("loc-2")).thenReturn(Optional.of(arr));
        when(tripRepository.save(any())).thenAnswer(inv -> {
            Trip t = inv.getArgument(0);
            t.setId("t-100");
            return t;
        });

        Trip created = publishTripUseCase.execute(
                "driver-1", "loc-1", "loc-2",
                Instant.parse("2026-12-10T08:00:00Z"), 3, new BigDecimal("5.00"));

        assertEquals("t-100", created.getId());
        assertEquals(TripStatus.PUBLISHED, created.getStatus());
        assertEquals(3, created.getPlaces());
        // driverId stocké = id interne (pas le keycloakId)
        assertEquals("user-db-id", created.getDriverId());
    }

    @Test
    void publishTripRejectsUnverifiedDriver() {
        // resolveVerifiedDriverId retourne null quand le conducteur n'a pas de véhicule
        when(driverDirectory.resolveVerifiedDriverId("driver-1")).thenReturn(null);

        assertThrows(ForbiddenOperationException.class, () ->
                publishTripUseCase.execute("driver-1", "loc-1", "loc-2",
                        Instant.parse("2026-12-10T08:00:00Z"), 3, new BigDecimal("5.00")));
        verifyNoInteractions(tripRepository);
    }

    @Test
    void publishTripRejectsUnknownLocation() {
        when(driverDirectory.resolveVerifiedDriverId("driver-1")).thenReturn("user-db-id");
        when(locationRepository.findById("loc-1")).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                publishTripUseCase.execute("driver-1", "loc-1", "loc-2",
                        Instant.parse("2026-12-10T08:00:00Z"), 3, new BigDecimal("5.00")));
    }

    @Test
    void updateTripRejectsOtherUser() {
        Trip existing = Trip.builder().id("t-1").driverId("driver-1").status(TripStatus.PUBLISHED)
                .departure(dep).arrival(arr).places(2).prix(BigDecimal.TEN).date(Instant.now()).build();
        when(tripRepository.findById("t-1")).thenReturn(Optional.of(existing));
        when(driverDirectory.resolveUserId("other-user")).thenReturn("other-db-id");

        assertThrows(ForbiddenOperationException.class, () ->
                updateTripUseCase.execute("t-1", "other-user", false, null, 1, null, null, null, null));
    }

    @Test
    void cancelTripPublishesTripCancelledEvent() {
        Trip existing = Trip.builder().id("t-1").driverId("user-db-id").status(TripStatus.PUBLISHED)
                .departure(dep).arrival(arr).places(2).prix(BigDecimal.TEN).date(Instant.now()).build();
        when(tripRepository.findById("t-1")).thenReturn(Optional.of(existing));
        when(driverDirectory.resolveUserId("driver-1")).thenReturn("user-db-id");
        when(tripRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        Trip updated = updateTripUseCase.execute("t-1", "driver-1", false, null, null, null, null, null, TripStatus.CANCELLED);

        assertEquals(TripStatus.CANCELLED, updated.getStatus());
        verify(eventPublisher).publishTripCancelled("t-1", "user-db-id");
    }

    @Test
    void updatingAlreadyCompletedTripThrowsConflict() {
        Trip existing = Trip.builder().id("t-1").driverId("driver-1").status(TripStatus.COMPLETED)
                .departure(dep).arrival(arr).places(2).prix(BigDecimal.TEN).date(Instant.now()).build();
        when(tripRepository.findById("t-1")).thenReturn(Optional.of(existing));
        when(driverDirectory.resolveUserId("driver-1")).thenReturn("driver-1");

        assertThrows(BusinessConflictException.class, () ->
                updateTripUseCase.execute("t-1", "driver-1", false, null, 1, null, null, null, null));
    }

    @Test
    void createLocationReturnsExistingWithoutDuplicate() {
        when(locationRepository.findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase("ESPRIT", "Ariana", "Ghazela"))
                .thenReturn(Optional.of(dep));

        Location result = createLocationUseCase.execute("  ESPRIT ", " Ariana ", " Ghazela ", null, null);

        assertEquals("loc-1", result.getId());
        verify(locationRepository, never()).save(any());
    }

    @Test
    void createLocationSavesWhenNotFound() {
        when(locationRepository.findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase("INSAT", "Tunis", "Centre Urbain"))
                .thenReturn(Optional.empty());
        when(locationRepository.save(any())).thenReturn(arr);

        Location result = createLocationUseCase.execute("INSAT", "Tunis", "Centre Urbain", 36.84, 10.2);

        assertEquals("loc-2", result.getId());
        verify(locationRepository).save(any());
    }

    @Test
    void createLocationStoresMissingCampusAsEmpty() {
        when(locationRepository.findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase("", "Tunis", "Centre Urbain"))
                .thenReturn(Optional.empty());
        when(locationRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        assertEquals("", createLocationUseCase.execute(null, "Tunis", "Centre Urbain", null, null).getCampus());
    }

    @Test
    void createLocationFillsMissingCoordinatesOnExistingPlace() {
        Location bare = Location.builder().id("loc-9").campus("ESPRIT").ville("Ariana").adresse("Ghazela").build();
        when(locationRepository.findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase("ESPRIT", "Ariana", "Ghazela"))
                .thenReturn(Optional.of(bare));
        when(locationRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        Location result = createLocationUseCase.execute("ESPRIT", "Ariana", "Ghazela", 36.899, 10.19);

        assertEquals(36.899, result.getLatitude());
        assertEquals(10.19, result.getLongitude());
    }

    @Test
    void createLocationNeverMovesAPlaceThatHasCoordinates() {
        Location placed = Location.builder().id("loc-9").campus("ESPRIT").ville("Ariana").adresse("Ghazela")
                .latitude(36.899).longitude(10.19).build();
        when(locationRepository.findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase("ESPRIT", "Ariana", "Ghazela"))
                .thenReturn(Optional.of(placed));

        Location result = createLocationUseCase.execute("ESPRIT", "Ariana", "Ghazela", 30.0, 9.0);

        assertEquals(36.899, result.getLatitude());
        verify(locationRepository, never()).save(any());
    }

    @Test
    void listMyTripsResolvesDriverIdAndDelegatesToRepository() {
        Trip completed = Trip.builder().id("t-2").driverId("user-db-id").status(TripStatus.COMPLETED)
                .departure(dep).arrival(arr).places(2).prix(BigDecimal.TEN).date(Instant.now()).build();
        when(driverDirectory.resolveUserId("driver-1")).thenReturn("user-db-id");
        when(tripRepository.searchByDriver("user-db-id", null, null, null, null, null, 0, 20))
                .thenReturn(java.util.List.of(completed));

        var result = listMyTripsUseCase.execute("driver-1", null, null, null, null, null, 0, 20);

        assertEquals(1, result.size());
        assertEquals(TripStatus.COMPLETED, result.get(0).getStatus());
    }

    @Test
    void listMyTripsReturnsEmptyWhenUserProfileMissing() {
        when(driverDirectory.resolveUserId("unknown")).thenReturn(null);

        assertTrue(listMyTripsUseCase.execute("unknown", null, null, null, null, null, 0, 20).isEmpty());
        verifyNoInteractions(tripRepository);
    }

    @Test
    void createLocationRejectsHalfACoordinatePair() {
        assertThrows(IllegalArgumentException.class, () ->
                createLocationUseCase.execute("ESPRIT", "Ariana", "Ghazela", 36.9, null));
    }
}
