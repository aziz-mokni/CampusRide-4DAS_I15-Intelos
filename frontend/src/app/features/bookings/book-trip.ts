import { HttpClient, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { switchMap, take, takeWhile, timer } from 'rxjs';

import { ZardButtonComponent } from '@/shared/components/button';
import { ZardInputComponent } from '@/shared/components/input';
import { ZardSkeletonComponent } from '@/shared/components/skeleton';
import { API, val, Booking, BookingRequest, TripResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { isActive, money } from './booking-ui';

const POLL_MS = 2000;
const POLL_MAX = 15; // ~30 s

@Component({
  selector: 'app-book-trip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ZardButtonComponent, ZardInputComponent, ZardSkeletonComponent, FORM_HELPERS],
  template: `
    <section aria-labelledby="book-title" class="bg-card text-card-foreground flex flex-col gap-3 rounded-lg border p-4">
      <h2 id="book-title" class="text-lg font-semibold">Réserver</h2>

      @let b = booking();
      <!-- Always present so status changes are announced. -->
      <div role="status" class="flex flex-col gap-1">
        @if (b) {
          @if (b.status === 'PENDING') {
            @if (phase() === 'timeout') {
              <p>
                La confirmation prend plus de temps que prévu. Elle continue en arrière-plan : suivez-la dans
                <a routerLink="/bookings" class="text-primary underline underline-offset-4">Mes réservations</a>.
              </p>
            } @else {
              <p class="flex items-center gap-2">
                <span class="border-primary size-4 animate-spin rounded-full border-2 border-t-transparent motion-reduce:animate-none" aria-hidden="true"></span>
                En attente de confirmation…
              </p>
            }
          } @else {
            <p>
              Réservation confirmée : {{ b.seats }} place(s), total <strong>{{ money(b.totalPrice) }}</strong>.
            </p>
            <a routerLink="/bookings" class="text-primary text-sm underline underline-offset-4">Gérer mes réservations</a>
          }
        }
      </div>

      @if (mine.isLoading()) {
        <z-skeleton class="h-24 w-full" />
      } @else if (!b) {
        @if (canBook()) {
          <form [formGroup]="form" (ngSubmit)="submit()" aria-labelledby="book-title" class="flex flex-col gap-2">
            <label for="seats" class="text-sm font-medium">Nombre de places <span aria-hidden="true">*</span></label>
            <input
              #seatsInput
              z-input
              id="seats"
              type="number"
              inputmode="numeric"
              min="1"
              [max]="trip().places"
              step="1"
              required
              formControlName="seats"
              aria-describedby="seats-hint seats-err"
              class="w-28"
            />
            <p id="seats-hint" class="text-muted-foreground text-sm">
              {{ trip().places }} place(s) disponible(s) · {{ money(trip().prix) }} par place
            </p>
            <app-field-error [control]="form.controls.seats" id="seats-err" />
            <p>Total : <strong>{{ money(total()) }}</strong></p>
            <button z-button type="submit" class="self-start" [zLoading]="sending()" [zDisabled]="sending()">
              Réserver
            </button>
          </form>
        } @else {
          <p class="text-muted-foreground text-sm">Ce trajet n'est pas ouvert à la réservation.</p>
        }
      }
    </section>
  `,
})
export class BookTrip {
  readonly trip = input.required<TripResponse>();

  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seatsInput = viewChild<ElementRef<HTMLInputElement>>('seatsInput');
  protected readonly money = money;

  protected readonly form = inject(NonNullableFormBuilder).group({
    // @Min(1) + integer. "≤ remaining places" comes from the template's [max] (Angular's MaxValidator follows the trip).
    seats: [1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
  });
  private readonly seats = toSignal(this.form.controls.seats.valueChanges, { initialValue: 1 });
  protected readonly total = computed(() => (Number(this.seats()) || 0) * this.trip().prix);
  protected readonly sending = signal(false);

  /** The user's bookings, to show an active one instead of the form. */
  protected readonly mine = httpResource<Booking[]>(() =>
    this.session.userId ? { url: `${API}/bookings/me`, params: { passengerId: this.session.userId } } : undefined,
  );
  protected readonly booking = linkedSignal<Booking | null>(
    () => val(this.mine)?.find((b) => b.tripId === this.trip().id && isActive(b.status)) ?? null,
  );
  protected readonly phase = linkedSignal<string, 'idle' | 'waiting' | 'timeout'>({
    source: () => this.trip().id,
    computation: () => 'idle',
  });

  protected readonly canBook = computed(() => {
    const t = this.trip();
    return t.status === 'PUBLISHED' && t.places > 0 && t.driverId !== this.session.userId;
  });

  constructor() {
    // Resume polling for a booking still PENDING (just created, or found on load).
    effect(() => {
      const b = this.booking();
      if (b?.status === 'PENDING' && this.phase() === 'idle') untracked(() => this.poll(b.id));
    });
  }

  protected submit(): void {
    if (!submittable(this.form)) {
      this.seatsInput()?.nativeElement.focus();
      return;
    }
    const body: BookingRequest = {
      tripId: this.trip().id,
      passengerId: this.session.userId,
      seats: Number(clean(this.form.getRawValue()).seats),
    };
    if (!body.passengerId) {
      this.toaster.error('Profil introuvable, rechargez la page.');
      return;
    }
    this.sending.set(true);
    this.http.post<Booking>(`${API}/bookings`, body).subscribe({
      next: (b) => {
        this.sending.set(false);
        this.phase.set('idle');
        this.booking.set(b); // 202 + PENDING: the effect starts polling
      },
      error: (e) => {
        this.sending.set(false);
        this.toaster.error(applyProblem(e, this.form));
      },
    });
  }

  private poll(id: string): void {
    this.phase.set('waiting');
    const tripId = this.trip().id;
    timer(POLL_MS, POLL_MS)
      .pipe(
        take(POLL_MAX),
        switchMap(() => this.http.get<Booking>(`${API}/bookings/${id}`)),
        takeWhile((b) => b.status === 'PENDING', true),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (b) => {
          if (this.trip().id !== tripId) return;
          if (b.status === 'CONFIRMED') {
            this.booking.set(b);
            this.phase.set('idle');
            this.toaster.success(`Réservation confirmée : ${b.seats} place(s), ${money(b.totalPrice)}.`);
          } else if (b.status !== 'PENDING') {
            this.booking.set(null); // form comes back so the user can retry
            this.phase.set('idle');
            this.toaster.error(
              b.status === 'REJECTED' ? 'Réservation refusée : plus assez de places disponibles.' : 'Cette réservation a été annulée.',
            );
          }
        },
        complete: () => {
          if (this.trip().id === tripId && this.booking()?.status === 'PENDING') this.phase.set('timeout');
        },
        error: () => {
          if (this.trip().id === tripId) this.phase.set('timeout');
        },
      });
  }
}
