package com.campusride.meeting.domain;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.domain.exception.ForbiddenOperationException;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ConversationTest {

    private Conversation conversation() {
        return Conversation.builder()
                .tripId("t-42")
                .participantIds(new ArrayList<>(List.of("driver-1", "passenger-1")))
                .build();
    }

    @Test
    void participantCanSendMessage() {
        Conversation c = conversation();
        Message m = c.addMessage("passenger-1", "Bonjour");
        assertEquals("Bonjour", m.getText());
        assertEquals(1, c.getMessages().size());
    }

    @Test
    void nonParticipantCannotSendMessage() {
        Conversation c = conversation();
        assertThrows(IllegalStateException.class, () -> c.addMessage("stranger", "Salut"));
        assertTrue(c.getMessages().isEmpty());
    }

    @Test
    void blankMessageIsRejected() {
        Conversation c = conversation();
        assertThrows(IllegalArgumentException.class, () -> c.addMessage("driver-1", "  "));
    }

    @Test
    void participantMarksOnlyIncomingMessagesReadOnce() {
        Conversation c = conversation();
        Message outgoing = c.addMessage("passenger-1", "Bonjour");
        Message incoming = c.addMessage("driver-1", "Salut");

        assertEquals(List.of(incoming), c.markMessagesRead("passenger-1"));
        assertEquals(List.of("passenger-1"), incoming.getReadBy());
        assertTrue(outgoing.getReadBy().isEmpty());
        assertTrue(c.markMessagesRead("passenger-1").isEmpty());
    }

    @Test
    void nonParticipantCannotMarkMessagesRead() {
        Conversation c = conversation();
        c.addMessage("driver-1", "Salut");

        assertThrows(ForbiddenOperationException.class, () -> c.markMessagesRead("stranger"));
    }
}
