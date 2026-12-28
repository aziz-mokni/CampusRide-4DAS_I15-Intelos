import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { ZardTableImports } from '@/shared/components/table';
import { API, Booking, BookingStatus, TripResponse, UserResponse } from '../../core/api.models';
import { applyProblem } from '../../core/forms';
import { FIELD, place } from '../trips/trip-ui';
import { STATUS, dateTime, money } from './booking-ui';

interface BookingPage {
  items: Booking[];
  total: number;
  totalPages: number;
}

interface Row {
  b: Booking;
  user: UserResponse | null;
  trip: TripResponse | null;
}

interface View {
  rows: Row[];
  total: number;
  totalPages: number;
  error: string;
}

@Component({
  selector: 'app-admin-bookings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ZardBadgeComponent, ZardButtonComponent, ZardTableImports],
  template: `
    <div class="space-y-6">
      <h1 class="text-3xl font-medium tracking-tight">Toutes les réservations</h1>

      @if (view(); as s) {
        <div class="grid gap-4 sm:grid-cols-3">
          <div class="bg-card rounded-xl border p-5"><p class="text-muted-foreground text-sm">Réservations (filtre actuel)</p><p class="mt-1 text-3xl font-medium tabular-nums">{{ s.total }}</p></div>
          <div class="bg-card rounded-xl border p-5"><p class="text-muted-foreground text-sm">Places réservées sur cette page</p><p class="mt-1 text-3xl font-medium tabular-nums">{{ seats(s.rows) }}</p></div>
          <div class="bg-card rounded-xl border p-5"><p class="text-muted-foreground text-sm">Montant sur cette page, hors annulations</p><p class="mt-1 text-3xl font-medium tabular-nums">{{ money(amount(s.rows)) }}</p></div>
        </div>
      }

      <div class="grid max-w-xs gap-1.5">
        <label for="status" class="text-sm font-medium">Statut</label>
        <select #s id="status" [class]="field" (change)="filter(s.value)">
          <option value="">Tous les statuts</option>
          @for (st of statuses; track st) {
            <option [value]="st">{{ STATUS[st].label }}</option>
          }
        </select>
      </div>

      @if (view(); as v) {
        @if (v.error) {
          <p class="text-destructive" role="alert">
            {{ v.error }} <button type="button" class="underline" (click)="reload()">Réessayer</button>
          </p>
        } @else {
          <div class="bg-card overflow-x-auto rounded-xl border">
            <table z-table>
              <thead z-table-header>
                <tr z-table-row>
                  <th z-table-head scope="col">Passager</th>
                  <th z-table-head scope="col">Trajet</th>
                  <th z-table-head scope="col" class="text-right">Places</th>
                  <th z-table-head scope="col" class="pe-8! text-right">Prix</th>
                  <th z-table-head scope="col">Statut</th>
                  <th z-table-head scope="col">Réservée le</th>
                </tr>
              </thead>
              <tbody z-table-body>
                @for (r of v.rows; track r.b.id) {
                  <tr z-table-row>
                    <td z-table-cell>
                      <a [routerLink]="['/users', r.b.passengerId]" class="font-medium hover:underline">
                        <span aria-hidden="true" class="bg-muted text-muted-foreground mr-2 inline-grid size-8 place-items-center rounded-full text-xs font-medium">{{ r.user ? r.user.firstName.charAt(0) + r.user.lastName.charAt(0) : '?' }}</span>
                        {{ r.user ? r.user.firstName + ' ' + r.user.lastName : 'Utilisateur inconnu' }}
                      </a>
                    </td>
                    <td z-table-cell>
                      <a [routerLink]="['/trips', r.b.tripId]" class="hover:underline">
                        {{ r.trip ? place(r.trip.departure) + ' → ' + place(r.trip.arrival) : 'Trajet indisponible' }}
                      </a>
                    </td>
                    <td z-table-cell class="text-right">{{ r.b.seats }}</td>
                    <td z-table-cell class="pe-8! text-right">{{ money(r.b.totalPrice) }}</td>
                    <td z-table-cell><z-badge [zType]="STATUS[r.b.status].badge">{{ STATUS[r.b.status].label }}</z-badge></td>
                    <td z-table-cell>{{ dateTime(r.b.createdAt) }}</td>
                  </tr>
                } @empty {
                  <tr z-table-row>
                    <td z-table-cell colspan="6" class="text-muted-foreground py-6 text-center">Aucune réservation.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <nav aria-label="Pagination" class="flex items-center justify-between gap-2">
            <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() === 0" (click)="go(-1)">Précédent</button>
            <p class="text-muted-foreground text-sm">Page {{ page() + 1 }} sur {{ v.totalPages || 1 }} · {{ v.total }} réservation(s)</p>
            <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() + 1 >= v.totalPages" (click)="go(1)">Suivant</button>
          </nav>
        }
      } @else {
        <p role="status" class="text-muted-foreground">Chargement…</p>
      }
    </div>
  `,
})
export class AdminBookings {
  private readonly http = inject(HttpClient);

