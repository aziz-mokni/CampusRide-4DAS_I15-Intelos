package com.campusride.reputation.infrastructure.web;

import com.campusride.reputation.application.ReviewService;
import com.campusride.reputation.domain.model.Review;
import com.campusride.reputation.domain.model.Score;
import com.campusride.reputation.infrastructure.security.Caller;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

@RestController
@RequestMapping("/api/v1")
class ReviewController {

    // authorId only counts when security is off: otherwise the author is the caller (see Caller)
    record PublishReview(@NotBlank String tripId, @NotBlank String authorId, @NotBlank String targetId,
                         @Min(1) @Max(5) int rating, @Size(max = 1000) String comment) {}

    record EditReview(@Min(1) @Max(5) int rating, @Size(max = 1000) String comment) {}

    private final ReviewService reviews;
    private final Caller caller;

    ReviewController(ReviewService reviews, Caller caller) {
        this.reviews = reviews;
        this.caller = caller;
    }

    @PostMapping("/reviews")
    ResponseEntity<Review> publish(@Valid @RequestBody PublishReview body) {
        Review review = reviews.publish(body.tripId(), caller.id(body.authorId()), body.targetId(), body.rating(), body.comment());
        var location = ServletUriComponentsBuilder.fromCurrentRequest().path("/{id}").buildAndExpand(review.id()).toUri();
        return ResponseEntity.created(location).body(review);
    }

    @GetMapping("/reviews/{id}")
    Review get(@PathVariable String id) {
        return reviews.get(id);
    }

    @PutMapping("/reviews/{id}")
    Review edit(@PathVariable String id, @Valid @RequestBody EditReview body) {
        return reviews.edit(id, caller.id(reviews.get(id).authorId()), body.rating(), body.comment());
    }

    @DeleteMapping("/reviews/{id}")
    ResponseEntity<Void> delete(@PathVariable String id) {
        reviews.delete(id, caller.id(reviews.get(id).authorId()));
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/users/{id}/reviews")
    Page<Review> receivedBy(@PathVariable String id,
                            @ParameterObject @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        return reviews.receivedBy(id, pageable);
    }

    @GetMapping("/users/{id}/score")
    Score score(@PathVariable String id) {
        return reviews.scoreOf(id);
    }
}
