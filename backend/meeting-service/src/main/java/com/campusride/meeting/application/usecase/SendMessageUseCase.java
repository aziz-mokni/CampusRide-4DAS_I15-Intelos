package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.exception.ForbiddenOperationException;
import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import com.campusride.meeting.domain.model.Attachment;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.domain.model.MessageType;
import com.campusride.meeting.domain.port.AttachmentRepository;
import com.campusride.meeting.domain.port.ConversationRepository;
import com.campusride.meeting.domain.port.MessageEventPublisher;
import lombok.extern.slf4j.Slf4j;

@Slf4j
public class SendMessageUseCase {

    private final ConversationRepository conversations;
    private final AttachmentRepository attachments;
    private final MessageEventPublisher events;

    public SendMessageUseCase(ConversationRepository conversations, AttachmentRepository attachments,
                              MessageEventPublisher events) {
        this.conversations = conversations;
        this.attachments = attachments;
        this.events = events;
    }

    public Message execute(String conversationId, String senderId, MessageType type, String text,
                           String attachmentId, Double latitude, Double longitude) {
        Conversation c = conversations.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation " + conversationId + " not found"));
        if (!c.isParticipant(senderId)) {
            throw new ForbiddenOperationException("You are not a participant of this conversation");
        }
        if (type == MessageType.IMAGE) {
            Attachment a = attachmentId == null ? null : attachments.findById(attachmentId).orElse(null);
            if (a == null || !conversationId.equals(a.getConversationId()) || !senderId.equals(a.getUploaderId())) {
                throw new IllegalArgumentException("Unknown attachment " + attachmentId);
            }
        }
        Message message = c.addMessage(senderId, type, text, attachmentId, latitude, longitude);
        conversations.save(c);
        notifyOthers(c, senderId, message);
        return message;
    }

    /** Une notification par destinataire ; un echec RabbitMQ ne doit jamais empecher l'envoi du message. */
    private void notifyOthers(Conversation c, String senderId, Message message) {
        for (String participant : c.getParticipantIds()) {
            if (participant.equals(senderId)) continue;
            try {
                events.messageReceived(participant, c.getId(), message.preview());
            } catch (RuntimeException e) {
                log.warn("Notification for conversation {} not published: {}", c.getId(), e.toString());
            }
        }
    }
}
