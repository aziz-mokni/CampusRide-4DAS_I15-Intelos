package tn.esprit.booking_service.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import tn.esprit.booking_service.entity.Payment;
import tn.esprit.booking_service.service.CardPaymentService;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/bookings/{id}/payment")
@RequiredArgsConstructor
public class CardPaymentController {

    private final CardPaymentService cardPaymentService;

    @PostMapping("/checkout")
    @Operation(summary = "Ouvrir une page de paiement Stripe")
    @ApiResponse(responseCode = "200", description = "Adresse de la page de paiement")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "404", description = "Réservation inconnue ou d'un autre passager")
    @ApiResponse(responseCode = "409", description = "Réservation non confirmée ou déjà payée, ou montant trop faible")
    @ApiResponse(responseCode = "502", description = "Stripe indisponible ou opération refusée")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    public Map<String, String> checkout(@PathVariable String id) {
        return Map.of("url", cardPaymentService.checkout(id));
    }

    @PostMapping("/confirm")
    @Operation(summary = "Confirmer un paiement Stripe")
    @ApiResponse(responseCode = "200", description = "Paiement enregistré")
    @ApiResponse(responseCode = "400", description = "Paramètre sessionId absent")
    @ApiResponse(responseCode = "403", description = "Aucun profil utilisateur")
    @ApiResponse(responseCode = "404", description = "Réservation inconnue ou d'un autre passager")
    @ApiResponse(responseCode = "409", description = "Paiement non confirmé par Stripe")
    @ApiResponse(responseCode = "502", description = "Stripe indisponible ou opération refusée")
    @ApiResponse(responseCode = "503", description = "Service Utilisateurs indisponible")
    public Payment confirm(@PathVariable String id, @RequestParam String sessionId) {
        return cardPaymentService.confirm(id, sessionId);
    }
}