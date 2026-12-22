package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.exception.ForbiddenOperationException;
import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import com.campusride.meeting.domain.model.Attachment;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.port.AttachmentRepository;
import com.campusride.meeting.domain.port.ConversationRepository;

import java.time.Instant;

public class UploadAttachmentUseCase {

    public static final int MAX_BYTES = 5 * 1024 * 1024;

    private final ConversationRepository conversations;
    private final AttachmentRepository attachments;

    public UploadAttachmentUseCase(ConversationRepository conversations, AttachmentRepository attachments) {
        this.conversations = conversations;
        this.attachments = attachments;
    }

    public Attachment execute(String conversationId, String userId, byte[] data) {
        Conversation c = conversations.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation " + conversationId + " not found"));
        if (!c.isParticipant(userId)) {
            throw new ForbiddenOperationException("You are not a participant of this conversation");
        }
        if (data == null || data.length == 0) {
            throw new IllegalArgumentException("Empty file");
        }
        if (data.length > MAX_BYTES) {
            throw new IllegalArgumentException("Image too large (5 MB maximum)");
        }
        // Le type est deduit du contenu, jamais de ce que declare le client.
        String contentType = sniff(data);
        if (contentType == null) {
            throw new IllegalArgumentException("Unsupported image format (JPEG, PNG, GIF or WebP)");
        }
        return attachments.save(Attachment.builder()
                .conversationId(conversationId).uploaderId(userId)
                .contentType(contentType).size(data.length).data(data)
                .createdAt(Instant.now()).build());
    }

    static String sniff(byte[] d) {
        if (d.length >= 3 && (d[0] & 0xFF) == 0xFF && (d[1] & 0xFF) == 0xD8 && (d[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (d.length >= 8 && (d[0] & 0xFF) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') return "image/png";
        if (d.length >= 6 && d[0] == 'G' && d[1] == 'I' && d[2] == 'F' && d[3] == '8') return "image/gif";
        if (d.length >= 12 && d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F'
                && d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P') return "image/webp";
        return null;
    }
}
