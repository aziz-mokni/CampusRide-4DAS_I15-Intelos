package com.campusride.meeting.domain.model;

import com.campusride.meeting.domain.exception.ForbiddenOperationException;
import com.campusride.meeting.domain.exception.ResourceNotFoundException;
import lombok.*;

import java.time.Instant;
import java.util.*;

@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class Conversation {
    private String id;
    private String tripId;
    @Builder.Default private List<String> participantIds = new ArrayList<>();
    @Builder.Default private List<Message> messages = new ArrayList<>();
    /** userId -> moment ou cet utilisateur a "supprime" la conversation : les messages anterieurs lui sont masques. */
    @Builder.Default private Map<String, Instant> clearedAt = new HashMap<>();
    private Instant createdAt;
    /** Numero de version : refuse un enregistrement si quelqu'un a ecrit entre-temps. */
    private Long version;

    public boolean isParticipant(String userId) {
        return userId != null && participantIds.contains(userId);
    }

    public Message addMessage(String senderId, String text) {
        return addMessage(senderId, MessageType.TEXT, text, null, null, null);
    }

    public Message addMessage(String senderId, MessageType type, String text, String attachmentId,
                              Double latitude, Double longitude) {
        if (!isParticipant(senderId)) {
            throw new IllegalStateException("Sender is not a participant of this conversation");
        }
        MessageType t = type == null ? MessageType.TEXT : type;
        switch (t) {
            case TEXT -> {
                if (text == null || text.isBlank()) {
                    throw new IllegalArgumentException("Message text must not be blank");
                }
            }
            case IMAGE -> {
                if (attachmentId == null || attachmentId.isBlank()) {
                    throw new IllegalArgumentException("An image message needs an attachmentId");
                }
            }
            case LOCATION -> {
                if (latitude == null || longitude == null
                        || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
                    throw new IllegalArgumentException("A location message needs a valid latitude and longitude");
                }
            }
        }
        Message message = Message.builder()
                .id(UUID.randomUUID().toString())
                .senderId(senderId)
                .type(t)
                .text(t == MessageType.TEXT ? text : null)
                .attachmentId(t == MessageType.IMAGE ? attachmentId : null)
                .latitude(t == MessageType.LOCATION ? latitude : null)
                .longitude(t == MessageType.LOCATION ? longitude : null)
                .sentAt(Instant.now())
                .build();
        messages.add(message);
        return message;
    }

    public Message editMessage(String userId, String messageId, String newText) {
        Message m = ownMessage(userId, messageId);
        if (m.isDeleted() || m.getType() != MessageType.TEXT) {
            throw new IllegalArgumentException("Only text messages that are not deleted can be edited");
        }
        if (newText == null || newText.isBlank()) {
            throw new IllegalArgumentException("Message text must not be blank");
        }
        m.setText(newText);
        m.setEditedAt(Instant.now());
        return m;
    }

    public void deleteMessage(String userId, String messageId) {
        ownMessage(userId, messageId).markDeleted();
    }

    private Message ownMessage(String userId, String messageId) {
        if (!isParticipant(userId)) {
            throw new ForbiddenOperationException("You are not a participant of this conversation");
        }
        Message m = messages.stream().filter(x -> x.getId().equals(messageId)).findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Message " + messageId + " not found"));
        if (!userId.equals(m.getSenderId())) {
            throw new ForbiddenOperationException("You can only modify your own messages");
        }
        return m;
    }

    /** Messages que cet utilisateur peut voir (ceux posterieurs a sa derniere suppression de la conversation). */
    public List<Message> visibleMessages(String userId) {
        Instant cut = clearedAt == null ? null : clearedAt.get(userId);
        return messages.stream().filter(m -> cut == null || m.getSentAt().isAfter(cut)).toList();
    }

    /** Marks incoming visible messages as read and returns only the messages changed by this call. */
    public List<Message> markMessagesRead(String userId) {
        if (!isParticipant(userId)) {
            throw new ForbiddenOperationException("You are not a participant of this conversation");
        }
        return visibleMessages(userId).stream()
                .filter(message -> message.markReadBy(userId))
                .toList();
    }

    /** Une conversation supprimee par l'utilisateur reapparait des qu'un nouveau message arrive. */
    public boolean isVisibleTo(String userId) {
        Instant cut = clearedAt == null ? null : clearedAt.get(userId);
        return cut == null || messages.stream().anyMatch(m -> m.getSentAt().isAfter(cut));
    }

    /** "Supprimer la conversation" : uniquement pour cet utilisateur, l'autre garde son historique. */
    public void clearFor(String userId) {
        if (clearedAt == null) clearedAt = new HashMap<>();
        clearedAt.put(userId, Instant.now());
    }

    public Instant lastActivityAt() {
        if (!messages.isEmpty()) return messages.get(messages.size() - 1).getSentAt();
        return createdAt != null ? createdAt : Instant.EPOCH;
    }
}
