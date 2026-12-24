import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { ZardAlertComponent } from '@/shared/components/alert';
import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { API, val, TripResponse, UserResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { applyProblem } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { BookTrip } from '../bookings/book-trip';
import { ContactButton } from '../messages/contact-button';
import { TripFeedback } from '../reputation/trip-feedback';
import { LIVE_WINDOW_MS, STATUS, fmtDate, fmtPrice, linkBtn, place, spot } from './trip-ui';

type Closing = 'COMPLETED' | 'CANCELLED';

@Component({
  selector: 'app-trip-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ZardAlertComponent, ZardBadgeComponent, ZardButtonComponent, BookTrip, ContactButton, TripFeedback],
  styles: `
    dialog:modal { overscroll-behavior: contain; }
    dialog::backdrop { overflow: hidden; overscroll-behavior: contain; background: rgb(0 0 0 / 0.4); }
  `,
  template: `
    <p class="mb-2"><a routerLink="/trips" class="text-muted-foreground text-sm hover:underline">← Tous les trajets</a></p>

    @let trip = val(tripRes);
    <h1 #heading tabindex="-1" class="text-2xl font-semibold tracking-tight outline-none">
      @if (trip) { {{ spot(trip.departure) }} → {{ spot(trip.arrival) }} } @else { Trajet }
    </h1>

    @if (tripRes.isLoading() && !trip) {
      <p class="text-muted-foreground mt-4" role="status">Chargement du trajet…</p>
    } @else if (tripRes.error()) {
      <div z-alert zType="destructive" class="mt-4" [zTitle]="notFound() ? 'Ce trajet n’existe pas.' : 'Impossible de charger le trajet.'"></div>
    } @else if (trip) {
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <z-badge [zType]="status[trip.status].badge">{{ status[trip.status].label }}</z-badge>
        <span class="text-muted-foreground text-sm">{{ fmtDate(trip.date) }}</span>
      </div>

      <dl class="bg-card mt-6 grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
        <div>
          <dt class="text-muted-foreground text-sm">Départ</dt>
          <dd>{{ place(trip.departure) }}<br /><span class="text-muted-foreground text-sm">{{ trip.departure.adresse }}</span></dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">Arrivée</dt>
          <dd>{{ place(trip.arrival) }}<br /><span class="text-muted-foreground text-sm">{{ trip.arrival.adresse }}</span></dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">Prix par place</dt>
          <dd class="font-medium">{{ fmtPrice(trip.prix) }}</dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">Places restantes</dt>
          <dd>{{ trip.places }}</dd>
        </div>
        <div class="sm:col-span-2">
          <dt class="text-muted-foreground text-sm">Conducteur</dt>
          <dd>
            <a [routerLink]="['/users', trip.driverId]" class="font-medium underline-offset-4 hover:underline">
              {{ driverName() }}
            </a>
            @if (isDriver()) { <span class="text-muted-foreground text-sm"> (vous)</span> }
          </dd>
        </div>
      </dl>

      @if (open()) {
        @if (isDriver() || session.isAdmin()) {
          <section aria-labelledby="manage-title" class="mt-6">
            <h2 id="manage-title" class="mb-2 text-lg font-semibold">Gérer le trajet</h2>
            <div class="flex flex-wrap gap-2">
              @if (isDriver()) {
                @if (liveOpen()) {
                  <a [routerLink]="['/trips', trip.id, 'live']" [class]="linkBtn()">Démarrer le trajet</a>
                } @else {
                  <button z-button type="button" zDisabled aria-describedby="start-hint">Démarrer le trajet</button>
                }
              }
              <a [routerLink]="['/trips', trip.id, 'edit']" [class]="linkBtn('outline')">Modifier</a>
              <button z-button zType="secondary" type="button" (click)="ask('COMPLETED')">Terminer</button>
              <button z-button zType="destructive" type="button" (click)="ask('CANCELLED')">Annuler le trajet</button>
            </div>
            @if (isDriver() && !liveOpen()) {
              <p id="start-hint" class="text-muted-foreground mt-2 text-sm">
                Le suivi en direct s’ouvre 30 minutes avant le départ.
              </p>
            }
          </section>
        }
        @if (!isDriver() && liveOpen()) {
          <p class="mt-6"><a [routerLink]="['/trips', trip.id, 'live']" [class]="linkBtn()">Suivre le trajet</a></p>
        }
      }

      @if (!isDriver()) {
        <section aria-label="Réserver et contacter" class="mt-6 grid gap-4">
          @if (open()) { <app-book-trip [trip]="trip" /> }
          <app-contact-button [trip]="trip" />
        </section>
      }

      @if (trip.status === 'COMPLETED') {
        <section aria-label="Avis et signalements" class="mt-6">
          <app-trip-feedback [trip]="trip" />
        </section>
      }
    }

    <dialog #confirm aria-labelledby="confirm-title" aria-describedby="confirm-desc"
            class="bg-card text-card-foreground m-auto w-full max-w-md rounded-xl border p-6 shadow-lg">
      <h1 id="confirm-title" class="text-lg font-semibold">
        {{ closing() === 'CANCELLED' ? 'Annuler ce trajet ?' : 'Marquer ce trajet comme terminé ?' }}
      </h1>
      <p id="confirm-desc" class="text-muted-foreground mt-2 text-sm">
        {{ closing() === 'CANCELLED'
          ? 'Les passagers seront prévenus. Cette action est définitive.'
          : 'Le trajet sera clôturé. Cette action est définitive.' }}
      </p>
      <div class="mt-6 flex justify-end gap-2">
        <button z-button zType="ghost" type="button" autofocus (click)="confirm.close()">Retour</button>
        <button z-button [zType]="closing() === 'CANCELLED' ? 'destructive' : 'default'" type="button"
                [zLoading]="busy()" [zDisabled]="busy()" (click)="close()">
          {{ closing() === 'CANCELLED' ? 'Annuler le trajet' : 'Terminer le trajet' }}
        </button>
      </div>
    </dialog>
  `,
})
export class TripDetail {
  protected readonly val = val;
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly toaster = inject(Toaster);
  protected readonly session = inject(Session);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly confirm = viewChild.required<ElementRef<HTMLDialogElement>>('confirm');

  protected readonly status = STATUS;
  protected readonly fmtDate = fmtDate;
  protected readonly fmtPrice = fmtPrice;
  protected readonly linkBtn = linkBtn;
  protected readonly place = place;
  protected readonly spot = spot;

  protected readonly tripRes = httpResource<TripResponse>(() => `${API}/trips/${this.id()}`);
  private readonly driver = httpResource<UserResponse>(() => {
    const id = val(this.tripRes)?.driverId;
    return id ? `${API}/users/${id}` : undefined;
  });

  protected readonly driverName = computed(() => {
    const d = val(this.driver);
    return d ? `${d.firstName} ${d.lastName}` : 'Voir le profil';
  });
  protected readonly notFound = computed(() => (this.tripRes.error() as HttpErrorResponse | undefined)?.status === 404);
  protected readonly isDriver = computed(() => val(this.tripRes)?.driverId === this.session.userId);
  protected readonly open = computed(() => ['PUBLISHED', 'FULL'].includes(val(this.tripRes)?.status ?? ''));

  // Ticks so "Démarrer"/"Suivre" unlock without a reload.
  private readonly now = signal(Date.now());
  protected readonly liveOpen = computed(() => {
    const t = val(this.tripRes);
    return !!t && new Date(t.date).getTime() - this.now() <= LIVE_WINDOW_MS;
  });

  protected readonly closing = signal<Closing>('CANCELLED');
  protected readonly busy = signal(false);

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected ask(status: Closing): void {
    this.closing.set(status);
    this.confirm().nativeElement.showModal();
  }

  protected close(): void {
    const status = this.closing();
    this.busy.set(true);
    // ponytail: reputation needs POST /completed-trips {passengerIds} to unlock reviews, but no
    // "bookings by trip" endpoint exists, so the frontend can't build it. Backend should emit it on COMPLETED.
    this.http.patch<TripResponse>(`${API}/trips/${this.id()}`, { status }).subscribe({
      next: (t) => {
        this.busy.set(false);
        this.tripRes.set(t);
        this.confirm().nativeElement.close();
        this.toaster.success(status === 'CANCELLED' ? 'Trajet annulé.' : 'Trajet terminé.');
        this.heading().nativeElement.focus();
      },
      error: (e) => {
        this.busy.set(false);
        this.confirm().nativeElement.close();
        this.toaster.error(
          e instanceof HttpErrorResponse && e.status === 409
            ? 'Ce trajet est déjà clôturé ou a été modifié entre-temps.'
            : applyProblem(e),
        );
        if (e instanceof HttpErrorResponse && e.status === 409) this.tripRes.reload();
      },
    });
  }
}
