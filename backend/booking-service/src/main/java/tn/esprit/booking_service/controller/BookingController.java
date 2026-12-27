package tn.esprit.booking_service.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tn.esprit.booking_service.dto.BookingRequest;
import tn.esprit.booking_service.dto.PaymentRequest;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.entity.Payment;
import tn.esprit.booking_service.service.BookingService;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api/v1/bookings")
@RequiredArgsConstructor
public class BookingController {

    private final BookingService bookingService;

    @PostMapping
    @Operation(summary = "Réserver des places sur un trajet")
    @ApiResponse(responseCode = "202", description = "Réservation enregistrée (PENDING), confirmée ou refusée ensuite par Trajets")
    @ApiResponse(responseCode = "400", description = "Champ manquant ou invalide")
    @ApiResponse(responseCode = "403", description = "Compte bloqué ou sans profil")
    @ApiResponse(responseCode = "404", description = "Trajet inconnu")
    @ApiResponse(responseCode = "503", description = "Service Trajets ou Utilisateurs indisponible")
    public ResponseEntity<Booking> create(@Valid @RequestBody BookingRequest request) {
        Booking saved = bookingService.create(request);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/bookings/" + saved.getId()))
                .body(saved);
    }

    @GetMapping
    @Operation(summary = "Lister toutes les réservations (administrateur)")
    @ApiResponse(responseCode = "200", description = "Page de réservations, les plus récentes d'abord")
    @ApiResponse(responseCode = "400", description = "Statut ou pagination invalide")
    @ApiResponse(responseCode = "403", description = "Réservé aux administrateurs")
    public tn.esprit.booking_service.dto.BookingPage listAll(
            @RequestParam(required = false) tn.esprit.booking_service.enums.BookingStatus status,
            @RequestParam(required = false) String tripId,
            @RequestParam(required = false) String passengerId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return bookingService.search(status, tripId, passengerId, page, size);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Consulter une de mes réservations")
    @ApiResponse(responseCode = "200", description = "Réservation")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "404", description = "Réservation inconnue ou d'un autre passager")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    public Booking getById(@PathVariable String id) {
        return bookingService.findOwned(id);
    }

    @GetMapping("/me")
    @Operation(summary = "Lister mes réservations")
    @ApiResponse(responseCode = "200", description = "Mes réservations, liste vide si aucune")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    public List<Booking> myBookings() {
        return bookingService.findMine();
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Annuler une réservation, avec remboursement si elle est payée")
    @ApiResponse(responseCode = "204", description = "Réservation annulée")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "404", description = "Réservation inconnue ou d'un autre passager")
    @ApiResponse(responseCode = "409", description = "Réservation déjà annulée, refusée ou terminée")
    @ApiResponse(responseCode = "502", description = "Remboursement refusé par Stripe ou Stripe indisponible")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@PathVariable String id) {
        bookingService.cancel(id);
    }

    @PostMapping("/{id}/payment")
    @Operation(summary = "Payer une réservation sans carte")
    @ApiResponse(responseCode = "201", description = "Paiement enregistré")
    @ApiResponse(responseCode = "400", description = "Moyen de paiement absent ou inconnu")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "404", description = "Réservation inconnue ou d'un autre passager")
    @ApiResponse(responseCode = "409", description = "Réservation non confirmée ou déjà payée, ou paiement par carte (voir checkout)")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    public ResponseEntity<Payment> pay(@PathVariable String id,
                                       @Valid @RequestBody PaymentRequest request) {
        Payment payment = bookingService.pay(id, request.method());
        return ResponseEntity.created(URI.create("/api/v1/bookings/" + id + "/payment"))
                .body(payment);
    }

    @GetMapping("/{id}/payment")
    @Operation(summary = "Consulter le paiement d'une réservation")
    @ApiResponse(responseCode = "200", description = "Paiement")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "404", description = "Réservation inconnue ou non payée")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    public Payment getPayment(@PathVariable String id) {
        return bookingService.getPayment(id);
    }
}