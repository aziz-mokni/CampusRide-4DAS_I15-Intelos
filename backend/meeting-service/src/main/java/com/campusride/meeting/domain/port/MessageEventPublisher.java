package com.campusride.meeting.domain.port;

/** Port de sortie : previent les autres services (notifications) qu'un message a ete recu. */
public interface MessageEventPublisher {
    void messageReceived(String recipientId, String conversationId, String preview);
}
