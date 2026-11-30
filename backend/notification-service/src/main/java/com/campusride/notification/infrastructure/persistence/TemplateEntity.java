package com.campusride.notification.infrastructure.persistence;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "templates")
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class TemplateEntity {
    @Id @Column(length = 40)
    private String code;
    private String subject;
    @Column(length = 2000)
    private String body;
}