  protected readonly field = FIELD;
  protected readonly STATUS = STATUS;
  protected readonly statuses = Object.keys(STATUS) as BookingStatus[];
  protected readonly money = money;
  protected readonly place = place;
  protected readonly dateTime = dateTime;

  private readonly query = signal({ page: 0, status: '' });
  protected readonly page = computed(() => this.query().page);
  protected readonly view = signal<View | null>(null);

  constructor() {
    toObservable(this.query)
      .pipe(
        switchMap((q) => this.load(q.page, q.status)),
        takeUntilDestroyed(),
      )
      .subscribe((v) => this.view.set(v));
  }

  /** Une réservation annulée ou refusée n'occupe pas de place et ne rapporte rien. */
  private counted(rows: Row[]): Row[] {
    return rows.filter((r) => r.b.status !== 'CANCELLED' && r.b.status !== 'REJECTED');
  }

  protected seats(rows: Row[]): number {
    return this.counted(rows).reduce((n, r) => n + r.b.seats, 0);
  }

  protected amount(rows: Row[]): number {
    return this.counted(rows).reduce((n, r) => n + r.b.totalPrice, 0);
  }

  protected filter(status: string): void {
    this.view.set(null);
    this.query.set({ page: 0, status });
  }

  protected go(step: number): void {
    this.view.set(null);
    this.query.update((q) => ({ ...q, page: q.page + step }));
  }

  protected reload(): void {
    this.go(0);
  }

  private load(page: number, status: string): Observable<View> {
    let params = new HttpParams().set('page', page).set('size', 20);
    if (status) params = params.set('status', status);
    return this.http.get<BookingPage>(`${API}/bookings`, { params }).pipe(
      switchMap((p) => {
        const users = this.byId<UserResponse>('users', p.items.map((b) => b.passengerId));
        const trips = this.byId<TripResponse>('trips', p.items.map((b) => b.tripId));
        return forkJoin({ users, trips }).pipe(
          map(({ users, trips }) => ({
            rows: p.items.map((b) => ({ b, user: users.get(b.passengerId) ?? null, trip: trips.get(b.tripId) ?? null })),
            total: p.total,
            totalPages: p.totalPages,
            error: '',
          })),
        );
      }),
      catchError((e) => of({ rows: [], total: 0, totalPages: 0, error: applyProblem(e) })),
    );
  }

  /** Un seul appel par identifiant distinct ; null si l'élément est introuvable. */
  private byId<T>(resource: string, ids: string[]): Observable<Map<string, T | null>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return of(new Map<string, T | null>());
    return forkJoin(
      unique.map((id) =>
        this.http.get<T>(`${API}/${resource}/${id}`).pipe(
          catchError(() => of(null)),
          map((value) => [id, value] as const),
        ),
      ),
    ).pipe(map((entries) => new Map<string, T | null>(entries)));
  }
}