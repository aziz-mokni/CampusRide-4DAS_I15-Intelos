import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ZardButtonComponent } from '@/shared/components/button';
import { inputVariants } from '@/shared/components/input';
import { ZardTextareaComponent } from '@/shared/components/textarea';
import { API, CompletedTrip, Page, ReportReason, ReportRequest, Review, TripResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { DIALOG_CLASS, People, REASONS, entries, fmtDate } from './reputation';

const status = (e: unknown) => (e instanceof HttpErrorResponse ? e.status : 0);

/** The current user's review of one participant: publish, show, edit, delete. */
@Component({
  selector: 'app-review-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FORM_HELPERS, ZardButtonComponent, ZardTextareaComponent],
  template: `
    @if (received.isLoading()) {
      <p class="text-muted-foreground text-sm">Chargement de votre avis…</p>
    } @else if (received.error()) {
      <p class="text-destructive text-sm">
        Impossible de vérifier vos avis.
        <button z-button zType="link" zSize="sm" type="button" (click)="received.reload()">Réessayer</button>
      </p>
    } @else if (!editing() && mine(); as r) {
      <div data-focus tabindex="-1" class="space-y-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <p class="text-sm font-medium">Votre avis publié</p>
        <p>
          <span aria-hidden="true" class="text-amber-500">{{ '★'.repeat(r.rating) }}</span
          ><span aria-hidden="true" class="text-muted-foreground">{{ '★'.repeat(5 - r.rating) }}</span>
          <span class="sr-only">{{ r.rating }} sur 5</span>
        </p>
        @if (r.comment) {
          <p class="text-sm whitespace-pre-line">{{ r.comment }}</p>
        }
        @if (!closed()) {
          <div class="flex gap-2">
            <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="busy()" (click)="startEdit(r)">Modifier</button>
            <button z-button zType="destructive" zSize="sm" type="button" [zDisabled]="busy()" (click)="remove(r)">Supprimer</button>
          </div>
        }
      </div>
    } @else if (closed() && !editing()) {
      <p class="text-muted-foreground text-sm">La période d'avis est terminée.</p>
    } @else {
      <form [formGroup]="form" (ngSubmit)="submit()" [attr.aria-label]="'Avis sur ' + targetName()" class="space-y-3">
        <fieldset>
          <legend class="text-sm font-medium">Note (obligatoire)</legend>
          <div class="flex gap-1">
            @for (n of stars; track n) {
              <span>
                <input
                  type="radio"
                  class="peer sr-only"
                  formControlName="rating"
                  [attr.name]="id('rating')"
                  required
                  [value]="n"
                  [id]="id('star-' + n)"
                  [attr.aria-describedby]="id('rating-err')"
                />
                <label
                  [for]="id('star-' + n)"
                  class="peer-focus-visible:ring-ring cursor-pointer rounded px-0.5 text-2xl leading-none peer-focus-visible:ring-2"
                  [class.text-amber-500]="n <= (form.controls.rating.value ?? 0)"
                  [class.text-muted-foreground]="n > (form.controls.rating.value ?? 0)"
                  ><span aria-hidden="true">★</span><span class="sr-only">{{ n }} étoile{{ n > 1 ? 's' : '' }}</span></label
                >
              </span>
            }
          </div>
        </fieldset>
        <app-field-error [control]="form.controls.rating" [attr.id]="id('rating-err')" />

        <div>
          <label [for]="id('comment')" class="text-sm font-medium">Commentaire (facultatif)</label>
          <textarea
            z-textarea
            formControlName="comment"
            rows="3"
            maxlength="1000"
            [id]="id('comment')"
            [attr.aria-describedby]="id('comment-count') + ' ' + id('comment-err')"
          ></textarea>
          <p [id]="id('comment-count')" class="text-muted-foreground mt-1 text-xs">
            {{ form.controls.comment.value.length }}/1000 caractères
          </p>
          <app-field-error [control]="form.controls.comment" [attr.id]="id('comment-err')" />
        </div>

        <div class="flex gap-2">
          <button z-button type="submit" [zDisabled]="busy()">{{ editing() ? 'Enregistrer' : "Publier l'avis" }}</button>
          @if (editing()) {
            <button z-button zType="ghost" type="button" (click)="cancelEdit()">Annuler</button>
          }
        </div>
      </form>
    }
  `,
})
class ReviewCard {
  readonly ct = input.required<CompletedTrip>();
  readonly targetId = input.required<string>();
  readonly targetName = input.required<string>();
  readonly closed = input.required<boolean>();

  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly stars = [1, 2, 3, 4, 5];
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    rating: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    comment: ['', Validators.maxLength(1000)],
  });

  // The backend only lists reviews *received*: find mine among the target's.
  // ponytail: scans the target's 200 latest reviews; add GET /reviews?authorId=&tripId= if that gets short.
  protected readonly received = httpResource<Page<Review>>(() => ({
    url: `${API}/users/${this.targetId()}/reviews`,
    params: { size: 200, sort: 'createdAt,desc' },
  }));
  protected readonly mine = linkedSignal<Review | null>(() =>
    this.received.hasValue()
      ? (this.received.value().content.find((r) => r.authorId === this.session.userId && r.tripId === this.ct().tripId) ?? null)
      : null,
  );

  protected id = (s: string) => `${s}-${this.targetId()}`;

  protected submit(): void {
    if (!submittable(this.form)) return;
    const { rating, comment } = clean(this.form.getRawValue()) as { rating: number; comment?: string };
    const prev = this.mine();
    const ct = this.ct();
    const me = this.session.userId;
    // Optimistic: show it as published now, roll back on error.
    this.mine.set({
      id: prev?.id ?? '',
      tripId: ct.tripId,
      authorId: me,
      targetId: this.targetId(),
      type: me === ct.driverId ? 'DRIVER_TO_PASSENGER' : 'PASSENGER_TO_DRIVER',
      createdAt: prev?.createdAt ?? new Date().toISOString(),
      rating,
      comment: comment ?? null,
    });
    this.editing.set(false);
    this.busy.set(true);
    this.focus('[data-focus]');
    const req = prev
      ? this.http.put<Review>(`${API}/reviews/${prev.id}`, { rating, comment })
      : this.http.post<Review>(`${API}/reviews`, { tripId: ct.tripId, authorId: me, targetId: this.targetId(), rating, comment });
    req.subscribe({
      next: (r) => {
        this.mine.set(r);
        this.busy.set(false);
        this.toaster.success(prev ? 'Avis modifié.' : 'Avis publié.');
      },
      error: (err) => {
        this.busy.set(false);
        this.mine.set(prev);
        if (prev) this.editing.set(true);
        const s = status(err);
        if (s === 409) {
          this.toaster.error('Vous avez déjà donné un avis à ce participant pour ce trajet.');
          this.received.reload();
        } else if (s === 403) {
          this.toaster.error("La période d'avis est close ou vous n'avez pas participé à ce trajet.");
        } else {
          this.toaster.error(applyProblem(err, this.form));
        }
        this.focus('input[type=radio]:checked');
      },
    });
  }

  protected startEdit(r: Review): void {
    this.form.reset({ rating: r.rating, comment: r.comment ?? '' });
    this.editing.set(true);
    this.focus('input[type=radio]:checked');
  }

  protected cancelEdit(): void {
    this.editing.set(false);
    this.focus('[data-focus]');
  }

  protected remove(r: Review): void {
    if (!confirm('Supprimer définitivement votre avis ?')) return;
    this.busy.set(true);
    this.http.delete(`${API}/reviews/${r.id}`).subscribe({
      next: () => {
        this.busy.set(false);
        this.mine.set(null);
        this.form.reset();
        this.toaster.success('Avis supprimé.');
        this.focus('input[type=radio]');
      },
      error: (err) => {
        this.busy.set(false);
        this.toaster.error(applyProblem(err));
      },
    });
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}

