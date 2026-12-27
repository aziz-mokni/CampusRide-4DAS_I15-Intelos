import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArmchair, lucideCalendar, lucideMapPin, lucideTicket } from '@ng-icons/lucide';
import { catchError, forkJoin, of, switchMap } from 'rxjs';

import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { ZardEmptyComponent } from '@/shared/components/empty';
import { ZardSkeletonComponent } from '@/shared/components/skeleton';
import { API, Booking, Payment, PaymentMethod, PaymentStatus, TripResponse, isId } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { place } from '../trips/trip-ui';
import { STATUS, dateTime, isActive, isPast, money } from './booking-ui';

interface Row {
  b: Booking;
  trip: TripResponse | null; // null if trip-service couldn't return it
  payment: Payment | null; // null = unpaid (GET .../payment → 404)
}

const PAY_STATUS: Record<PaymentStatus, string> = {
  PENDING: 'en attente',
  COMPLETED: 'payé',
  FAILED: 'échoué',
  REFUNDED: 'remboursé',
};
const METHOD: Record<PaymentMethod, string> = { CASH: 'espèces', CARD: 'carte' };

const time = (r: Row) => new Date(r.trip?.date ?? r.b.createdAt).getTime();

@Component({
  selector: 'app-my-bookings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgIcon,
    ReactiveFormsModule,
    RouterLink,
    ZardBadgeComponent,
    ZardButtonComponent,
    ZardEmptyComponent,
    ZardSkeletonComponent,
    FORM_HELPERS,
  ],
  viewProviders: [provideIcons({ lucideTicket, lucideArmchair, lucideCalendar, lucideMapPin })],
  styles: `
    dialog:modal { overscroll-behavior: contain; }
    dialog::backdrop { overflow: hidden; overscroll-behavior: contain; background: rgb(0 0 0 / 0.5); }
  `,
  template: `
    <h1 #heading tabindex="-1" class="mb-6 text-2xl font-semibold tracking-tight outline-none">Mes réservations</h1>

    @if (loadError()) {
      <div role="alert" class="border-destructive flex flex-col items-start gap-3 rounded-lg border p-4">
        <p>Impossible de charger vos réservations : {{ loadError() }}</p>
        <button z-button zType="outline" type="button" (click)="load()">Réessayer</button>
      </div>
    } @else if (rows() === null) {
      <div aria-busy="true" class="flex flex-col gap-3">
        <p role="status" class="sr-only">Chargement des réservations…</p>
        @for (i of [1, 2, 3]; track i) {
          <z-skeleton class="h-24 w-full rounded-lg" />
        }
      </div>
    } @else if (!rows()!.length) {
      <z-empty zIcon="lucideTicket" zTitle="Aucune réservation" zDescription="Vous n'avez encore réservé aucun trajet.">
        <a z-button routerLink="/trips">Trouver un trajet</a>
      </z-empty>
    } @else {
      @for (group of groups(); track group.title) {
        @if (group.rows.length) {
          <section [attr.aria-labelledby]="group.id" class="mb-8">
            <h2 [id]="group.id" class="mb-3 text-lg font-semibold">{{ group.title }} ({{ group.rows.length }})</h2>
            <ul class="flex flex-col gap-3">
              @for (r of group.rows; track r.b.id) {
                <li>
                  <article class="bg-card text-card-foreground flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center">
                    <div class="flex flex-1 flex-col gap-1">
                      <h3 [id]="'bk-' + r.b.id" tabindex="-1" class="font-medium outline-none">
                        <a [routerLink]="['/trips', r.b.tripId]" class="hover:underline">
                          @if (r.trip) {
                            <ng-icon name="lucideMapPin" aria-hidden="true" class="mr-1 align-[-2px]" />{{ place(r.trip.departure) }} → {{ place(r.trip.arrival) }}
                          } @else {
                            Trajet indisponible
                          }
                        </a>
                      </h3>
                      <p class="text-muted-foreground text-sm">
                        @if (r.trip) {
                          <ng-icon name="lucideCalendar" aria-hidden="true" class="mr-1 align-[-2px]" />{{ dateTime(r.trip.date) }} ·
                        }
                        <ng-icon name="lucideArmchair" aria-hidden="true" class="mr-1 align-[-2px]" />{{ r.b.seats }} place(s) · <strong class="text-teal-700">{{ money(r.b.totalPrice) }}</strong>
                      </p>
                      <p class="text-muted-foreground text-xs">Réservée le {{ dateTime(r.b.createdAt) }}</p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <z-badge [zType]="STATUS[r.b.status].badge">{{ STATUS[r.b.status].label }}</z-badge>
                      @if (r.payment) {
                        <z-badge zType="outline">
                          Paiement {{ PAY_STATUS[r.payment.status] }} ({{ METHOD[r.payment.method] }})
                        </z-badge>
                      } @else if (r.b.status === 'CONFIRMED') {
                        <z-badge zType="outline">Non payé</z-badge>
                        <button z-button zSize="sm" type="button" [attr.aria-describedby]="'bk-' + r.b.id" (click)="openPay(r)">
                          Payer {{ money(r.b.totalPrice) }}
                        </button>
                      }
                      @if (isActive(r.b.status)) {
                        <button z-button zType="outline" zSize="sm" type="button" [attr.aria-describedby]="'bk-' + r.b.id" (click)="openCancel(r)">
                          Annuler
                        </button>
                      }
                    </div>
                  </article>
                </li>
              }
            </ul>
          </section>
        }
      }
    }

    <dialog #cancelDlg aria-labelledby="cancel-title" closedby="any" (close)="onCancelClose()" class="bg-card text-card-foreground m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border p-6 shadow-lg">
      @if (cancelling(); as r) {
        <h1 id="cancel-title" class="mb-2 text-lg font-semibold">Annuler cette réservation ?</h1>
        <p class="text-muted-foreground mb-4 text-sm">
          {{ r.b.seats }} place(s) · {{ money(r.b.totalPrice) }}.
          @if (r.payment?.status === 'COMPLETED') {
            Votre paiement de {{ money(r.payment!.amount) }} sera remboursé.
          }
          Cette action est définitive.
        </p>
        <form method="dialog" class="flex justify-end gap-2">
          <button z-button zType="outline" value="" autofocus>Garder la réservation</button>
          <button z-button zType="destructive" value="confirm">Annuler la réservation</button>
        </form>
      }
    </dialog>

    <dialog #payDlg aria-labelledby="pay-title" class="bg-card text-card-foreground m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border p-6 shadow-lg">
      @if (paying(); as r) {
        <h1 id="pay-title" class="mb-4 text-lg font-semibold">Payer {{ money(r.b.totalPrice) }}</h1>
        <form [formGroup]="payForm" (ngSubmit)="pay()" aria-labelledby="pay-title" class="flex flex-col gap-4">
          <fieldset aria-describedby="method-err" class="flex flex-col gap-2">
            <legend class="mb-2 text-sm font-medium">Mode de paiement <span aria-hidden="true">*</span></legend>
            <div class="flex items-center gap-2">
              <input #firstMethod type="radio" id="pm-cash" value="CASH" formControlName="method" required class="accent-primary size-4" />
              <label for="pm-cash">Espèces (remises au conducteur)</label>
            </div>
            <div class="flex items-center gap-2">
              <input type="radio" id="pm-card" value="CARD" formControlName="method" class="accent-primary size-4" />
              <label for="pm-card">Carte bancaire (débitée en euros via Stripe)</label>
            </div>
            <app-field-error [control]="payForm.controls.method" id="method-err" />
          </fieldset>
          <div class="flex justify-end gap-2">
            <button z-button zType="outline" type="button" (click)="payDlg.close()">Fermer</button>
            <button z-button type="submit" [zLoading]="busy()" [zDisabled]="busy()">Confirmer le paiement</button>
          </div>
        </form>
      }
    </dialog>
  `,
})
export class MyBookings {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly cancelDlg = viewChild.required<ElementRef<HTMLDialogElement>>('cancelDlg');
  private readonly payDlg = viewChild.required<ElementRef<HTMLDialogElement>>('payDlg');
  private readonly firstMethod = viewChild<ElementRef<HTMLInputElement>>('firstMethod');

