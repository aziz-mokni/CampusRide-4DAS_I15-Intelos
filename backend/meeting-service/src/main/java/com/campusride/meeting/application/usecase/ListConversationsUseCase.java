package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.port.ConversationRepository;

import java.util.List;

public class ListConversationsUseCase {

    private final ConversationRepository conversations;

    public ListConversationsUseCase(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    public List<Conversation> execute(String userId) {
        return conversations.findByParticipantId(userId);
    }
}
