package com.campusride.meeting.infrastructure.persistence;

import lombok.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/** Message integre dans une conversation (pas de cle etrangere). */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class MessageDocument {
    private String id;
    private String senderId;
    /** TEXT / IMAGE / LOCATION ; absent des anciens messages (= TEXT). */
    private String type;
    private String text;
    private String attachmentId;
    private Double latitude;
    private Double longitude;
    private Instant sentAt;
    private Instant editedAt;
    private boolean deleted;
    @Builder.Default private List<String> readBy = new ArrayList<>();
}
