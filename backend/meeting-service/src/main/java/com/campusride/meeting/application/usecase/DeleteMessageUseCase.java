package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.port.ConversationRepository;

public class DeleteMessageUseCase {

    private final ConversationRepository conversations;

    public DeleteMessageUseCase(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    /** Seul l'auteur peut supprimer son message (supprime pour les deux participants). */
    public void execute(String conversationId, String userId, String messageId) {
        Conversation c = conversations.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation " + conversationId + " not found"));
        c.deleteMessage(userId, messageId);
        conversations.save(c);
    }
}
