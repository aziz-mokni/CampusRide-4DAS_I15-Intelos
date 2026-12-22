package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.domain.port.ConversationRepository;

public class EditMessageUseCase {

    private final ConversationRepository conversations;

    public EditMessageUseCase(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    /** Seul l'auteur peut modifier un message texte. */
    public Message execute(String conversationId, String userId, String messageId, String text) {
        Conversation c = conversations.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation " + conversationId + " not found"));
        Message edited = c.editMessage(userId, messageId, text);
        conversations.save(c);
        return edited;
    }
}
