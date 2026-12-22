package com.campusride.meeting.infrastructure.persistence;

import lombok.*;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import java.time.Instant;

@Document(collection = "attachments")
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class AttachmentDocument {
    @Id private String id;
    private String conversationId;
    private String uploaderId;
    private String contentType;
    private long size;
    private byte[] data;
    private Instant createdAt;
}