  protected readonly STATUS = STATUS;
  protected readonly PAY_STATUS = PAY_STATUS;
  protected readonly METHOD = METHOD;
  protected readonly money = money;
  protected readonly place = place;
  protected readonly dateTime = dateTime;
  protected readonly isActive = isActive;

  protected readonly rows = signal<Row[] | null>(null);
  protected readonly loadError = signal('');
  protected readonly cancelling = signal<Row | null>(null);
  protected readonly paying = signal<Row | null>(null);
  protected readonly busy = signal(false);

  protected readonly payForm = inject(NonNullableFormBuilder).group({
    method: ['' as PaymentMethod | '', Validators.required], // @NotNull
  });

  /** Upcoming = still holding seats on a trip that hasn't happened; everything else is past/closed. */
  protected readonly groups = computed(() => {
    const all = this.rows() ?? [];
    const upcoming = all.filter((r) => !isPast(r.b, r.trip));
    const past = all.filter((r) => isPast(r.b, r.trip));
    return [
      { id: 'upcoming', title: 'À venir', rows: upcoming.sort((a, b) => time(a) - time(b)) },
      { id: 'past', title: 'Passées et clôturées', rows: past.sort((a, b) => time(b) - time(a)) },
    ];
  });

  constructor() {
    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    const bookingId = query.get('paid');
    const sessionId = query.get('session_id');
    if (!bookingId || !sessionId || !isId(bookingId)) {
      this.load();
      return;
    }
    this.http.post<Payment>(`${API}/bookings/${bookingId}/payment/confirm`, null, { params: { sessionId } }).subscribe({
      next: () => {
        this.toaster.success('Paiement par carte confirm\u00e9.');
        this.load();
      },
      error: (e) => {
        this.toaster.error(applyProblem(e));
        this.load();
      },
    });
  }

