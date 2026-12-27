package com.campusride.reputation.infrastructure.web;

import com.campusride.reputation.application.ReviewService;
import com.campusride.reputation.domain.model.Review;
import com.campusride.reputation.domain.model.Score;
import com.campusride.reputation.infrastructure.security.Caller;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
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

    @Operation(summary = "Publier un avis sur un trajet terminé")
    @ApiResponse(responseCode = "201", description = "Avis publié")
    @ApiResponse(responseCode = "400", description = "Champ invalide (note hors de 1 à 5, commentaire trop long…)")
    @ApiResponse(responseCode = "403", description = "Trajet non terminé, délai de 7 jours dépassé ou personne n'ayant pas participé")
    @ApiResponse(responseCode = "409", description = "Avis déjà publié pour cette personne et ce trajet")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @PostMapping("/reviews")
    ResponseEntity<Review> publish(@Valid @RequestBody PublishReview body) {
        Review review = reviews.publish(body.tripId(), caller.id(body.authorId()), body.targetId(), body.rating(), body.comment());
        var location = ServletUriComponentsBuilder.fromCurrentRequest().path("/{id}").buildAndExpand(review.id()).toUri();
        return ResponseEntity.created(location).body(review);
    }

    @Operation(summary = "Consulter un avis")
    @ApiResponse(responseCode = "200", description = "Avis")
    @ApiResponse(responseCode = "404", description = "Avis inconnu")
    @GetMapping("/reviews/{id}")
    Review get(@PathVariable String id) {
        return reviews.get(id);
    }

    @Operation(summary = "Modifier son avis")
    @ApiResponse(responseCode = "200", description = "Avis modifié")
    @ApiResponse(responseCode = "400", description = "Champ invalide")
    @ApiResponse(responseCode = "403", description = "L'appelant n'est pas l'auteur")
    @ApiResponse(responseCode = "404", description = "Avis inconnu")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @PutMapping("/reviews/{id}")
    Review edit(@PathVariable String id, @Valid @RequestBody EditReview body) {
        return reviews.edit(id, caller.id(reviews.get(id).authorId()), body.rating(), body.comment());
    }

    @Operation(summary = "Supprimer son avis")
    @ApiResponse(responseCode = "204", description = "Avis supprimé")
    @ApiResponse(responseCode = "403", description = "L'appelant n'est pas l'auteur")
    @ApiResponse(responseCode = "404", description = "Avis inconnu")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @DeleteMapping("/reviews/{id}")
    ResponseEntity<Void> delete(@PathVariable String id) {
        reviews.delete(id, caller.id(reviews.get(id).authorId()));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Avis reçus par un utilisateur")
    @ApiResponse(responseCode = "200", description = "Page d'avis, vide si aucun")
    @GetMapping("/users/{id}/reviews")
    Page<Review> receivedBy(@PathVariable String id,
                            @ParameterObject @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        return reviews.receivedBy(id, pageable);
    }

    @Operation(summary = "Score de confiance d'un utilisateur")
    @ApiResponse(responseCode = "200", description = "Score")
    @ApiResponse(responseCode = "404", description = "Aucun avis ni signalement accepté pour cet utilisateur")
    @GetMapping("/users/{id}/score")
    Score score(@PathVariable String id) {
        return reviews.scoreOf(id);
    }
}