/** Reviews and reports for a COMPLETED trip, shown on the trip detail page to its participants. */
@Component({
  selector: 'app-trip-feedback',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, FORM_HELPERS, ZardButtonComponent, ZardTextareaComponent, ReviewCard],
  template: `
    @if (ct.isLoading()) {
      <p class="text-muted-foreground text-sm">Chargement des avis…</p>
    } @else if (notRecorded()) {
      <p class="text-muted-foreground text-sm">Les avis s'ouvriront dès que ce trajet sera enregistré comme terminé.</p>
    } @else if (ct.error()) {
      <p class="text-destructive text-sm">
        Impossible de charger les avis.
        <button z-button zType="link" zSize="sm" type="button" (click)="ct.reload()">Réessayer</button>
      </p>
    } @else if (data(); as c) {
      <section aria-labelledby="feedback-title" class="space-y-4">
        <h2 id="feedback-title" class="text-lg font-medium">Avis et signalements</h2>
        <p class="text-muted-foreground text-sm">
          @if (closed()) {
            La période d'avis s'est terminée le {{ fmt(c.reviewDeadline) }}.
          } @else {
            Vous pouvez laisser un avis jusqu'au {{ fmt(c.reviewDeadline) }}.
          }
        </p>
        <ul class="space-y-4">
          @for (o of others(); track o.id) {
            <li class="bg-card space-y-3 rounded-xl border p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="font-medium">
                  <a [routerLink]="['/users', o.id]" class="hover:underline">{{ people.name(o.id) }}</a>
                  <span class="text-muted-foreground text-sm font-normal"> · {{ o.driver ? 'Conducteur' : 'Passager' }}</span>
                </h3>
                <button z-button zType="outline" zSize="sm" type="button" (click)="openReport(o.id)">
                  Signaler un problème<span class="sr-only"> concernant {{ people.name(o.id) }}</span>
                </button>
              </div>
              <app-review-card [ct]="c" [targetId]="o.id" [targetName]="people.name(o.id)" [closed]="closed()" />
            </li>
          }
        </ul>
      </section>

      <dialog #dlg [class]="dialogClass" aria-labelledby="report-title">
        <h1 id="report-title" class="text-lg font-medium">Signaler {{ reportTarget() ? people.name(reportTarget()!) : '' }}</h1>
        <form [formGroup]="reportForm" (ngSubmit)="sendReport()" class="mt-4 space-y-3">
          <div>
            <label for="report-reason" class="text-sm font-medium">Motif</label>
            <select
              id="report-reason"
              formControlName="reason"
              required
              autofocus
              aria-describedby="report-reason-err"
              [class]="selectClass"
            >
              <option value="" disabled>Choisir un motif</option>
              @for (r of reasons; track r[0]) {
                <option [value]="r[0]">{{ r[1] }}</option>
              }
            </select>
            <app-field-error [control]="reportForm.controls.reason" id="report-reason-err" />
          </div>
          <div>
            <label for="report-description" class="text-sm font-medium">Description (facultatif)</label>
            <textarea
              z-textarea
              id="report-description"
              formControlName="description"
              rows="4"
              maxlength="2000"
              aria-describedby="report-description-count report-description-err"
            ></textarea>
            <p id="report-description-count" class="text-muted-foreground mt-1 text-xs">
              {{ reportForm.controls.description.value.length }}/2000 caractères
            </p>
            <app-field-error [control]="reportForm.controls.description" id="report-description-err" />
          </div>
          <div class="flex justify-end gap-2">
            <button z-button zType="outline" type="button" (click)="dlg.close()">Annuler</button>
            <button z-button type="submit" [zLoading]="sending()" [zDisabled]="sending()">Envoyer le signalement</button>
          </div>
        </form>
      </dialog>
    }
  `,
})
export class TripFeedback {
  readonly trip = input.required<TripResponse>();

  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  protected readonly people = inject(People);
  protected readonly fmt = fmtDate;
  protected readonly reasons = entries(REASONS);
  protected readonly dialogClass = DIALOG_CLASS;
  protected readonly selectClass = inputVariants();

