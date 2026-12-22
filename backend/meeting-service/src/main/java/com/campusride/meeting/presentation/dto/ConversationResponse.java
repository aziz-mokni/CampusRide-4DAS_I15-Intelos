package com.campusride.meeting.presentation.dto;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import java.time.Instant;
import java.util.List;

/** messageCount, lastMessage et lastMessageAt sont calcules du point de vue de l'utilisateur connecte. */
public record ConversationResponse(String id, String tripId, List<String> participantIds, int messageCount,
                                   String lastMessage, Instant lastMessageAt) {

    public static ConversationResponse from(Conversation c, String userId) {
        List<Message> visible = c.visibleMessages(userId);
        Message last = visible.isEmpty() ? null : visible.get(visible.size() - 1);
        return new ConversationResponse(c.getId(), c.getTripId(), c.getParticipantIds(), visible.size(),
                last == null ? null : last.preview(), last == null ? null : last.getSentAt());
    }
}