  protected load(): void {
    this.rows.set(null);
    this.loadError.set('');
    this.http
      .get<Booking[]>(`${API}/bookings/me`, { params: { passengerId: this.session.userId } })
      .pipe(
        // ponytail: one GET per booking for trip + payment; a batch endpoint if lists get long.
        switchMap((list) =>
          list.length
            ? forkJoin(
                list.map((b) =>
                  forkJoin({
                    b: of(b),
                    trip: this.http.get<TripResponse>(`${API}/trips/${b.tripId}`).pipe(catchError(() => of(null))),
                    payment:
                      b.status === 'PENDING' || b.status === 'REJECTED'
                        ? of(null) // can't have been paid
                        : this.http.get<Payment>(`${API}/bookings/${b.id}/payment`).pipe(catchError(() => of(null))),
                  }),
                ),
              )
            : of([]),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (rows) => this.rows.set(rows),
        error: (e) => this.loadError.set(applyProblem(e)),
      });
  }

  protected openCancel(r: Row): void {
    this.cancelling.set(r);
    this.openAfterRender(this.cancelDlg());
  }

  protected onCancelClose(): void {
    const dlg = this.cancelDlg().nativeElement;
    const r = this.cancelling();
    const confirmed = dlg.returnValue === 'confirm';
    dlg.returnValue = '';
    if (!r || !confirmed) return;

    // Optimistic: show it cancelled (and refunded) now, roll back if the server refuses.
    const refund = r.payment?.status === 'COMPLETED';
    this.replace(r.b.id, {
      ...r,
      b: { ...r.b, status: 'CANCELLED' },
      payment: refund ? { ...r.payment!, status: 'REFUNDED' } : r.payment,
    });
    this.focusRow(r.b.id);
    this.http.delete<void>(`${API}/bookings/${r.b.id}`).subscribe({
      next: () =>
        this.toaster.success(refund ? `Réservation annulée. ${money(r.payment!.amount)} vous seront remboursés.` : 'Réservation annulée.'),
      error: (e) => {
        this.replace(r.b.id, r);
        this.toaster.error(`Annulation impossible : ${applyProblem(e)}`);
        if (e instanceof HttpErrorResponse && e.status === 409) this.load(); // state changed server-side
      },
    });
  }

  protected openPay(r: Row): void {
    this.payForm.reset();
    this.paying.set(r);
    this.openAfterRender(this.payDlg());
  }

  protected pay(): void {
    const r = this.paying();
    if (!r) return;
    if (!submittable(this.payForm)) {
      this.firstMethod()?.nativeElement.focus();
      return;
    }
    this.busy.set(true);
    if (this.payForm.getRawValue().method === 'CARD') {
      this.http.post<{ url: string }>(`${API}/bookings/${r.b.id}/payment/checkout`, null).subscribe({
        next: ({ url }) => window.location.assign(url),
        error: (e) => {
          this.busy.set(false);
          this.toaster.error(applyProblem(e));
        },
      });
      return;
    }
    this.http.post<Payment>(`${API}/bookings/${r.b.id}/payment`, clean(this.payForm.getRawValue())).subscribe({
      next: (p) => {
        this.busy.set(false);
        this.payDlg().nativeElement.close();
        this.replace(r.b.id, { ...r, payment: p });
        this.focusRow(r.b.id);
        if (p.status === 'FAILED') this.toaster.error('Le paiement a échoué.');
        else this.toaster.success(`Paiement de ${money(p.amount)} enregistré (${METHOD[p.method]}).`);
      },
      error: (e) => {
        this.busy.set(false);
        this.toaster.error(applyProblem(e, this.payForm));
        if (e instanceof HttpErrorResponse && e.status === 409) {
          this.payDlg().nativeElement.close();
          this.load(); // not CONFIRMED any more, or already paid
        }
      },
    });
  }

  /** Content is under @if: open once it's rendered so `autofocus` finds its button. */
  private openAfterRender(dlg: ElementRef<HTMLDialogElement>): void {
    afterNextRender(() => dlg.nativeElement.showModal(), { injector: this.injector });
  }

  private replace(id: string, row: Row): void {
    this.rows.update((l) => l?.map((x) => (x.b.id === id ? row : x)) ?? l);
  }

  /** The invoking button may vanish (row moved or paid): put focus on the row's heading instead. */
  private focusRow(id: string): void {
    afterNextRender(() => document.getElementById('bk-' + id)?.focus(), { injector: this.injector });
  }
}
