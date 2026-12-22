package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.domain.port.ConversationRepository;
import com.campusride.meeting.domain.port.MessageEventPublisher;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;

class GetMessagesUseCaseTest {

    @Test
    void savesReadReceiptAndPublishesOnlyOnce() {
        Conversation conversation = Conversation.builder()
                .id("conversation-1")
                .participantIds(new ArrayList<>(List.of("sender", "reader")))
                .build();
        Message message = conversation.addMessage("sender", "Hello");
        AtomicInteger saves = new AtomicInteger();
        ConversationRepository repository = new ConversationRepository() {
            @Override
            public Optional<Conversation> findById(String id) {
                return Optional.of(conversation);
            }

            @Override
            public List<Conversation> findByParticipantId(String userId) {
                return List.of(conversation);
            }

            @Override
            public Conversation save(Conversation value) {
                saves.incrementAndGet();
                return value;
            }
        };
        List<String> publishedMessageIds = new ArrayList<>();
        MessageEventPublisher events = new MessageEventPublisher() {
            @Override
            public void messageReceived(String recipientId, String conversationId, String preview) {}

            @Override
            public void messagesRead(String senderId, String readerId, String conversationId, List<String> messageIds) {
                assertEquals("sender", senderId);
                assertEquals("reader", readerId);
                assertEquals("conversation-1", conversationId);
                publishedMessageIds.addAll(messageIds);
            }
        };
        GetMessagesUseCase useCase = new GetMessagesUseCase(repository, events);

        useCase.execute("conversation-1", "reader");
        useCase.execute("conversation-1", "reader");

        assertEquals(List.of("reader"), message.getReadBy());
        assertEquals(1, saves.get());
        assertEquals(List.of(message.getId()), publishedMessageIds);
    }
}
