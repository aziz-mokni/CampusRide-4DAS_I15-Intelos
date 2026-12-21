import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMessagesSquare } from '@ng-icons/lucide';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';

import { ZardEmptyComponent } from '@/shared/components/empty';
import { API, ConversationResponse, TripResponse } from '../../core/api.models';
import { applyProblem } from '../../core/forms';

const dateFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'medium', timeStyle: 'short' });

@Component({
  selector: 'app-conversations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgIcon, ZardEmptyComponent],
  viewProviders: [provideIcons({ lucideMessagesSquare })],
  template: `
    <section aria-labelledby="conv-h" class="mx-auto max-w-3xl">
      <h1 id="conv-h" class="mb-4 text-2xl font-semibold tracking-tight">Messages</h1>
      @if (error()) {
        <p role="alert" class="text-destructive">{{ error() }}</p>
      } @else if (!convs()) {
        <p role="status" class="text-muted-foreground">Chargement…</p>
      } @else if (convs()!.length) {
        <ul class="divide-y rounded-lg border">
          @for (c of convs(); track c.id) {
            @let t = trips()[c.tripId];
            <li>
              <a [routerLink]="['/messages', c.id]" class="hover:bg-muted flex items-center gap-3 p-3">
                <ng-icon name="lucideMessagesSquare" aria-hidden="true" class="text-muted-foreground shrink-0" />
                <span class="min-w-0 flex-1">
                  <span class="block font-medium">
                    @if (t) { {{ t.departure.campus }} → {{ t.arrival.campus }} } @else { Trajet }
                  </span>
                  <span class="text-muted-foreground block text-sm">
                    @if (t) { {{ fmt(t.date) }} · }
                    {{ c.messageCount }} message{{ c.messageCount > 1 ? 's' : '' }} · {{ c.participantIds.length }} participants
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
          zDescription="Contactez un conducteur depuis la page d’un trajet pour démarrer une conversation."
        />
      }
    </section>
  `,
})
export class Conversations {
  private readonly http = inject(HttpClient);
  protected readonly convs = signal<ConversationResponse[] | null>(null);
  protected readonly trips = signal<Record<string, TripResponse | null>>({});
  protected readonly error = signal('');
  protected readonly fmt = (iso: string) => dateFmt.format(new Date(iso));

  constructor() {
    this.load();
  }

  private async load(): Promise<void> {
    try {
      const convs = await firstValueFrom(this.http.get<ConversationResponse[]>(`${API}/conversations`));
      this.convs.set(convs);
      const ids = [...new Set(convs.map((c) => c.tripId))];
      if (!ids.length) return;
      // A deleted/unreachable trip just falls back to a generic label.
      const trips = await firstValueFrom(
        forkJoin(ids.map((id) => this.http.get<TripResponse>(`${API}/trips/${id}`).pipe(catchError(() => of(null))))),
      );
      this.trips.set(Object.fromEntries(ids.map((id, i) => [id, trips[i]])));
    } catch (e) {
      this.error.set(applyProblem(e));
    }
  }
}
