package com.campusride.meeting.presentation.dto;

import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.domain.model.MessageType;
import java.time.Instant;
import java.util.List;

public record MessageResponse(String id, String senderId, String type, String text, String attachmentId,
                              Double latitude, Double longitude, Instant sentAt, Instant editedAt,
                              boolean deleted, List<String> readBy) {

    public static MessageResponse from(Message m) {
        MessageType type = m.getType() == null ? MessageType.TEXT : m.getType();
        return new MessageResponse(m.getId(), m.getSenderId(), type.name(), m.getText(), m.getAttachmentId(),
                m.getLatitude(), m.getLongitude(), m.getSentAt(), m.getEditedAt(), m.isDeleted(),
                m.getReadBy() == null ? List.of() : List.copyOf(m.getReadBy()));
    }
}
