package com.campusride.notification.infrastructure.persistence;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;

/** Identifiants des evenements deja traites (idempotence des consommateurs RabbitMQ). */
@Entity
@Table(name = "processed_events")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor
public class ProcessedEventEntity {
    @Id
    private String eventId;
    private Instant processedAt;
}
