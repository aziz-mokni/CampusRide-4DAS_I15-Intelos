package com.campusride.trip.infrastructure.config;

import com.campusride.trip.application.usecase.*;
import com.campusride.trip.domain.port.*;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Les cas d'utilisation sont des classes Java pures : on les declare ici comme beans Spring.
 */
@Configuration
public class UseCaseConfig {

    @Bean
    CreateLocationUseCase createLocationUseCase(LocationRepository locations) {
        return new CreateLocationUseCase(locations);
    }

    @Bean
    ListLocationsUseCase listLocationsUseCase(LocationRepository locations) {
        return new ListLocationsUseCase(locations);
    }

    @Bean
    PublishTripUseCase publishTripUseCase(TripRepository trips, LocationRepository locations, DriverDirectory drivers) {
        return new PublishTripUseCase(trips, locations, drivers);
    }

    @Bean
    SearchTripsUseCase searchTripsUseCase(TripRepository trips) {
        return new SearchTripsUseCase(trips);
    }

    @Bean
    ListMyTripsUseCase listMyTripsUseCase(TripRepository trips, DriverDirectory drivers) {
        return new ListMyTripsUseCase(trips, drivers);
    }

    @Bean
    GetTripUseCase getTripUseCase(TripRepository trips) {
        return new GetTripUseCase(trips);
    }

    @Bean
    UpdateTripUseCase updateTripUseCase(TripRepository trips,
                                        LocationRepository locations,
                                        TripEventPublisher events,
                                        DriverDirectory drivers) {
        return new UpdateTripUseCase(trips, locations, events, drivers);
    }

    @Bean
    HandleTripEventUseCase handleTripEventUseCase(ProcessedEventRepository processed,
                                                  TripRepository trips,
                                                  TripEventPublisher events) {
        return new HandleTripEventUseCase(processed, trips, events);
    }
}
