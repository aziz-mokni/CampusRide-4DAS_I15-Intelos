package com.campusride.meeting.presentation.controller;

import com.campusride.meeting.application.usecase.*;
import com.campusride.meeting.domain.model.Attachment;
import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.presentation.dto.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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
    @Operation(summary = "Creer une conversation (201) ou retrouver celle qui existe deja avec les memes participants (200)")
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
    @Operation(summary = "Mes conversations, la plus recente en premier (200, 401)")
    public List<ConversationResponse> mine(@AuthenticationPrincipal Jwt jwt) {
        return listConversations.execute(jwt.getSubject()).stream()
                .map(c -> ConversationResponse.from(c, jwt.getSubject())).toList();
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Supprimer la conversation pour moi seulement (204, 401, 403, 404)")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        deleteConversation.execute(id, jwt.getSubject());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/messages")
    @Operation(summary = "Historique du chat, marque les messages entrants comme lus et publie message.read (200, 401, 403, 404)")
    public List<MessageResponse> messages(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return getMessages.execute(id, jwt.getSubject()).stream().map(MessageResponse::from).toList();
    }

    @PostMapping("/{id}/messages")
    @Operation(summary = "Envoyer un message texte, une photo ou une position (201 + Location, 400, 401, 403, 404)")
    public ResponseEntity<MessageResponse> send(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                                @Valid @RequestBody SendMessageRequest request) {
        Message m = sendMessage.execute(id, jwt.getSubject(), request.type(), request.text(),
                request.attachmentId(), request.latitude(), request.longitude());
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{messageId}").buildAndExpand(m.getId()).toUri();
        return ResponseEntity.created(location).body(MessageResponse.from(m));
    }

    @PutMapping("/{id}/messages/{messageId}")
    @Operation(summary = "Modifier mon message texte (200, 400, 401, 403, 404)")
    public MessageResponse edit(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                @PathVariable String messageId, @Valid @RequestBody EditMessageRequest request) {
        return MessageResponse.from(editMessage.execute(id, jwt.getSubject(), messageId, request.text()));
    }

    @DeleteMapping("/{id}/messages/{messageId}")
    @Operation(summary = "Supprimer mon message pour tout le monde (204, 401, 403, 404)")
    public ResponseEntity<Void> removeMessage(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                              @PathVariable String messageId) {
        deleteMessage.execute(id, jwt.getSubject(), messageId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping(value = "/{id}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Envoyer une photo (JPEG, PNG, GIF, WebP, 5 Mo max) puis la poster avec type=IMAGE (201, 400, 403, 404)")
    public ResponseEntity<AttachmentResponse> upload(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                                     @RequestParam("file") MultipartFile file) throws IOException {
        Attachment a = uploadAttachment.execute(id, jwt.getSubject(), file.getBytes());
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{attachmentId}").buildAndExpand(a.getId()).toUri();
        return ResponseEntity.created(location).body(AttachmentResponse.from(a));
    }

    @GetMapping("/{id}/attachments/{attachmentId}")
    @Operation(summary = "Telecharger une photo de la conversation (200, 401, 403, 404)")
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
