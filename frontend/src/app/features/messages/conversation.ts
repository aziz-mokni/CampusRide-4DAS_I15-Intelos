import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideImage, lucideMapPin, lucidePencil, lucideSendHorizontal, lucideTrash2 } from '@ng-icons/lucide';
import { catchError, firstValueFrom, of } from 'rxjs';

import { ZardButtonComponent } from '@/shared/components/button';
import { ZardDialogService } from '@/shared/components/dialog';
import { ZardTextareaComponent } from '@/shared/components/textarea';
import {
  API,
  AttachmentResponse,
  ConversationResponse,
  MessageResponse,
  MessageType,
} from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, V, applyProblem, clean, submittable } from '../../core/forms';
import { People, fullName } from '../../core/people';
import { Toaster } from '../../core/toast';
import { confirmAction } from '../account/confirm';
import { ChatImage } from './chat-image';

const POLL_MS = 4_000;
const MAX_MS = 60_000;
const MAX_LEN = 2000;
const MAX_UPLOAD = 5 * 1024 * 1024; // backend limit
const MAX_SIDE = 1280; // photos are downscaled before upload
const timeFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'short', timeStyle: 'short' });

interface Bubble extends MessageResponse {
  state?: 'sending' | 'failed';
}

/** Changes whenever a message is added, edited or deleted, so the poll re-renders on any of them. */
const signature = (l: MessageResponse[]) =>
  l.map((m) => `${m.id}:${m.editedAt ?? ''}:${m.deleted ? 'd' : ''}:${m.readBy?.join(',') ?? ''}`).join('|');

