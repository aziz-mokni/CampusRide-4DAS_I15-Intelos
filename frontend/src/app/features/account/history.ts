import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { API, Booking, TripResponse, val } from '../../core/api.models';
import { Session } from '../../core/auth';
import { STATUS as BOOKING_STATUS, dateTime, isPast, money } from '../bookings/booking-ui';
import { STATUS as TRIP_STATUS, fmtDate, fmtPrice, place, tripOver } from '../trips/trip-ui';

const SHORT = 5;
const route = (t: TripResponse | null) => (t ? `${place(t.departure)} → ${place(t.arrival)}` : 'Trajet indisponible');

/** The signed-in user's own past trips and bookings. Private: never shown on the public profile. */
@Component({
  selector: 'app-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ZardBadgeComponent, ZardButtonComponent],
  template: `
    <section aria-labelledby="history-title" class="space-y-6">
      <div>
        <h2 id="history-title" class="text-lg font-medium">Historique</h2>
        <p class="text-muted-foreground text-sm">Trajets et réservations passés, terminés ou annulés. Visible par vous seul.</p>
      </div>
      @for (g of groups(); track g.id) {
        <div>
          <h3 [id]="g.id" class="mb-2 font-medium">{{ g.title }}@if (g.rows.length) { ({{ g.rows.length }})}</h3>
          @if (g.source.error()) {
            <p class="text-destructive text-sm" role="alert">
              Impossible de charger cet historique.
              <button type="button" class="underline" (click)="g.source.reload()">Réessayer</button>
            </p>
          } @else if (g.source.isLoading()) {
            <p class="text-muted-foreground text-sm" role="status">Chargement…</p>
          } @else {
            <ul [attr.aria-labelledby]="g.id" class="bg-card divide-y rounded-xl border overflow-hidden">
              @for (r of g.all() ? g.rows : g.rows.slice(0, short); track r.id) {
                <li class="flex flex-wrap items-center gap-3 p-3">
                  <div class="min-w-0 flex-1">
                    <a [routerLink]="['/trips', r.tripId]" class="font-medium hover:underline">{{ r.title }}</a>
                    <p class="text-muted-foreground text-sm">{{ r.detail }}</p>
                  </div>
                  <z-badge [zType]="r.status.badge">{{ r.status.label }}</z-badge>
                </li>
              } @empty {
                <li class="text-muted-foreground p-3 text-sm">{{ g.empty }}</li>
              }
            </ul>
            @if (g.rows.length > short) {
              <button z-button zType="link" zSize="sm" type="button" [attr.aria-expanded]="g.all()" (click)="g.all.set(!g.all())">
                {{ g.all() ? 'Réduire' : 'Tout afficher' }}<span class="sr-only"> : {{ g.title }}</span>
              </button>
            }
          }
        </div>
      }
    </section>
  `,
})
export class History {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  protected readonly short = SHORT;
  private readonly allTrips = signal(false);
  private readonly allBookings = signal(false);

  // ponytail: the 100 most recent trips (API page cap); add paging if a driver ever exceeds that.
  private readonly trips = httpResource<TripResponse[]>(() => ({ url: `${API}/trips/mine`, params: { size: 100 } }));

  // ponytail: one GET per booking for its trip, as in "Mes réservations"; a batch endpoint if lists get long.
  private readonly bookings = rxResource({
    stream: () =>
      this.http.get<Booking[]>(`${API}/bookings/me`, { params: { passengerId: this.session.userId } }).pipe(
        switchMap((list) =>
          list.length
            ? forkJoin(
                list.map((b) =>
                  this.http.get<TripResponse>(`${API}/trips/${b.tripId}`).pipe(
                    catchError(() => of(null)),
                    map((trip) => ({ b, trip })),
                  ),
                ),
              )
            : of([]),
        ),
      ),
  });

  protected readonly groups = computed(() => [
    {
      id: 'history-trips',
      title: 'Trajets proposés',
      empty: 'Aucun trajet passé.',
      source: this.trips,
      all: this.allTrips,
      rows: (val(this.trips) ?? []) // newest first, sorted by the API
        .filter(tripOver)
        .map((t) => ({
          id: t.id,
          tripId: t.id,
          title: route(t),
          detail: `${fmtDate(t.date)} · ${fmtPrice(t.prix)} par place`,
          // Date gone by but never closed by the driver: "Publié" would be misleading here.
          status: t.status === 'CANCELLED' || t.status === 'COMPLETED' ? TRIP_STATUS[t.status] : { label: 'Passé', badge: 'secondary' as const },
        })),
    },
    {
      id: 'history-bookings',
      title: 'Réservations',
      empty: 'Aucune réservation passée.',
      source: this.bookings,
      all: this.allBookings,
      rows: (val(this.bookings) ?? [])
        .filter(({ b, trip }) => isPast(b, trip))
        .map(({ b, trip }) => ({ b, trip, when: trip?.date ?? b.createdAt }))
        .sort((x, y) => Date.parse(y.when) - Date.parse(x.when))
        .map(({ b, trip, when }) => ({
          id: b.id,
          tripId: b.tripId,
          title: route(trip),
          detail: `${dateTime(when)} · ${b.seats} place${b.seats > 1 ? 's' : ''} · ${money(b.totalPrice)}`,
          status: BOOKING_STATUS[b.status],
        })),
    },
  ]);
}
