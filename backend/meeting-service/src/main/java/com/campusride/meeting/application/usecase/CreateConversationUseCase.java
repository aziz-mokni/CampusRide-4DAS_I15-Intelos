package com.campusride.meeting.application.usecase;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.port.ConversationRepository;

import java.time.Instant;
import java.util.*;

public class CreateConversationUseCase {

    /** created = false quand la conversation existait deja (logique Messenger : un seul fil par groupe de participants). */
    public record Result(Conversation conversation, boolean created) {}

    private final ConversationRepository conversations;

    public CreateConversationUseCase(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    /** Le createur est automatiquement participant. */
    public Result execute(String creatorId, String tripId, List<String> participantIds) {
        Set<String> participants = new LinkedHashSet<>();
        participants.add(creatorId);
        if (participantIds != null) {
            participantIds.stream().filter(p -> p != null && !p.isBlank()).forEach(participants::add);
        }
        if (participants.size() < 2) {
            throw new IllegalArgumentException("A conversation needs at least one other participant");
        }
        Optional<Conversation> existing = conversations.findByParticipantId(creatorId).stream()
                .filter(c -> new HashSet<>(c.getParticipantIds()).equals(participants))
                .max(Comparator.comparing(Conversation::lastActivityAt));
        if (existing.isPresent()) {
            return new Result(existing.get(), false);
        }
        Conversation saved = conversations.save(Conversation.builder()
                .tripId(tripId == null || tripId.isBlank() ? null : tripId)
                .participantIds(new ArrayList<>(participants))
                .messages(new ArrayList<>())
                .createdAt(Instant.now())
                .build());
        return new Result(saved, true);
    }
}
