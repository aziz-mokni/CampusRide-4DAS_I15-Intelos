package com.campusride.trip.presentation;

import com.campusride.trip.application.usecase.*;
import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.exception.BusinessConflictException;
import com.campusride.trip.domain.exception.ForbiddenOperationException;
import com.campusride.trip.domain.exception.ResourceNotFoundException;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.infrastructure.security.SecurityConfig;
import com.campusride.trip.presentation.controller.TripController;
import com.campusride.trip.presentation.exception.GlobalExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(TripController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class TripControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private CreateLocationUseCase createLocation;
    @MockitoBean
    private ListLocationsUseCase listLocations;
    @MockitoBean
    private PublishTripUseCase publishTrip;
    @MockitoBean
    private SearchTripsUseCase searchTrips;
    @MockitoBean
    private ListMyTripsUseCase listMyTrips;
    @MockitoBean
    private GetTripUseCase getTrip;
    @MockitoBean
    private UpdateTripUseCase updateTrip;

    private final Location dep = Location.builder().id("loc-1").campus("ESPRIT").ville("Ariana").adresse("Ghazela").build();
    private final Location arr = Location.builder().id("loc-2").campus("INSAT").ville("Tunis").adresse("Centre Urbain").build();

    @Test
    void requestWithoutJwtReturns401() throws Exception {
        mockMvc.perform(get("/api/v1/trips"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void createLocationRejectsHtmlAndTooLongNames() throws Exception {
        for (String body : List.of(
                "{\"campus\":\"<img src=x onerror=alert(1)>\",\"ville\":\"Ariana\",\"adresse\":\"Ghazela\"}",
                "{\"ville\":\"" + "x".repeat(256) + "\",\"adresse\":\"Ghazela\"}")) {
            mockMvc.perform(post("/api/v1/trips/locations")
                            .with(jwt().jwt(j -> j.subject("user-1")))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isBadRequest());
        }
    }

    @Test
    void createLocationAcceptsMissingCampus() throws Exception {
        when(createLocation.execute(null, "Ariana", "Ghazela", null, null)).thenReturn(dep);

        mockMvc.perform(post("/api/v1/trips/locations")
                        .with(jwt().jwt(j -> j.subject("user-1")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ville\":\"Ariana\",\"adresse\":\"Ghazela\"}"))
                .andExpect(status().isCreated());
    }

    @Test
    void createLocationReturns201WithLocationHeader() throws Exception {
        when(createLocation.execute("ESPRIT", "Ariana", "Ghazela", null, null)).thenReturn(dep);

        mockMvc.perform(post("/api/v1/trips/locations")
                        .with(jwt().jwt(j -> j.subject("user-1")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"campus":"ESPRIT","ville":"Ariana","adresse":"Ghazela"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "http://localhost/api/v1/trips/locations/loc-1"))
                .andExpect(jsonPath("$.id").value("loc-1"))
                .andExpect(jsonPath("$.campus").value("ESPRIT"));
    }

    @Test
    void publishTripReturns201AndUsesJwtSubjectAsDriverId() throws Exception {
        Trip trip = Trip.builder()
                .id("t-1").driverId("driver-42").departure(dep).arrival(arr)
                .date(Instant.parse("2027-01-15T08:00:00Z")).places(3)
                .prix(new BigDecimal("5.00")).status(TripStatus.PUBLISHED).build();

        when(publishTrip.execute(eq("driver-42"), eq("loc-1"), eq("loc-2"), any(), eq(3), eq(new BigDecimal("5.00"))))
                .thenReturn(trip);

        mockMvc.perform(post("/api/v1/trips")
                        .with(jwt().jwt(j -> j.subject("driver-42")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "departureId":"loc-1",
                                  "arrivalId":"loc-2",
                                  "date":"2027-01-15T08:00:00Z",
                                  "places":3,
                                  "prix":5.00
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "http://localhost/api/v1/trips/t-1"))
                .andExpect(jsonPath("$.driverId").value("driver-42"))
                .andExpect(jsonPath("$.status").value("PUBLISHED"));
    }

    @Test
    void publishTripWithInvalidPlacesReturns400ProblemDetail() throws Exception {
        mockMvc.perform(post("/api/v1/trips")
                        .with(jwt().jwt(j -> j.subject("driver-42")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "departureId":"loc-1",
                                  "arrivalId":"loc-2",
                                  "date":"2027-01-15T08:00:00Z",
                                  "places":0,
                                  "prix":5.00
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.type").value("https://campusride.tn/problems/validation-error"))
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void searchTripsReturns200() throws Exception {
        Trip trip = Trip.builder()
                .id("t-1").driverId("driver-42").departure(dep).arrival(arr)
                .date(Instant.parse("2027-01-15T08:00:00Z")).places(2)
                .prix(new BigDecimal("4.00")).status(TripStatus.PUBLISHED).build();
        when(searchTrips.execute(eq("ESPRIT"), isNull(), isNull(), eq(new BigDecimal("10")), eq(0), eq(20)))
                .thenReturn(List.of(trip));

        mockMvc.perform(get("/api/v1/trips")
                        .param("from", "ESPRIT")
                        .param("maxPrice", "10")
                        .with(jwt().jwt(j -> j.subject("passenger-1"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value("t-1"))
                .andExpect(jsonPath("$[0].status").value("PUBLISHED"));
    }

    @Test
    void myTripsReturns200AcrossStatuses() throws Exception {
        Trip completed = Trip.builder()
                .id("t-2").driverId("driver-42").departure(dep).arrival(arr)
                .date(Instant.parse("2026-01-15T08:00:00Z")).places(2)
                .prix(new BigDecimal("4.00")).status(TripStatus.COMPLETED).build();
        when(listMyTrips.execute(eq("kc-sub"), isNull(), isNull(), isNull(), isNull(), isNull(), eq(0), eq(20)))
                .thenReturn(List.of(completed));

        mockMvc.perform(get("/api/v1/trips/mine")
                        .with(jwt().jwt(j -> j.subject("kc-sub"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value("t-2"))
                .andExpect(jsonPath("$[0].status").value("COMPLETED"));
    }

    @Test
    void getMissingTripReturns404ProblemDetail() throws Exception {
        when(getTrip.execute("unknown")).thenThrow(new ResourceNotFoundException("Trip not found: unknown"));

        mockMvc.perform(get("/api/v1/trips/unknown")
                        .with(jwt().jwt(j -> j.subject("user-1"))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.type").value("https://campusride.tn/problems/not-found"))
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void patchByOtherUserReturns403ProblemDetail() throws Exception {
        when(updateTrip.execute(eq("t-1"), eq("other"), eq(false), isNull(), eq(2), isNull(), isNull(), isNull(), isNull()))
                .thenThrow(new ForbiddenOperationException("Forbidden"));

        mockMvc.perform(patch("/api/v1/trips/t-1")
                        .with(jwt().jwt(j -> j.subject("other")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"places":2}
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value("https://campusride.tn/problems/forbidden"))
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    void patchCancelledTripReturns409ProblemDetail() throws Exception {
        when(updateTrip.execute(eq("t-1"), eq("driver-42"), eq(false), isNull(), eq(2), isNull(), isNull(), isNull(), isNull()))
                .thenThrow(new BusinessConflictException("Trip cannot be modified when status is CANCELLED"));

        mockMvc.perform(patch("/api/v1/trips/t-1")
                        .with(jwt().jwt(j -> j.subject("driver-42")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"places":2}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.type").value("https://campusride.tn/problems/conflict"))
                .andExpect(jsonPath("$.status").value(409));
    }
}
