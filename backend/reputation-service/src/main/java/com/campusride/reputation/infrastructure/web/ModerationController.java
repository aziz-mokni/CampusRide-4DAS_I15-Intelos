package com.campusride.reputation.infrastructure.web;

import com.campusride.reputation.application.ModerationService;
import com.campusride.reputation.application.ModerationService.Decision;
import com.campusride.reputation.domain.model.Report;
import com.campusride.reputation.domain.model.ReportReason;
import com.campusride.reputation.domain.model.ReportStatus;
import com.campusride.reputation.domain.model.Sanction;
import com.campusride.reputation.domain.model.SanctionType;
import com.campusride.reputation.infrastructure.security.Caller;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/v1")
class ModerationController {

    // reporterId / moderatorId only count when security is off: otherwise it is the caller (see Caller)
    record OpenReport(@NotBlank String reporterId, @NotBlank String reportedUserId, String tripId,
                      @NotNull ReportReason reason, @Size(max = 2000) String description) {}

    record DecideReport(@NotNull ReportStatus status, @NotBlank String moderatorId, @Valid SanctionRequest sanction) {}

    record SanctionRequest(@NotNull SanctionType type, @Size(max = 1000) String reason, Instant endDate) {}

    private final ModerationService moderation;
    private final Caller caller;

    ModerationController(ModerationService moderation, Caller caller) {
        this.moderation = moderation;
        this.caller = caller;
    }

    @Operation(summary = "Signaler un utilisateur")
    @ApiResponse(responseCode = "201", description = "Signalement créé")
    @ApiResponse(responseCode = "400", description = "Champ invalide ou signalement de soi-même")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @PostMapping("/reports")
    ResponseEntity<Report> open(@Valid @RequestBody OpenReport body) {
        Report report = moderation.report(caller.id(body.reporterId()), body.reportedUserId(), body.tripId(), body.reason(), body.description());
        var location = ServletUriComponentsBuilder.fromCurrentRequest().path("/{id}").buildAndExpand(report.id()).toUri();
        return ResponseEntity.created(location).body(report);
    }

    @Operation(summary = "Lister les signalements (administrateur)")
    @ApiResponse(responseCode = "200", description = "Page de signalements")
    @ApiResponse(responseCode = "400", description = "Statut inconnu")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    @GetMapping("/reports")
    Page<Report> list(@RequestParam(required = false) ReportStatus status,
                      @ParameterObject @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        return moderation.list(status, pageable);
    }

    @Operation(summary = "Consulter un signalement (administrateur)")
    @ApiResponse(responseCode = "200", description = "Signalement")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    @ApiResponse(responseCode = "404", description = "Signalement inconnu")
    @GetMapping("/reports/{id}")
    Report get(@PathVariable String id) {
        return moderation.get(id);
    }

    @Operation(summary = "Traiter un signalement, avec ou sans sanction (administrateur)")
    @ApiResponse(responseCode = "200", description = "Décision enregistrée")
    @ApiResponse(responseCode = "400", description = "Champ, statut ou sanction invalide")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    @ApiResponse(responseCode = "404", description = "Signalement inconnu")
    @ApiResponse(responseCode = "409", description = "Signalement déjà décidé")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @PatchMapping("/reports/{id}")
    Decision decide(@PathVariable String id, @Valid @RequestBody DecideReport body) {
        SanctionRequest s = body.sanction();
        return moderation.decide(id, body.status(), caller.id(body.moderatorId()),
                s == null ? null : s.type(), s == null ? null : s.reason(), s == null ? null : s.endDate());
    }

    @Operation(summary = "Supprimer un signalement non accepté (administrateur)")
    @ApiResponse(responseCode = "204", description = "Signalement supprimé")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    @ApiResponse(responseCode = "404", description = "Signalement inconnu")
    @ApiResponse(responseCode = "409", description = "Signalement accepté : conservé")
    @DeleteMapping("/reports/{id}")
    ResponseEntity<Void> delete(@PathVariable String id) {
        moderation.delete(id);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Consulter une sanction (personne concernée ou administrateur)")
    @ApiResponse(responseCode = "200", description = "Sanction")
    @ApiResponse(responseCode = "403", description = "Sanction d'un autre utilisateur")
    @ApiResponse(responseCode = "404", description = "Sanction inconnue")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @GetMapping("/sanctions/{id}")
    Sanction sanction(@PathVariable String id) {
        Sanction sanction = moderation.sanction(id);
        caller.requireSelfOrAdmin(sanction.userId());
        return sanction;
    }

    @Operation(summary = "Sanctions d'un utilisateur (lui-même ou administrateur)")
    @ApiResponse(responseCode = "200", description = "Sanctions, liste vide si aucune")
    @ApiResponse(responseCode = "403", description = "Sanctions d'un autre utilisateur")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @GetMapping("/users/{id}/sanctions")
    List<Sanction> sanctionsOf(@PathVariable String id) {
        caller.requireSelfOrAdmin(id);
        return moderation.sanctionsOf(id);
    }
}
