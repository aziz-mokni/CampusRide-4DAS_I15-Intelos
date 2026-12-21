package com.campusride.userauth.infrastructure.web;

import com.campusride.userauth.application.port.in.*;
import com.campusride.userauth.domain.model.User;
import com.campusride.userauth.domain.model.Vehicle;
import com.campusride.userauth.infrastructure.web.dto.*;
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
    public UserResponse me(@AuthenticationPrincipal Jwt jwt) {
        return WebMapper.toResponse(userUseCase.getByKeycloakId(jwt.getSubject()));
    }

    /** Recherche de conducteurs par nom, pour démarrer une conversation. */
    @GetMapping("/search")
    public List<UserSummaryResponse> searchDrivers(@RequestParam String q, @AuthenticationPrincipal Jwt jwt) {
        return userUseCase.searchDrivers(q, 20).stream()
                .filter(u -> !u.getKeycloakId().equals(jwt.getSubject()))
                .map(WebMapper::toSummary).toList();
    }

    /** Nom d'un utilisateur à partir de son identifiant Keycloak (titres de conversation). */
    @GetMapping("/by-keycloak/{sub}")
    public UserSummaryResponse byKeycloakId(@PathVariable String sub) {
        return WebMapper.toSummary(userUseCase.getByKeycloakId(sub));
    }

    @GetMapping("/{id}")
    public UserResponse get(@PathVariable String id) {
        return WebMapper.toResponse(userUseCase.getById(id));
    }

    @PutMapping("/{id}")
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
    public ResponseEntity<Void> delete(@PathVariable String id,
                                       Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        userUseCase.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/vehicles")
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
    public List<VehicleResponse> vehicles(@PathVariable String id) {
        return vehicleUseCase.listVehicles(id).stream().map(WebMapper::toResponse).toList();
    }

    @PutMapping("/{id}/vehicles/{vehicleId}")
    public VehicleResponse updateVehicle(@PathVariable String id,
                                         @PathVariable String vehicleId,
                                         @Valid @RequestBody UpdateVehicleRequest r,
                                         Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        return WebMapper.toResponse(vehicleUseCase.updateVehicle(id, vehicleId,
                new UpdateVehicleCommand(r.brand(), r.model(), r.color(), r.plateNumber(), r.seats())));
    }

    @DeleteMapping("/{id}/vehicles/{vehicleId}")
    public ResponseEntity<Void> deleteVehicle(@PathVariable String id,
                                              @PathVariable String vehicleId,
                                              Authentication auth, @AuthenticationPrincipal Jwt jwt) {
        checkOwnerOrAdmin(id, auth, jwt);
        vehicleUseCase.removeVehicle(id, vehicleId);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/{id}/status")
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