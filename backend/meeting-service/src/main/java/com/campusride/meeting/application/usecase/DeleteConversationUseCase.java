package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.exception.ForbiddenOperationException;
import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.port.ConversationRepository;

public class DeleteConversationUseCase {

    private final ConversationRepository conversations;

    public DeleteConversationUseCase(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    /** Supprime la conversation pour cet utilisateur seulement (comme Messenger) : l'autre participant la garde. */
    public void execute(String conversationId, String userId) {
        Conversation c = conversations.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation " + conversationId + " not found"));
        if (!c.isParticipant(userId)) {
            throw new ForbiddenOperationException("You are not a participant of this conversation");
        }
        c.clearFor(userId);
        conversations.save(c);
    }
}
