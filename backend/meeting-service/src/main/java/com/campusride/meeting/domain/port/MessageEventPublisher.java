package com.campusride.meeting.domain.port;

import java.util.List;

/** Port de sortie : previent les autres services (notifications) qu'un message a ete recu. */
public interface MessageEventPublisher {
    void messageReceived(String recipientId, String conversationId, String preview);
    void messagesRead(String senderId, String readerId, String conversationId, List<String> messageIds);
}
