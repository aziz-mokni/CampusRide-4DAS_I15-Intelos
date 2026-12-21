import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMessagesSquare } from '@ng-icons/lucide';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';

import { ZardButtonComponent } from '@/shared/components/button';
import { ZardEmptyComponent } from '@/shared/components/empty';
import { API, ConversationResponse, TripResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { applyProblem } from '../../core/forms';
import { People, fullName } from '../../core/people';

const dateFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'medium', timeStyle: 'short' });

@Component({
  selector: 'app-conversations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgIcon, ZardEmptyComponent, ZardButtonComponent],
  viewProviders: [provideIcons({ lucideMessagesSquare })],
  template: `
    <section aria-labelledby="conv-h" class="mx-auto max-w-3xl">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h1 id="conv-h" class="text-2xl font-semibold tracking-tight">Messages</h1>
        <a z-button routerLink="/messages/new">Nouvelle conversation</a>
      </div>
      @if (error()) {
        <p role="alert" class="text-destructive">{{ error() }}</p>
      } @else if (!convs()) {
        <p role="status" class="text-muted-foreground">Chargement…</p>
      } @else if (convs()!.length) {
        <ul class="divide-y rounded-lg border">
          @for (c of convs(); track c.id) {
            @let t = c.tripId ? trips()[c.tripId] : null;
            <li>
              <a [routerLink]="['/messages', c.id]" class="hover:bg-muted flex items-center gap-3 p-3">
                <ng-icon name="lucideMessagesSquare" aria-hidden="true" class="text-muted-foreground shrink-0" />
                <span class="min-w-0 flex-1">
                  <span class="block font-medium">{{ title(c) }}</span>
                  <span class="text-muted-foreground block text-sm">
                    @if (t) { {{ t.departure.campus }} → {{ t.arrival.campus }} · {{ fmt(t.date) }} · }
                    {{ c.messageCount }} message{{ c.messageCount > 1 ? 's' : '' }}
                  </span>
                </span>
              </a>
            </li>
          }
        </ul>
      } @else {
        <z-empty
          zIcon="lucideMessagesSquare"
          zTitle="Aucune conversation"
          zDescription="Cliquez sur « Nouvelle conversation » pour écrire à un conducteur."
        />
      }
    </section>
  `,
})
export class Conversations {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly people = inject(People);
  protected readonly convs = signal<ConversationResponse[] | null>(null);
  protected readonly trips = signal<Record<string, TripResponse | null>>({});
  protected readonly names = signal<Record<string, string>>({});
  protected readonly error = signal('');
  protected readonly fmt = (iso: string) => dateFmt.format(new Date(iso));

  constructor() {
    this.load();
  }

  /** The other participant's name (the driver for a passenger, the passenger for a driver). */
  protected title(c: ConversationResponse): string {
    const other = c.participantIds.find((p) => p !== this.session.sub);
    return (other && this.names()[other]) || 'Conversation';
  }

  private async load(): Promise<void> {
    try {
      const convs = await firstValueFrom(this.http.get<ConversationResponse[]>(`${API}/conversations`));
      this.convs.set(convs);
      void this.loadNames(convs);
      const ids = [...new Set(convs.map((c) => c.tripId).filter((id): id is string => !!id))];
      if (!ids.length) return;
      // A deleted/unreachable trip just falls back to no route label.
      const trips = await firstValueFrom(
        forkJoin(ids.map((id) => this.http.get<TripResponse>(`${API}/trips/${id}`).pipe(catchError(() => of(null))))),
      );
      this.trips.set(Object.fromEntries(ids.map((id, i) => [id, trips[i]])));
    } catch (e) {
      this.error.set(applyProblem(e));
    }
  }

  private async loadNames(convs: ConversationResponse[]): Promise<void> {
    const others = [...new Set(convs.flatMap((c) => c.participantIds).filter((p) => p !== this.session.sub))];
    const users = await Promise.all(others.map((s) => this.people.byKeycloakId(s)));
    this.names.set(Object.fromEntries(others.map((s, i) => [s, users[i] ? fullName(users[i]!) : ''])));
  }
}