  protected readonly ct = httpResource<CompletedTrip>(() => `${API}/completed-trips/${this.trip().id}`);
  // Recorded from the trip.completed event: just after completion, or for a trip without passengers, there is none (404).
  protected readonly notRecorded = computed(() => status(this.ct.error()) === 404);
  private retries = 0;

  constructor() {
    // The event may land just after this page asks: look again a few times.
    effect((onCleanup) => {
      if (this.ct.isLoading() || !this.notRecorded() || this.retries >= 3) return;
      const timer = setTimeout(() => {
        this.retries++;
        this.ct.reload();
      }, 1000);
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** The completed trip, only when the current user took part in it. */
  protected readonly data = computed(() => {
    if (!this.ct.hasValue()) return null;
    const c = this.ct.value();
    const me = this.session.userId;
    return me === c.driverId || c.passengerIds.includes(me) ? c : null;
  });
  protected readonly closed = computed(() => !!this.data() && Date.now() >= Date.parse(this.data()!.reviewDeadline));
  /** Who I can review and report: the driver sees each passenger, a passenger only the driver. */
  protected readonly others = computed(() => {
    const c = this.data();
    if (!c) return [];
    const ids = this.session.userId === c.driverId ? c.passengerIds : [c.driverId];
    return ids.map((id) => ({ id, driver: id === c.driverId }));
  });

  private readonly dlg = viewChild<ElementRef<HTMLDialogElement>>('dlg');
  protected readonly reportTarget = signal<string | null>(null);
  protected readonly sending = signal(false);
  protected readonly reportForm = inject(NonNullableFormBuilder).group({
    reason: ['' as ReportReason | '', Validators.required],
    description: ['', Validators.maxLength(2000)],
  });

  protected openReport(userId: string): void {
    this.reportTarget.set(userId);
    this.reportForm.reset();
    this.dlg()?.nativeElement.showModal();
  }

  protected sendReport(): void {
    if (!submittable(this.reportForm)) return;
    const body = {
      reporterId: this.session.userId,
      reportedUserId: this.reportTarget()!,
      tripId: this.trip().id,
      ...clean(this.reportForm.getRawValue()),
    } as ReportRequest;
    this.sending.set(true);
    this.http.post(`${API}/reports`, body).subscribe({
      next: () => {
        this.sending.set(false);
        this.dlg()?.nativeElement.close();
        this.toaster.success('Signalement envoyé. Un modérateur va l’examiner.');
      },
      error: (err) => {
        this.sending.set(false);
        this.toaster.error(applyProblem(err, this.reportForm));
      },
    });
  }
}
