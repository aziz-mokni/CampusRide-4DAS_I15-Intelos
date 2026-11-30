package com.campusride.notification.infrastructure.persistence;

import com.campusride.notification.domain.enums.*;
import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;

@Entity
@Table(name = "notifications", indexes = @Index(name = "idx_notifications_user", columnList = "userId"))
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class NotificationEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @Column(nullable = false)
    private String userId;

    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 40)
    private NotificationType type;

    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
    private Channel channel;

    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
    private NotificationStatus status;

    @Column(length = 2000)
    private String message;

    private Instant createdAt;
}
