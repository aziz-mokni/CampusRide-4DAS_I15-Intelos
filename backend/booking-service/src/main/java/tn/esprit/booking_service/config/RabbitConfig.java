package tn.esprit.booking_service.config;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.support.converter.JacksonJsonMessageConverter;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RabbitConfig {
    public static final String DEBUG_QUEUE = "debug.all-events"; // temporaire

    public static final String EXCHANGE = "covoiturage.events";

    public static final String SEATS_RESERVED_QUEUE = "booking.seats-reserved";
    public static final String SEATS_REJECTED_QUEUE = "booking.seats-rejected";
    public static final String FAKE_TRIPS_QUEUE = "fake-trips.booking-created"; // temporaire

    @Bean
    public TopicExchange eventsExchange() {
        return new TopicExchange(EXCHANGE);
    }

    @Bean
    public JacksonJsonMessageConverter jsonMessageConverter() {
        return new JacksonJsonMessageConverter();
    }

    @Bean
    public Queue seatsReservedQueue() { return new Queue(SEATS_RESERVED_QUEUE, true); }

    @Bean
    public Queue seatsRejectedQueue() { return new Queue(SEATS_REJECTED_QUEUE, true); }

    @Bean
    public Binding seatsReservedBinding() {
        return BindingBuilder.bind(seatsReservedQueue()).to(eventsExchange()).with("seats.reserved");
    }

    @Bean
    public Binding seatsRejectedBinding() {
        return BindingBuilder.bind(seatsRejectedQueue()).to(eventsExchange()).with("seats.rejected");
    }

    // ---- Faux service Trajets : actif seulement si fake.trips.enabled=true (défaut) ----
    @Bean
    @ConditionalOnProperty(name = "fake.trips.enabled", havingValue = "true", matchIfMissing = true)
    public Queue fakeTripsQueue() { return new Queue(FAKE_TRIPS_QUEUE, true); }

    @Bean
    @ConditionalOnProperty(name = "fake.trips.enabled", havingValue = "true", matchIfMissing = true)
    public Binding fakeTripsBinding() {
        return BindingBuilder.bind(fakeTripsQueue()).to(eventsExchange()).with("booking.created");
    }

    @Bean
    public Queue debugQueue() { return new Queue(DEBUG_QUEUE, true); }

    @Bean
    public Binding debugBinding() {
        return BindingBuilder.bind(debugQueue()).to(eventsExchange()).with("#"); // # = tous les événements
    }
}