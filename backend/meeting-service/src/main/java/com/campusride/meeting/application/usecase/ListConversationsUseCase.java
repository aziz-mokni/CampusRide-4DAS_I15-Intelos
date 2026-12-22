package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.port.ConversationRepository;

import java.util.Comparator;
import java.util.List;

public class ListConversationsUseCase {

    private final ConversationRepository conversations;

    public ListConversationsUseCase(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    /** Conversations non supprimees par l'utilisateur, la plus recente en premier. */
    public List<Conversation> execute(String userId) {
        return conversations.findByParticipantId(userId).stream()
                .filter(c -> c.isVisibleTo(userId))
                .sorted(Comparator.comparing(Conversation::lastActivityAt).reversed())
                .toList();
    }
}
