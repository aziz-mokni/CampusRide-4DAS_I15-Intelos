package com.campusride.meeting.infrastructure.persistence;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.presentation.controller.ConversationController;
import org.junit.jupiter.api.Test;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.resilience.annotation.Retryable;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Sans la version lue en base, deux envois simultanes s'ecrasent et un message disparait. */
class ConversationRepositoryAdapterTest {

    @Test
    void savesWithTheVersionThatWasRead() {
        SpringDataConversationRepository repo = mock(SpringDataConversationRepository.class);
        when(repo.findById("c")).thenReturn(Optional.of(ConversationDocument.builder().id("c").version(7L).build()));
        when(repo.save(any())).thenAnswer(i -> i.getArgument(0));
        ConversationRepositoryAdapter adapter = new ConversationRepositoryAdapter(repo, null);

        Conversation c = adapter.findById("c").orElseThrow();
        adapter.save(c);

        verify(repo).save(argThat(d -> Long.valueOf(7).equals(d.getVersion())));
    }

    @Test
    void conflictingWritesAreRetried() {
        Retryable retry = ConversationController.class.getAnnotation(Retryable.class);
        assertEquals(List.of(OptimisticLockingFailureException.class), List.of(retry.includes()));
    }
}
