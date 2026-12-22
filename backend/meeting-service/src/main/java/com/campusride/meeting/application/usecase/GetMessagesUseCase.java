package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.domain.port.ConversationRepository;
import com.campusride.meeting.domain.port.MessageEventPublisher;
import lombok.extern.slf4j.Slf4j;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Slf4j
public class GetMessagesUseCase {

    private final ConversationRepository conversations;
    private final MessageEventPublisher events;

    public GetMessagesUseCase(ConversationRepository conversations, MessageEventPublisher events) {
        this.conversations = conversations;
        this.events = events;
    }

    public List<Message> execute(String conversationId, String userId) {
        Conversation c = conversations.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation " + conversationId + " not found"));
        List<Message> newlyRead = c.markMessagesRead(userId);
        if (!newlyRead.isEmpty()) {
            conversations.save(c);
            publishReadEvents(c, newlyRead, userId);
        }
        return c.visibleMessages(userId);
    }

    private void publishReadEvents(Conversation conversation, List<Message> messages, String readerId) {
        Map<String, List<String>> idsBySender = new LinkedHashMap<>();
        for (Message message : messages) {
            idsBySender.computeIfAbsent(message.getSenderId(), ignored -> new ArrayList<>()).add(message.getId());
        }
        idsBySender.forEach((senderId, messageIds) -> {
            try {
                events.messagesRead(senderId, readerId, conversation.getId(), messageIds);
            } catch (RuntimeException e) {
                log.warn("Read receipt for conversation {} was not published: {}", conversation.getId(), e.toString());
            }
        });
    }
}