/** Re-encodes a photo as JPEG (max 1280 px) so it stays small; small files are sent untouched. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file; // would lose the animation
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1024 * 1024) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.fillStyle = '#fff'; // PNG transparency would turn black in a JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
  return blob ?? file;
}

@Component({
  selector: 'app-conversation-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, NgIcon, ZardButtonComponent, ZardTextareaComponent, FORM_HELPERS, ChatImage],
  viewProviders: [provideIcons({ lucideSendHorizontal, lucideImage, lucideMapPin, lucidePencil, lucideTrash2 })],
  template: `
    <section aria-labelledby="chat-h" class="mx-auto flex h-[calc(100dvh-10.5rem)] md:h-[calc(100dvh-8.5rem)] max-w-3xl flex-col">
      <div class="mb-3 flex items-center gap-3">
        <a routerLink="/messages" class="text-muted-foreground text-sm hover:underline">← Messages</a>
        <h1 id="chat-h" class="min-w-0 flex-1 truncate text-xl font-medium tracking-tight">{{ title() }}</h1>
        @if (!fatal()) {
          <button z-button zType="ghost" zSize="sm" type="button" (click)="removeConversation()">
            <ng-icon name="lucideTrash2" aria-hidden="true" /><span class="max-sm:sr-only">Supprimer la conversation</span>
          </button>
        }
      </div>

      @if (fatal()) {
        <p role="alert" class="text-destructive rounded-md border p-4">{{ fatal() }}</p>
      } @else {
        @if (pollError()) {
          <p role="status" class="mb-2 text-sm text-amber-700 dark:text-amber-300">{{ pollError() }} Nouvel essai automatique.</p>
        }
        <div
          #log
          role="log"
          aria-live="polite"
          aria-label="Messages de la conversation"
          tabindex="0"
          class="bg-muted/30 relative flex-1 space-y-2 overflow-y-auto rounded-xl border p-3"
        >
          @if (!loaded()) {
            <p class="text-muted-foreground text-sm">Chargement…</p>
          } @else if (!bubbles().length) {
            <p class="text-muted-foreground text-sm">Aucun message. Écrivez le premier.</p>
          }
          @for (m of bubbles(); track m.id) {
            @let mine = m.senderId === session.sub;
            <div class="flex" [class.justify-end]="mine">
              <div
                class="max-w-[80%] rounded-2xl px-3 py-2 text-sm"
                [class]="mine ? 'bg-primary text-primary-foreground rounded-br-sm' : 'bg-card rounded-bl-sm border'"
                [class.opacity-60]="m.state === 'sending'"
                [class.ring-destructive]="m.state === 'failed'"
                [class.ring-2]="m.state === 'failed'"
              >
                <span class="sr-only">{{ mine ? 'Vous' : 'Participant' }} :</span>
                @if (m.deleted) {
                  <p class="italic opacity-75">{{ mine ? 'Vous avez supprimé ce message.' : 'Ce message a été supprimé.' }}</p>
                } @else if (editingId() === m.id) {
                  <label [attr.for]="'edit-' + m.id" class="sr-only">Modifier le message</label>
                  <textarea
                    [id]="'edit-' + m.id"
                    rows="2"
                    [attr.maxlength]="maxLen"
                    class="text-foreground bg-background w-full rounded-md border p-2"
                    [value]="editText()"
                    (input)="editText.set($any($event.target).value)"
                    (keydown.escape)="cancelEdit()"
                  ></textarea>
                  <div class="mt-1 flex justify-end gap-2">
                    <button type="button" class="underline" (click)="cancelEdit()">Annuler</button>
                    <button type="button" class="font-semibold underline" (click)="saveEdit(m)">Enregistrer</button>
                  </div>
                } @else {
                  @switch (m.type) {
                    @case ('IMAGE') {
                      @if (m.attachmentId) {
                        <app-chat-image [conversationId]="id()" [attachmentId]="m.attachmentId" />
                      }
                    }
                    @case ('LOCATION') {
                      <a
                        [href]="mapUrl(m)"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="flex items-center gap-2 underline"
                      >
                        <ng-icon name="lucideMapPin" aria-hidden="true" />
                        <span>
                          Position partagée<br />
                          <span class="text-xs opacity-75">{{ m.latitude?.toFixed(5) }}, {{ m.longitude?.toFixed(5) }} · Ouvrir la carte</span>
                        </span>
                      </a>
                    }
                    @default {
                      <p class="break-words whitespace-pre-wrap">{{ m.text }}</p>
                    }
                  }
                }
                <p class="mt-1 flex flex-wrap items-center gap-x-2 text-xs opacity-75">
                  @switch (m.state) {
                    @case ('sending') { Envoi… }
                    @case ('failed') {
                      <span>Échec de l’envoi.</span>
                      <button type="button" class="ml-1 font-semibold underline" (click)="retry(m)">Réessayer</button>
                    }
                    @default {
                      <time [attr.datetime]="m.sentAt">{{ fmt(m.sentAt) }}</time>
                      @if (m.editedAt && !m.deleted) { <span>(modifié)</span> }
                      @if (isReadByAll(m) && !m.deleted) { <span>Lu</span> }
                      @if (mine && !m.deleted && editingId() !== m.id && !m.id.startsWith('tmp-')) {
                        @if (m.type === 'TEXT') {
                          <button type="button" class="underline" (click)="startEdit(m)">Modifier</button>
                        }
                        <button type="button" class="underline" (click)="removeMessage(m)">Supprimer</button>
                      }
                    }
                  }
                </p>
              </div>
            </div>
          }
        </div>

        <form [formGroup]="form" (ngSubmit)="send()" class="mt-3" aria-label="Écrire un message">
          <label for="chat-text" class="mb-1 block text-sm font-medium">Votre message</label>
          <div class="flex items-end gap-2">
            <textarea
              z-textarea
              id="chat-text"
              name="text"
              formControlName="text"
              rows="2"
              [attr.maxlength]="maxLen"
              required
              enterkeyhint="send"
              aria-describedby="chat-text-err chat-text-hint"
              class="flex-1"
              (keydown.enter)="onEnter($event)"
            ></textarea>
            <input #file type="file" accept="image/jpeg,image/png,image/gif,image/webp" class="hidden" (change)="onFile($event)" />
            <button z-button zType="outline" type="button" aria-label="Envoyer une photo" [zDisabled]="busy()" (click)="file.click()">
              <ng-icon name="lucideImage" aria-hidden="true" />
            </button>
            <button z-button zType="outline" type="button" aria-label="Partager ma position actuelle" [zDisabled]="busy()" (click)="shareLocation()">
              <ng-icon name="lucideMapPin" aria-hidden="true" />
            </button>
            <button z-button type="submit"><ng-icon name="lucideSendHorizontal" aria-hidden="true" /> Envoyer</button>
          </div>
          <div class="flex justify-between gap-2">
            <app-field-error [control]="form.controls.text" id="chat-text-err" />
            <span id="chat-text-hint" class="text-muted-foreground mt-1 shrink-0 text-xs">
              {{ form.controls.text.value.length }}/{{ maxLen }} · Entrée pour envoyer, Maj+Entrée pour un retour à la ligne
            </span>
          </div>
        </form>
      }
    </section>
  `,
})
export class ConversationPage {
  readonly id = input.required<string>();

  protected readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly dialog = inject(ZardDialogService);
  private readonly toaster = inject(Toaster);
  protected readonly maxLen = MAX_LEN;
  protected readonly fmt = (iso: string) => timeFmt.format(new Date(iso));

  protected readonly form = inject(NonNullableFormBuilder).group({
    text: ['', [V.notBlank, Validators.maxLength(MAX_LEN)]],
  });

  private readonly server = signal<MessageResponse[]>([]);
  private readonly pending = signal<Bubble[]>([]);
  protected readonly bubbles = computed<Bubble[]>(() => [...this.server(), ...this.pending()]);
  protected readonly loaded = signal(false);
  protected readonly fatal = signal('');
  protected readonly pollError = signal('');
  protected readonly editingId = signal('');
  protected readonly editText = signal('');
  protected readonly busy = signal(false);
  private readonly people = inject(People);
  protected readonly title = signal('Conversation');
  private readonly participantIds = signal<string[]>([]);
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');

  private timer?: ReturnType<typeof setTimeout>;
  private delay = POLL_MS;
  private seq = 0;
  private destroyed = false;

  constructor() {
    const onVisibility = () => (document.visibilityState === 'visible' ? this.poll() : clearTimeout(this.timer));
    document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.timer);
      document.removeEventListener('visibilitychange', onVisibility);
    });
    // Re-runs when navigating between conversations (same component instance, new id).
    effect(() => {
      this.id();
      this.server.set([]);
      this.pending.set([]);
      this.editingId.set('');
      this.loaded.set(false);
      this.fatal.set('');
      this.loadTitle();
      this.poll(true);
    });
  }

  /** Title = the other participant's name. */
  private async loadTitle(): Promise<void> {
    const id = this.id();
    this.title.set('Conversation');
    const convs = await firstValueFrom(
      this.http.get<ConversationResponse[]>(`${API}/conversations`).pipe(catchError(() => of([] as ConversationResponse[]))),
    );
    const participants = convs.find((c) => c.id === id)?.participantIds ?? [];
    if (id === this.id()) this.participantIds.set(participants);
    const other = participants.find((p) => p !== this.session.sub);
    if (!other) return;
    const user = await this.people.byKeycloakId(other);
    if (user && id === this.id()) this.title.set(fullName(user));
  }

  private async poll(scrollToEnd = false): Promise<void> {
    clearTimeout(this.timer);
    const id = this.id();
    try {
      const list = await firstValueFrom(this.http.get<MessageResponse[]>(`${API}/conversations/${id}/messages`));
      if (id !== this.id()) return;
      if (signature(list) !== signature(this.server())) {
        this.keepPinned(scrollToEnd);
        this.server.set(list);
      }
      this.loaded.set(true);
      this.pollError.set('');
      this.delay = POLL_MS;
    } catch (e) {
      if (id !== this.id()) return;
      if (e instanceof HttpErrorResponse && (e.status === 403 || e.status === 404)) {
        this.fatal.set(
          e.status === 403 ? 'Vous ne participez pas à cette conversation.' : 'Cette conversation est introuvable.',
        );
        return; // no more polling
      }
      this.pollError.set(applyProblem(e));
      this.delay = Math.min(this.delay * 2, MAX_MS);
    }
    clearTimeout(this.timer);
    if (!this.destroyed && document.visibilityState === 'visible') this.timer = setTimeout(() => this.poll(), this.delay);
  }

  protected onEnter(e: Event): void {
    // (keydown.enter) doesn't fire for Shift+Enter; skip IME composition.
    if ((e as KeyboardEvent).isComposing) return;
    e.preventDefault();
    this.send();
  }

  protected mapUrl(m: MessageResponse): string {
    return `https://www.openstreetmap.org/?mlat=${m.latitude}&mlon=${m.longitude}#map=16/${m.latitude}/${m.longitude}`;
  }

  protected isReadByAll(message: MessageResponse): boolean {
    if (message.senderId !== this.session.sub) return false;
    const recipients = this.participantIds().filter((participant) => participant !== message.senderId);
    return recipients.length > 0 && recipients.every((participant) => message.readBy?.includes(participant));
  }

  // ---- send: text ----

  protected send(): void {
    if (!submittable(this.form)) return;
    const { text } = clean(this.form.getRawValue());
    const bubble: Bubble = {
      id: `tmp-${++this.seq}`,
      senderId: this.session.sub,
      type: 'TEXT',
      text,
      attachmentId: null,
      latitude: null,
      longitude: null,
      sentAt: new Date().toISOString(),
      editedAt: null,
      deleted: false,
      readBy: [],
      state: 'sending',
    };
    this.keepPinned(true);
    this.pending.update((l) => [...l, bubble]);
    this.form.reset();
    this.post(bubble);
  }

  protected retry(b: Bubble): void {
    this.setPending(b.id, 'sending');
    this.post(b);
  }

  private async post(b: Bubble): Promise<void> {
    const id = this.id();
    try {
      const msg = await firstValueFrom(this.http.post<MessageResponse>(`${API}/conversations/${id}/messages`, { type: 'TEXT', text: b.text }));
      if (id !== this.id()) return;
      this.pending.update((l) => l.filter((x) => x.id !== b.id));
      // A poll may already have fetched it.
      this.server.update((l) => (l.some((x) => x.id === msg.id) ? l : [...l, msg]));
    } catch {
      this.setPending(b.id, 'failed');
    }
  }

  private setPending(id: string, state: Bubble['state']): void {
    this.pending.update((l) => l.map((x) => (x.id === id ? { ...x, state } : x)));
  }

  // ---- send: photo ----

  protected async onFile(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // lets the same photo be picked again
    if (!file || this.busy()) return;
    if (!file.type.startsWith('image/')) return void this.toaster.error('Choisissez une image (JPEG, PNG, GIF ou WebP).');
    const id = this.id();
    this.busy.set(true);
    try {
      const blob = await shrink(file);
      if (blob.size > MAX_UPLOAD) return void this.toaster.error('Cette photo est trop volumineuse (5 Mo maximum).');
      const body = new FormData();
      body.append('file', blob, file.name);
      const att = await firstValueFrom(this.http.post<AttachmentResponse>(`${API}/conversations/${id}/attachments`, body));
      await this.postRich(id, 'IMAGE', { attachmentId: att.id });
    } catch (err) {
      this.toaster.error(applyProblem(err));
    } finally {
      this.busy.set(false);
    }
  }

  // ---- send: current location ----

  protected async shareLocation(): Promise<void> {
    if (this.busy()) return;
    if (!('geolocation' in navigator)) return void this.toaster.error('Votre navigateur ne permet pas la géolocalisation.');
    const id = this.id();
    this.busy.set(true);
    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 10_000 }),
      );
      const ok = await confirmAction(
        this.dialog,
        'Partager votre position ?',
        'Votre position actuelle sera envoyée dans cette conversation.',
        'Envoyer',
        false,
      );
      if (!ok) return;
      await this.postRich(id, 'LOCATION', { latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    } catch (err) {
      if (err instanceof GeolocationPositionError) {
        this.toaster.error(
          err.code === err.PERMISSION_DENIED
            ? 'Autorisez la localisation dans votre navigateur pour partager votre position.'
            : 'Position indisponible pour le moment. Réessayez.',
        );
      } else {
        this.toaster.error(applyProblem(err));
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async postRich(
    id: string,
    type: MessageType,
    extra: { attachmentId?: string; latitude?: number; longitude?: number },
  ): Promise<void> {
    const msg = await firstValueFrom(this.http.post<MessageResponse>(`${API}/conversations/${id}/messages`, { type, ...extra }));
    if (id !== this.id()) return;
    this.keepPinned(true);
    this.server.update((l) => (l.some((x) => x.id === msg.id) ? l : [...l, msg]));
  }

  // ---- edit / delete a message ----

  protected startEdit(m: MessageResponse): void {
    this.editText.set(m.text ?? '');
    this.editingId.set(m.id);
  }

  protected cancelEdit(): void {
    this.editingId.set('');
  }

  protected async saveEdit(m: MessageResponse): Promise<void> {
    const text = this.editText().trim();
    if (!text) return void this.toaster.error('Le message ne peut pas être vide.');
    if (text === m.text) return this.cancelEdit();
    try {
      const updated = await firstValueFrom(
        this.http.put<MessageResponse>(`${API}/conversations/${this.id()}/messages/${m.id}`, { text }),
      );
      this.server.update((l) => l.map((x) => (x.id === updated.id ? updated : x)));
      this.cancelEdit();
    } catch (e) {
      this.toaster.error(applyProblem(e));
    }
  }

  protected async removeMessage(m: MessageResponse): Promise<void> {
    const ok = await confirmAction(
      this.dialog,
      'Supprimer ce message ?',
      'Il sera supprimé pour tous les participants de la conversation.',
      'Supprimer',
    );
    if (!ok) return;
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/conversations/${this.id()}/messages/${m.id}`));
      this.server.update((l) =>
        l.map((x) => (x.id === m.id ? { ...x, deleted: true, text: null, attachmentId: null, latitude: null, longitude: null } : x)),
      );
    } catch (e) {
      this.toaster.error(applyProblem(e));
    }
  }

  protected async removeConversation(): Promise<void> {
    const ok = await confirmAction(
      this.dialog,
      'Supprimer la conversation ?',
      'Elle disparaît de votre liste et l’historique est effacé pour vous. L’autre personne la conserve.',
      'Supprimer',
    );
    if (!ok) return;
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/conversations/${this.id()}`));
      await this.router.navigate(['/messages']);
    } catch (e) {
      this.toaster.error(applyProblem(e));
    }
  }

  /** Call before adding content: scrolls to the end after render if the user was already at the bottom. */
  private keepPinned(force = false): void {
    const el = this.log()?.nativeElement;
    const atBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (!force && !atBottom) return;
    afterNextRender(
      () => {
        const e = this.log()?.nativeElement;
        if (e) e.scrollTop = e.scrollHeight;
      },
      { injector: this.injector },
    );
  }
}
