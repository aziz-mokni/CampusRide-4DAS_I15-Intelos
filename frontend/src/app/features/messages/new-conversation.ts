import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMessageSquare } from '@ng-icons/lucide';
import { firstValueFrom } from 'rxjs';

import { ZardButtonComponent } from '@/shared/components/button';
import { API, ConversationResponse, UserSummary } from '../../core/api.models';
import { applyProblem } from '../../core/forms';
import { fullName } from '../../core/people';
import { Toaster } from '../../core/toast';

@Component({
  selector: 'app-new-conversation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgIcon, ZardButtonComponent],
  viewProviders: [provideIcons({ lucideMessageSquare })],
  template: `
    <section aria-labelledby="new-h" class="mx-auto max-w-3xl">
      <div class="mb-4 flex items-center gap-3">
        <a routerLink="/messages" class="text-muted-foreground text-sm hover:underline">← Messages</a>
        <h1 id="new-h" class="text-2xl font-semibold tracking-tight">Nouvelle conversation</h1>
      </div>

      <label for="driver-q" class="mb-1 block text-sm font-medium">Rechercher un conducteur par nom</label>
      <input
        id="driver-q"
        type="search"
        autocomplete="off"
        placeholder="Ex. Imen Hammami"
        class="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
        (input)="onInput($any($event.target).value)"
      />
      <p class="text-muted-foreground mt-1 text-xs">Saisissez au moins 2 caractères.</p>

      <div class="mt-4" aria-live="polite">
        @if (searching()) {
          <p role="status" class="text-muted-foreground text-sm">Recherche…</p>
        } @else if (results().length) {
          <ul class="divide-y rounded-lg border">
            @for (u of results(); track u.id) {
              <li class="flex items-center justify-between gap-3 p-3">
                <span class="font-medium">{{ name(u) }}</span>
                <button z-button zType="outline" type="button" [zLoading]="busyId() === u.id" (click)="start(u)">
                  <ng-icon name="lucideMessageSquare" aria-hidden="true" /> Écrire
                </button>
              </li>
            }
          </ul>
        } @else if (searched()) {
          <p class="text-muted-foreground text-sm">Aucun conducteur trouvé.</p>
        }
      </div>
    </section>
  `,
})
export class NewConversation {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);

  protected readonly results = signal<UserSummary[]>([]);
  protected readonly searching = signal(false);
  protected readonly searched = signal(false);
  protected readonly busyId = signal('');
  protected readonly name = fullName;
  private timer?: ReturnType<typeof setTimeout>;

  protected onInput(value: string): void {
    clearTimeout(this.timer);
    const q = value.trim();
    if (q.length < 2) {
      this.results.set([]);
      this.searched.set(false);
      return;
    }
    this.timer = setTimeout(() => this.search(q), 300);
  }

  private async search(q: string): Promise<void> {
    this.searching.set(true);
    try {
      const list = await firstValueFrom(this.http.get<UserSummary[]>(`${API}/users/search`, { params: { q } }));
      this.results.set(list);
      this.searched.set(true);
    } catch (e) {
      this.toaster.error(applyProblem(e));
    } finally {
      this.searching.set(false);
    }
  }

  protected async start(u: UserSummary): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(u.id);
    try {
      // POST /conversations does not dedupe: reuse an existing direct conversation first.
      const convs = await firstValueFrom(this.http.get<ConversationResponse[]>(`${API}/conversations`));
      const existing = convs.find(
        (c) => !c.tripId && c.participantIds.length === 2 && c.participantIds.includes(u.keycloakId),
      );
      const conv =
        existing ??
        (await firstValueFrom(
          this.http.post<ConversationResponse>(`${API}/conversations`, { participantIds: [u.keycloakId] }),
        ));
      await this.router.navigate(['/messages', conv.id]);
    } catch (e) {
      this.toaster.error(applyProblem(e));
    } finally {
      this.busyId.set('');
    }
  }
}
