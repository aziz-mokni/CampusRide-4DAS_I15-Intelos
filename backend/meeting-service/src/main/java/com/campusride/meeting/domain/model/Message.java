package com.campusride.meeting.domain.model;

import lombok.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class Message {
    private String id;
    private String senderId;
    @Builder.Default private MessageType type = MessageType.TEXT;
    /** Contenu d'un message TEXT (null pour une photo ou une position). */
    private String text;
    /** Identifiant de la photo (message IMAGE). */
    private String attachmentId;
    /** Position partagee (message LOCATION). */
    private Double latitude;
    private Double longitude;
    private Instant sentAt;
    private Instant editedAt;
    private boolean deleted;
    @Builder.Default private List<String> readBy = new ArrayList<>();

    public boolean markReadBy(String userId) {
        if (readBy == null) readBy = new ArrayList<>();
        if (userId == null || userId.equals(senderId) || readBy.contains(userId)) return false;
        readBy.add(userId);
        return true;
    }

    /** Supprime le contenu pour tout le monde ("annuler l'envoi") ; la trace du message reste. */
    public void markDeleted() {
        this.deleted = true;
        this.text = null;
        this.attachmentId = null;
        this.latitude = null;
        this.longitude = null;
    }

    /** Court apercu (liste des conversations, notifications). */
    public String preview() {
        if (deleted) return "Message supprimé";
        MessageType t = type == null ? MessageType.TEXT : type;
        return switch (t) {
            case IMAGE -> "Photo";
            case LOCATION -> "Position partagée";
            case TEXT -> text == null ? "" : (text.length() > 80 ? text.substring(0, 80) + "…" : text);
        };
    }
}
