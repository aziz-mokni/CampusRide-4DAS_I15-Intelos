package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.exception.ForbiddenOperationException;
import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import com.campusride.meeting.domain.model.Attachment;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.port.AttachmentRepository;
import com.campusride.meeting.domain.port.ConversationRepository;

public class GetAttachmentUseCase {

    private final ConversationRepository conversations;
    private final AttachmentRepository attachments;

    public GetAttachmentUseCase(ConversationRepository conversations, AttachmentRepository attachments) {
        this.conversations = conversations;
        this.attachments = attachments;
    }

    public Attachment execute(String conversationId, String attachmentId, String userId) {
        Conversation c = conversations.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation " + conversationId + " not found"));
        if (!c.isParticipant(userId)) {
            throw new ForbiddenOperationException("You are not a participant of this conversation");
        }
        Attachment a = attachments.findById(attachmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Attachment " + attachmentId + " not found"));
        if (!conversationId.equals(a.getConversationId())) {
            throw new ResourceNotFoundException("Attachment " + attachmentId + " not found");
        }
        return a;
    }
}
