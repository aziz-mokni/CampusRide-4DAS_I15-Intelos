package com.campusride.meeting.presentation.controller;

import com.campusride.meeting.application.usecase.*;
import com.campusride.meeting.domain.model.Attachment;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.presentation.dto.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.resilience.annotation.Retryable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.List;

@RestController
@RequestMapping("/api/v1/conversations")
@Tag(name = "Messagerie")
@RequiredArgsConstructor
// Deux ecritures en meme temps sur une conversation : la seconde est rejouee sur la version a jour, sans perdre de message.
@Retryable(includes = OptimisticLockingFailureException.class, maxRetries = 20, delay = 10, jitter = 10)
public class ConversationController {

    private final CreateConversationUseCase createConversation;
    private final ListConversationsUseCase listConversations;
    private final DeleteConversationUseCase deleteConversation;
    private final GetMessagesUseCase getMessages;
    private final SendMessageUseCase sendMessage;
    private final EditMessageUseCase editMessage;
    private final DeleteMessageUseCase deleteMessage;
    private final UploadAttachmentUseCase uploadAttachment;
    private final GetAttachmentUseCase getAttachment;

    @PostMapping
    @Operation(summary = "Créer une conversation, ou retrouver celle qui existe déjà avec les mêmes participants")
    @ApiResponse(responseCode = "201", description = "Conversation créée")
    @ApiResponse(responseCode = "200", description = "Conversation existante")
    @ApiResponse(responseCode = "400", description = "Aucun autre participant")
    public ResponseEntity<ConversationResponse> create(@AuthenticationPrincipal Jwt jwt,
                                                       @Valid @RequestBody CreateConversationRequest request) {
        CreateConversationUseCase.Result result =
                createConversation.execute(jwt.getSubject(), request.tripId(), request.participantIds());
        Conversation c = result.conversation();
        ConversationResponse body = ConversationResponse.from(c, jwt.getSubject());
        if (!result.created()) {
            return ResponseEntity.ok(body);
        }
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}/messages").buildAndExpand(c.getId()).toUri();
        return ResponseEntity.created(location).body(body);
    }

    @GetMapping
    @Operation(summary = "Mes conversations, la plus récente en premier")
    @ApiResponse(responseCode = "200", description = "Conversations, liste vide si aucune")
    public List<ConversationResponse> mine(@AuthenticationPrincipal Jwt jwt) {
        return listConversations.execute(jwt.getSubject()).stream()
                .map(c -> ConversationResponse.from(c, jwt.getSubject())).toList();
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Supprimer la conversation pour moi seulement")
    @ApiResponse(responseCode = "204", description = "Conversation supprimée")
    @ApiResponse(responseCode = "403", description = "L'appelant ne participe pas à la conversation")
    @ApiResponse(responseCode = "404", description = "Conversation inconnue")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        deleteConversation.execute(id, jwt.getSubject());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/messages")
    @Operation(summary = "Historique du chat ; marque les messages reçus comme lus et publie message.read")
    @ApiResponse(responseCode = "200", description = "Messages")
    @ApiResponse(responseCode = "403", description = "L'appelant ne participe pas à la conversation")
    @ApiResponse(responseCode = "404", description = "Conversation inconnue")
    public List<MessageResponse> messages(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return getMessages.execute(id, jwt.getSubject()).stream().map(MessageResponse::from).toList();
    }

    @PostMapping("/{id}/messages")
    @Operation(summary = "Envoyer un message texte, une photo ou une position")
    @ApiResponse(responseCode = "201", description = "Message envoyé")
    @ApiResponse(responseCode = "400", description = "Contenu manquant ou invalide pour ce type de message")
    @ApiResponse(responseCode = "403", description = "L'appelant ne participe pas à la conversation")
    @ApiResponse(responseCode = "404", description = "Conversation inconnue")
    public ResponseEntity<MessageResponse> send(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                                @Valid @RequestBody SendMessageRequest request) {
        Message m = sendMessage.execute(id, jwt.getSubject(), request.type(), request.text(),
                request.attachmentId(), request.latitude(), request.longitude());
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{messageId}").buildAndExpand(m.getId()).toUri();
        return ResponseEntity.created(location).body(MessageResponse.from(m));
    }

    @PutMapping("/{id}/messages/{messageId}")
    @Operation(summary = "Modifier mon message texte")
    @ApiResponse(responseCode = "200", description = "Message modifié")
    @ApiResponse(responseCode = "400", description = "Texte vide, message supprimé ou qui n'est pas du texte")
    @ApiResponse(responseCode = "403", description = "Message d'un autre participant")
    @ApiResponse(responseCode = "404", description = "Conversation ou message inconnu")
    public MessageResponse edit(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                @PathVariable String messageId, @Valid @RequestBody EditMessageRequest request) {
        return MessageResponse.from(editMessage.execute(id, jwt.getSubject(), messageId, request.text()));
    }

    @DeleteMapping("/{id}/messages/{messageId}")
    @Operation(summary = "Supprimer mon message pour tout le monde")
    @ApiResponse(responseCode = "204", description = "Message supprimé")
    @ApiResponse(responseCode = "403", description = "Message d'un autre participant")
    @ApiResponse(responseCode = "404", description = "Conversation ou message inconnu")
    public ResponseEntity<Void> removeMessage(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                              @PathVariable String messageId) {
        deleteMessage.execute(id, jwt.getSubject(), messageId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping(value = "/{id}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Envoyer une photo (JPEG, PNG, GIF, WebP, 5 Mo max), à poster ensuite avec type=IMAGE")
    @ApiResponse(responseCode = "201", description = "Photo enregistrée")
    @ApiResponse(responseCode = "400", description = "Fichier vide ou format non accepté")
    @ApiResponse(responseCode = "403", description = "L'appelant ne participe pas à la conversation")
    @ApiResponse(responseCode = "404", description = "Conversation inconnue")
    @ApiResponse(responseCode = "413", description = "Photo de plus de 5 Mo")
    public ResponseEntity<AttachmentResponse> upload(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                                     @RequestParam("file") MultipartFile file) throws IOException {
        Attachment a = uploadAttachment.execute(id, jwt.getSubject(), file.getBytes());
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{attachmentId}").buildAndExpand(a.getId()).toUri();
        return ResponseEntity.created(location).body(AttachmentResponse.from(a));
    }

    @GetMapping("/{id}/attachments/{attachmentId}")
    @Operation(summary = "Télécharger une photo de la conversation")
    @ApiResponse(responseCode = "200", description = "Photo")
    @ApiResponse(responseCode = "403", description = "L'appelant ne participe pas à la conversation")
    @ApiResponse(responseCode = "404", description = "Conversation ou photo inconnue")
    public ResponseEntity<byte[]> attachment(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                             @PathVariable String attachmentId) {
        Attachment a = getAttachment.execute(id, attachmentId, jwt.getSubject());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(a.getContentType()))
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .body(a.getData());
    }
}
