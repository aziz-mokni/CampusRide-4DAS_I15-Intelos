package com.campusride.meeting.domain.model;

import lombok.*;
import java.time.Instant;

/** Photo envoyee dans une conversation (stockee a part pour ne pas alourdir le document de la conversation). */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class Attachment {
    private String id;
    private String conversationId;
    private String uploaderId;
    private String contentType;
    private long size;
    private byte[] data;
    private Instant createdAt;
}
