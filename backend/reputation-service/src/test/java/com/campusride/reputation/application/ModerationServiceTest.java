package com.campusride.reputation.application;

import com.campusride.reputation.application.port.*;
import com.campusride.reputation.domain.model.*;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ModerationServiceTest {

    private final ReportRepository reports = mock(ReportRepository.class);
    private final SanctionRepository sanctions = mock(SanctionRepository.class);
    private final ScoreRepository scores = mock(ScoreRepository.class);
    private final ModerationEvents events = mock(ModerationEvents.class);
    private final ModerationService service = new ModerationService(reports, sanctions, scores, events);

    private void accept(SanctionType type, Instant end) {
        Report report = Report.open("u-1", "u-2", null, ReportReason.OTHER, null);
        when(reports.findById("r-1")).thenReturn(Optional.of(report));
        when(sanctions.save(any())).thenAnswer(i -> i.getArgument(0));
        service.decide("r-1", ReportStatus.ACCEPTED, "admin", type, "motif", end);
    }

    @Test
    void warningNotifies() {
        accept(SanctionType.WARNING, null);
        verify(events).sanctionApplied(any());
        verifyNoMoreInteractions(events);
    }

    @Test
    void banBlocksTheAccount() {
        accept(SanctionType.BAN, null);
        verify(events).blockRequested(any());
        verifyNoMoreInteractions(events);
    }

    @Test
    void suspensionNotifiesWithoutBlockingTheAccount() {
        accept(SanctionType.SUSPENSION, Instant.now().plusSeconds(3600));
        verify(events).sanctionApplied(any());
        verifyNoMoreInteractions(events);
    }
}
