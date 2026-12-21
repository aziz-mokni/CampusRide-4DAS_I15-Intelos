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
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSendHorizontal } from '@ng-icons/lucide';
import { catchError, firstValueFrom, of } from 'rxjs';

import { ZardButtonComponent } from '@/shared/components/button';
import { ZardTextareaComponent } from '@/shared/components/textarea';
import { API, ConversationResponse, MessageResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, V, applyProblem, clean, submittable } from '../../core/forms';
import { People, fullName } from '../../core/people';

const POLL_MS = 4_000;
const MAX_MS = 60_000;
const MAX_LEN = 2000;
const timeFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'short', timeStyle: 'short' });

interface Bubble extends MessageResponse {
  state?: 'sending' | 'failed';
}

@Component({
  selector: 'app-conversation-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, NgIcon, ZardButtonComponent, ZardTextareaComponent, FORM_HELPERS],
  viewProviders: [provideIcons({ lucideSendHorizontal })],
  template: `
    <section aria-labelledby="chat-h" class="mx-auto flex h-[calc(100dvh-8rem)] max-w-3xl flex-col">
      <div class="mb-3 flex items-center gap-3">
        <a routerLink="/messages" class="text-muted-foreground text-sm hover:underline">← Messages</a>
        <h1 id="chat-h" class="text-xl font-semibold tracking-tight">{{ title() }}</h1>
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
          class="bg-muted/30 flex-1 space-y-2 overflow-y-auto rounded-lg border p-3"
        >
          @if (!loaded()) {
            <p class="text-muted-foreground text-sm">Chargement…</p>
          } @else if (!bubbles().length) {
            <p class="text-muted-foreground text-sm">Aucun message. Écrivez le premier !</p>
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
                <p class="break-words whitespace-pre-wrap">{{ m.text }}</p>
                <p class="mt-1 text-[11px] opacity-75">
                  @switch (m.state) {
                    @case ('sending') { Envoi… }
                    @case ('failed') {
                      <span>Échec de l’envoi.</span>
                      <button type="button" class="ml-1 font-semibold underline" (click)="retry(m)">Réessayer</button>
                    }
                    @default { <time [attr.datetime]="m.sentAt">{{ fmt(m.sentAt) }}</time> }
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
  private readonly people = inject(People);
  protected readonly title = signal('Conversation');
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
    const other = convs.find((c) => c.id === id)?.participantIds.find((p) => p !== this.session.sub);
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
      const prev = this.server();
      if (list.length !== prev.length || list.at(-1)?.id !== prev.at(-1)?.id) {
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

  protected send(): void {
    if (!submittable(this.form)) return;
    const { text } = clean(this.form.getRawValue());
    const bubble: Bubble = {
      id: `tmp-${++this.seq}`,
      senderId: this.session.sub,
      text,
      sentAt: new Date().toISOString(),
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
      const msg = await firstValueFrom(this.http.post<MessageResponse>(`${API}/conversations/${id}/messages`, { text: b.text }));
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
