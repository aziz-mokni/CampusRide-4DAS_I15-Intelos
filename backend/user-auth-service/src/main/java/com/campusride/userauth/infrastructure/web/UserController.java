package com.campusride.userauth.infrastructure.web;

import com.campusride.userauth.application.port.in.*;
import com.campusride.userauth.domain.model.Role;
import com.campusride.userauth.domain.model.User;
import com.campusride.userauth.domain.model.Vehicle;
import com.campusride.userauth.infrastructure.web.dto.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api/v1/users")
public class UserController {

    private final ManageUserUseCase userUseCase;
    private final ManageVehicleUseCase vehicleUseCase;

    public UserController(ManageUserUseCase userUseCase, ManageVehicleUseCase vehicleUseCase) {
        this.userUseCase = userUseCase;
        this.vehicleUseCase = vehicleUseCase;
    }

    @PostMapping
    @Operation(summary = "Créer son profil, ou un compte complet avec mot de passe (administrateur)")
    @ApiResponse(responseCode = "201", description = "Profil créé")
    @ApiResponse(responseCode = "400", description = "Champ manquant ou invalide")
    @ApiResponse(responseCode = "403", description = "Mot de passe fourni sans être administrateur")
    @ApiResponse(responseCode = "409", description = "E-mail ou compte Keycloak déjà utilisé")
    public ResponseEntity<UserResponse> create(@Valid @RequestBody CreateUserRequest r,
                                               Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        if (r.password() != null && !isAdmin(auth)) {
            throw new AccessDeniedException("Seul un administrateur peut créer un compte pour quelqu'un d'autre");
        }
        User user = userUseCase.create(new CreateUserCommand(jwt.getSubject(), r.email(), r.password(),
                r.firstName(), r.lastName(), r.phone(), r.university(), r.photoUrl(), r.bio()));
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}").buildAndExpand(user.getId()).toUri();
        return ResponseEntity.created(location).body(WebMapper.toResponse(user));
    }

    /** Liste paginée des utilisateurs (administrateur). */
    @GetMapping
    @Operation(summary = "Lister les utilisateurs (administrateur)")
    @ApiResponse(responseCode = "200", description = "Page d'utilisateurs")
    @ApiResponse(responseCode = "400", description = "page ou size hors limites")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    public PagedResponse<UserResponse> list(@RequestParam(defaultValue = "0") int page,
                                            @RequestParam(defaultValue = "20") int size) {
        if (page < 0 || size < 1 || size > 100) {
            throw new IllegalArgumentException("page doit être >= 0 et size entre 1 et 100");
        }
        List<UserResponse> content = userUseCase.list(page, size).stream()
                .map(WebMapper::toResponse).toList();
        return new PagedResponse<>(content, page, size, userUseCase.count());
    }

    /** Profil de l'utilisateur connecté (identifié par le sujet du JWT). */
    @GetMapping("/me")
    @Operation(summary = "Profil de l'utilisateur connecté")
    @ApiResponse(responseCode = "200", description = "Profil")
    @ApiResponse(responseCode = "404", description = "Profil pas encore créé")
    public UserResponse me(@AuthenticationPrincipal Jwt jwt, Authentication auth) {
        // Le rôle fait foi dans Keycloak (JWT) : on aligne la colonne role à chaque lecture du profil.
        Role role = isAdmin(auth) ? Role.ADMIN : Role.USER;
        return WebMapper.toResponse(userUseCase.syncRole(jwt.getSubject(), role));
    }

    /** Changement de mot de passe : vérifié puis modifié dans Keycloak, jamais stocké ici. */
    @PutMapping("/me/password")
    @Operation(summary = "Changer son mot de passe")
    @ApiResponse(responseCode = "204", description = "Mot de passe modifié")
    @ApiResponse(responseCode = "400", description = "Mot de passe actuel incorrect ou nouveau mot de passe invalide")
    @ApiResponse(responseCode = "403", description = "Compte bloqué")
    @ApiResponse(responseCode = "404", description = "Profil pas encore créé")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest r,
                                               @AuthenticationPrincipal Jwt jwt) {
        userUseCase.changePassword(jwt.getSubject(), r.currentPassword(), r.newPassword());
        return ResponseEntity.noContent().build();
    }

    /** Recherche de conducteurs par nom, pour démarrer une conversation. */
    @GetMapping("/search")
    @Operation(summary = "Rechercher des conducteurs par nom")
    @ApiResponse(responseCode = "200", description = "Conducteurs trouvés, liste vide si aucun")
    @ApiResponse(responseCode = "400", description = "Paramètre q absent")
    public List<UserSummaryResponse> searchDrivers(@RequestParam String q, @AuthenticationPrincipal Jwt jwt) {
        return userUseCase.searchDrivers(q, 20).stream()
                .filter(u -> !u.getKeycloakId().equals(jwt.getSubject()))
                .map(WebMapper::toSummary).toList();
    }

    /** Nom d'un utilisateur à partir de son identifiant Keycloak (titres de conversation). */
    @GetMapping("/by-keycloak/{sub}")
    @Operation(summary = "Nom d'un utilisateur à partir de son identifiant Keycloak")
    @ApiResponse(responseCode = "200", description = "Utilisateur")
    @ApiResponse(responseCode = "404", description = "Utilisateur inconnu")
    public UserSummaryResponse byKeycloakId(@PathVariable String sub) {
        return WebMapper.toSummary(userUseCase.getByKeycloakId(sub));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Consulter un utilisateur")
    @ApiResponse(responseCode = "200", description = "Utilisateur")
    @ApiResponse(responseCode = "404", description = "Utilisateur inconnu")
    public UserResponse get(@PathVariable String id) {
        return WebMapper.toResponse(userUseCase.getById(id));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Modifier un profil (propriétaire ou administrateur)")
    @ApiResponse(responseCode = "200", description = "Profil modifié")
    @ApiResponse(responseCode = "400", description = "Champ manquant ou invalide")
    @ApiResponse(responseCode = "403", description = "Compte d'un autre utilisateur ou compte bloqué")
    @ApiResponse(responseCode = "404", description = "Utilisateur inconnu")
    public UserResponse update(@PathVariable String id,
                               @Valid @RequestBody UpdateProfileRequest r,
                               Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        return WebMapper.toResponse(userUseCase.updateProfile(id,
                new UpdateProfileCommand(r.firstName(), r.lastName(), r.phone(),
                        r.university(), r.photoUrl(), r.bio())));
    }

    /** Supprime le compte (profil, véhicules et compte Keycloak) : le propriétaire ou un admin. */
    @DeleteMapping("/{id}")
    @Operation(summary = "Supprimer un compte (propriétaire ou administrateur)")
    @ApiResponse(responseCode = "204", description = "Compte supprimé")
    @ApiResponse(responseCode = "403", description = "Compte d'un autre utilisateur")
    @ApiResponse(responseCode = "404", description = "Utilisateur inconnu")
    public ResponseEntity<Void> delete(@PathVariable String id,
                                       Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        User target = userUseCase.getById(id);   // 404 si inconnu
        if (isAdmin(auth) && !target.getKeycloakId().equals(jwt.getSubject())) {
            userUseCase.deleteByAdmin(id);       // compte désactivé : message dédié à la connexion
        } else {
            userUseCase.delete(id);
        }
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/vehicles")
    @Operation(summary = "Ajouter un véhicule (propriétaire ou administrateur)")
    @ApiResponse(responseCode = "201", description = "Véhicule ajouté")
    @ApiResponse(responseCode = "400", description = "Champ manquant ou invalide")
    @ApiResponse(responseCode = "403", description = "Compte d'un autre utilisateur ou compte bloqué")
    @ApiResponse(responseCode = "404", description = "Utilisateur inconnu")
    @ApiResponse(responseCode = "409", description = "Immatriculation déjà utilisée")
    public ResponseEntity<VehicleResponse> addVehicle(@PathVariable String id,
                                                      @Valid @RequestBody AddVehicleRequest r,
                                                      Authentication auth,
                                                      @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        Vehicle v = vehicleUseCase.addVehicle(id,
                new AddVehicleCommand(r.brand(), r.model(), r.color(), r.plateNumber(), r.seats()));
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{vid}").buildAndExpand(v.getId()).toUri();
        return ResponseEntity.created(location).body(WebMapper.toResponse(v));
    }

    @GetMapping("/{id}/vehicles")
    @Operation(summary = "Véhicules d'un utilisateur")
    @ApiResponse(responseCode = "200", description = "Véhicules, liste vide si aucun")
    @ApiResponse(responseCode = "404", description = "Utilisateur inconnu")
    public List<VehicleResponse> vehicles(@PathVariable String id) {
        return vehicleUseCase.listVehicles(id).stream().map(WebMapper::toResponse).toList();
    }

    @PutMapping("/{id}/vehicles/{vehicleId}")
    @Operation(summary = "Modifier un véhicule (propriétaire ou administrateur)")
    @ApiResponse(responseCode = "200", description = "Véhicule modifié")
    @ApiResponse(responseCode = "400", description = "Champ manquant ou invalide")
    @ApiResponse(responseCode = "403", description = "Compte d'un autre utilisateur ou compte bloqué")
    @ApiResponse(responseCode = "404", description = "Utilisateur ou véhicule inconnu")
    @ApiResponse(responseCode = "409", description = "Immatriculation déjà utilisée")
    public VehicleResponse updateVehicle(@PathVariable String id,
                                         @PathVariable String vehicleId,
                                         @Valid @RequestBody UpdateVehicleRequest r,
                                         Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        return WebMapper.toResponse(vehicleUseCase.updateVehicle(id, vehicleId,
                new UpdateVehicleCommand(r.brand(), r.model(), r.color(), r.plateNumber(), r.seats())));
    }

    @DeleteMapping("/{id}/vehicles/{vehicleId}")
    @Operation(summary = "Supprimer un véhicule (propriétaire ou administrateur)")
    @ApiResponse(responseCode = "204", description = "Véhicule supprimé")
    @ApiResponse(responseCode = "403", description = "Compte d'un autre utilisateur")
    @ApiResponse(responseCode = "404", description = "Utilisateur ou véhicule inconnu")
    public ResponseEntity<Void> deleteVehicle(@PathVariable String id,
                                              @PathVariable String vehicleId,
                                              Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        vehicleUseCase.removeVehicle(id, vehicleId);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Bloquer ou réactiver un compte (administrateur)")
    @ApiResponse(responseCode = "200", description = "Statut modifié")
    @ApiResponse(responseCode = "400", description = "Statut absent ou inconnu")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    @ApiResponse(responseCode = "404", description = "Utilisateur inconnu")
    public UserResponse changeStatus(@PathVariable String id,
                                     @Valid @RequestBody ChangeStatusRequest r) {
        return WebMapper.toResponse(userUseCase.changeStatus(id, r.status()));
    }

    private static boolean isAdmin(Authentication auth) {
        return auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
    }

    private void checkOwnerOrAdmin(String userId, Authentication auth, Jwt jwt) {
        if (isAdmin(auth)) {
            return;
        }
        User target = userUseCase.getById(userId);   // 404 si inconnu
        if (!target.getKeycloakId().equals(jwt.getSubject())) {
            throw new AccessDeniedException("Vous ne pouvez modifier que votre propre compte");
        }
    }
}