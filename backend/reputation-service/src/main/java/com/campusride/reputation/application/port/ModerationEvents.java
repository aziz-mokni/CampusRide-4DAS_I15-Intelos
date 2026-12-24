package com.campusride.reputation.application.port;

import com.campusride.reputation.domain.model.Sanction;

public interface ModerationEvents {
    /** sanction.applied: Notifications tells the user. */
    void sanctionApplied(Sanction sanction);

    /** block.requested: Users blocks the account. */
    void blockRequested(Sanction sanction);
}
