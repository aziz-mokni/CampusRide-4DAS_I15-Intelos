package com.campusride.trip.infrastructure.messaging;

import org.springframework.amqp.core.*;
import org.springframework.amqp.support.converter.JacksonJsonMessageConverter;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class RabbitConfig {

    public static final String EXCHANGE = "covoiturage.events";
    public static final String QUEUE = "trip.queue";

    /** Evenements consommes par trip-service (section 6.2 et 7.2 du dossier technique). */
    public static final List<String> ROUTING_KEYS = List.of(
            "booking.created",
            "booking.cancelled",
            "user.blocked"
    );

    @Bean
    public TopicExchange eventsExchange() {
        return new TopicExchange(EXCHANGE, true, false);
    }

    @Bean
    public Queue tripQueue() {
        return QueueBuilder.durable(QUEUE).build();
    }

    @Bean
    public Declarables tripBindings(Queue tripQueue, TopicExchange eventsExchange) {
        List<Binding> bindings = ROUTING_KEYS.stream()
                .map(key -> BindingBuilder.bind(tripQueue).to(eventsExchange).with(key))
                .toList();
        return new Declarables(bindings);
    }

    /** Messages JSON (Jackson 3, Spring Boot 4). */
    @Bean
    public MessageConverter jsonMessageConverter() {
        return new JacksonJsonMessageConverter();
    }
}
