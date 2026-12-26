package com.campusride.reputation.application.port;

import com.campusride.reputation.domain.model.Review;

public interface ReviewEvents {
    /** review.published: Notifications tells the reviewed user. */
    void reviewPublished(Review review);
}
