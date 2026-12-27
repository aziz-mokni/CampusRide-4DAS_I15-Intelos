import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ZardBadgeComponent, ZardBadgeTypeVariants } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { inputVariants } from '@/shared/components/input';
import { ZardTextareaComponent } from '@/shared/components/textarea';
import { API, DecisionRequest, Page, Report, ReportStatus, SanctionType } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, V, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { DIALOG_CLASS, People, REASONS, REPORT_STATUS, SANCTIONS, entries, fmtDate } from './reputation';

const BADGE: Record<ReportStatus, ZardBadgeTypeVariants> = {
  PENDING: 'secondary',
  UNDER_REVIEW: 'outline',
  ACCEPTED: 'destructive',
  REJECTED: 'ghost',
};

/** endDate is required and in the future only for a SUSPENSION (backend: Sanction.apply). */
const suspensionEnd = (c: AbstractControl) =>
  c.parent?.get('type')?.value === 'SUSPENSION' ? (Validators.required(c) ?? V.future(c)) : null;

/** datetime-local value for "now", used as the input's min. */
const localNow = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

@Component({
  selector: 'app-admin-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, FORM_HELPERS, ZardBadgeComponent, ZardButtonComponent, ZardTextareaComponent],
  template: `
    <h1 class="text-3xl font-medium tracking-tight">Signalements</h1>

    <search class="mt-4">
      <form (submit)="$event.preventDefault(); applyFilter()" class="flex flex-wrap items-end gap-2">
        <div class="w-56">
          <label for="status-filter" class="text-sm font-medium">Statut</label>
          <select id="status-filter" [formControl]="filter" [class]="selectClass">
            <option value="">Tous</option>
            @for (s of statuses; track s[0]) {
              <option [value]="s[0]">{{ s[1] }}</option>
            }
          </select>
        </div>
        <button z-button zType="outline" type="submit">Filtrer</button>
      </form>
    </search>

    <h2 #listTitle tabindex="-1" class="sr-only">Liste des signalements</h2>
    @if (list.error()) {
      <p class="text-destructive mt-4">
        Impossible de charger les signalements.
        <button z-button zType="link" type="button" (click)="list.reload()">Réessayer</button>
      </p>
    } @else if (list.hasValue()) {
      @let p = list.value();
      @if (!p.content.length) {
        <p class="text-muted-foreground mt-4">Aucun signalement.</p>
      } @else {
        <ul class="mt-4 space-y-3" [attr.aria-busy]="list.isLoading()">
          @for (r of p.content; track r.id) {
            <li class="bg-card rounded-xl border p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="font-medium">
                  {{ reasons[r.reason] }} —
                  <a [routerLink]="['/users', r.reportedUserId]" class="underline-offset-4 hover:underline">{{ people.name(r.reportedUserId) }}</a>
                </h3>
                <z-badge [zType]="badge[r.status]">{{ statusLabel[r.status] }}</z-badge>
              </div>
              <p class="text-muted-foreground mt-1 text-sm">
                Signalé par
                <a [routerLink]="['/users', r.reporterId]" class="underline-offset-4 hover:underline">{{ people.name(r.reporterId) }}</a>
                le {{ fmt(r.createdAt) }}
                @if (r.tripId) {
                  · <a [routerLink]="['/trips', r.tripId]" class="underline-offset-4 hover:underline">Voir le trajet</a>
                }
                @if (r.decidedAt) {
                  · décidé le {{ fmt(r.decidedAt) }}
                }
              </p>
              @if (r.description) {
                <p class="mt-2 text-sm whitespace-pre-line">{{ r.description }}</p>
              }
              <div class="mt-3 flex flex-wrap gap-2">
                @if (r.status === 'PENDING') {
                  <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="busy() === r.id" (click)="decide(r, 'UNDER_REVIEW')">
                    Prendre en charge
                  </button>
                }
                @if (r.status === 'PENDING' || r.status === 'UNDER_REVIEW') {
                  <button z-button zSize="sm" type="button" [zDisabled]="busy() === r.id" (click)="openAccept(r)">Accepter…</button>
                  <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="busy() === r.id" (click)="reject(r)">Rejeter</button>
                  <button z-button zType="destructive" zSize="sm" type="button" [zDisabled]="busy() === r.id" (click)="remove(r)">Supprimer</button>
                }
              </div>
            </li>
          }
        </ul>
        @if (p.page.totalPages > 1) {
          <nav aria-label="Pagination des signalements" class="mt-4 flex items-center gap-3">
            <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() === 0" (click)="go(-1)">Précédent</button>
            <span class="text-sm">Page {{ p.page.number + 1 }} sur {{ p.page.totalPages }}</span>
            <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() + 1 >= p.page.totalPages" (click)="go(1)">Suivant</button>
          </nav>
        }
      }
    } @else {
      <p class="text-muted-foreground mt-4">Chargement…</p>
    }

    <dialog #dlg [class]="dialogClass" aria-labelledby="accept-title" aria-describedby="accept-desc">
      <h1 id="accept-title" class="text-lg font-medium">Accepter le signalement</h1>
      <p id="accept-desc" class="text-muted-foreground mt-1 text-sm">
        Décision définitive : le signalement comptera dans le score de confiance de
        {{ accepting() ? people.name(accepting()!.reportedUserId) : '' }}.
      </p>
      <form [formGroup]="acceptForm" (ngSubmit)="accept()" class="mt-4 space-y-3">
        <div>
          <label for="sanction-type" class="text-sm font-medium">Sanction (facultative)</label>
          <select id="sanction-type" formControlName="type" autofocus [class]="selectClass">
            <option value="">Aucune sanction</option>
            @for (s of sanctionTypes; track s[0]) {
              <option [value]="s[0]">{{ s[1] }}</option>
            }
          </select>
        </div>
        @if (acceptForm.controls.type.value) {
          @if (acceptForm.controls.type.value === 'SUSPENSION') {
            <div>
              <label for="sanction-end" class="text-sm font-medium">Fin de la suspension</label>
              <input
                id="sanction-end"
                type="datetime-local"
                formControlName="endDate"
                required
                [min]="minDate()"
                aria-describedby="sanction-end-err"
                [class]="selectClass"
              />
              <app-field-error [control]="acceptForm.controls.endDate" id="sanction-end-err" />
            </div>
          }
          <div>
            <label for="sanction-reason" class="text-sm font-medium">Motif de la sanction (facultatif)</label>
            <textarea
              z-textarea
              id="sanction-reason"
              formControlName="reason"
              rows="3"
              maxlength="1000"
              aria-describedby="sanction-reason-count sanction-reason-err"
            ></textarea>
            <p id="sanction-reason-count" class="text-muted-foreground mt-1 text-xs">
              {{ acceptForm.controls.reason.value.length }}/1000 caractères
            </p>
            <app-field-error [control]="acceptForm.controls.reason" id="sanction-reason-err" />
          </div>
        }
        <div class="flex justify-end gap-2">
          <button z-button zType="outline" type="button" (click)="dlg.close()">Annuler</button>
          <button z-button type="submit" [zLoading]="!!busy()" [zDisabled]="!!busy()">Accepter</button>
        </div>
      </form>
    </dialog>
  `,
})
export class AdminReports {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly people = inject(People);
  protected readonly fmt = fmtDate;
  protected readonly reasons = REASONS;
  protected readonly statusLabel = REPORT_STATUS;
  protected readonly statuses = entries(REPORT_STATUS);
  protected readonly sanctionTypes = entries(SANCTIONS);
  protected readonly badge = BADGE;
  protected readonly dialogClass = DIALOG_CLASS;
  protected readonly selectClass = inputVariants();

  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly listTitle = viewChild.required<ElementRef<HTMLElement>>('listTitle');

  protected readonly filter = this.fb.control<ReportStatus | ''>('');
  protected readonly status = signal<ReportStatus | ''>('');
  protected readonly page = signal(0);
  protected readonly list = httpResource<Page<Report>>(() => ({
    url: `${API}/reports`,
    params: { page: this.page(), size: 20, ...(this.status() ? { status: this.status() } : {}) },
  }));

  /** id of the report with a request in flight. */
  protected readonly busy = signal<string | null>(null);
  protected readonly accepting = signal<Report | null>(null);
  protected readonly minDate = signal(localNow());
  protected readonly acceptForm = this.fb.group({
    type: ['' as SanctionType | ''],
    reason: ['', Validators.maxLength(1000)],
    endDate: ['', suspensionEnd],
  });

  protected applyFilter(): void {
    this.status.set(this.filter.value);
    this.page.set(0);
  }

  protected go(delta: number): void {
    this.page.update((p) => p + delta);
    this.listTitle().nativeElement.focus();
  }

  protected openAccept(r: Report): void {
    this.accepting.set(r);
    this.acceptForm.reset();
    this.minDate.set(localNow());
    this.dlg().nativeElement.showModal();
  }

  protected accept(): void {
    const r = this.accepting();
    this.acceptForm.controls.endDate.updateValueAndValidity(); // depends on type
    if (!r || !submittable(this.acceptForm)) return;
    const { type, reason, endDate } = this.acceptForm.getRawValue();
    const sanction = type
      ? clean({ type, reason, endDate: type === 'SUSPENSION' ? new Date(endDate).toISOString() : '' })
      : undefined;
    this.decide(r, 'ACCEPTED', sanction as DecisionRequest['sanction']);
  }

  protected reject(r: Report): void {
    if (confirm('Rejeter définitivement ce signalement ?')) this.decide(r, 'REJECTED');
  }

  protected decide(r: Report, status: ReportStatus, sanction?: DecisionRequest['sanction']): void {
    const body: DecisionRequest = { status, moderatorId: this.session.userId, ...(sanction ? { sanction } : {}) };
    this.busy.set(r.id);
    this.http.patch(`${API}/reports/${r.id}`, body).subscribe({
      next: () => {
        this.toaster.success(
          status === 'UNDER_REVIEW' ? 'Signalement pris en charge.' : status === 'ACCEPTED' ? 'Signalement accepté.' : 'Signalement rejeté.',
        );
        this.done();
      },
      error: (err) => {
        this.busy.set(null);
        if (err instanceof HttpErrorResponse && err.status === 409) {
          this.toaster.error('Ce signalement a déjà été traité.');
          this.done();
        } else {
          this.toaster.error(applyProblem(err, status === 'ACCEPTED' ? this.acceptForm : undefined));
        }
      },
    });
  }

  protected remove(r: Report): void {
    if (!confirm('Supprimer définitivement ce signalement ?')) return;
    this.busy.set(r.id);
    this.http.delete(`${API}/reports/${r.id}`).subscribe({
      next: () => {
        this.toaster.success('Signalement supprimé.');
        this.done();
      },
      error: (err) => {
        this.busy.set(null);
        this.toaster.error(
          err instanceof HttpErrorResponse && err.status === 409
            ? 'Un signalement accepté ne peut pas être supprimé.'
            : applyProblem(err),
        );
      },
    });
  }

  /** After a change: close the dialog, refresh the list and keep focus somewhere sensible. */
  private done(): void {
    this.busy.set(null);
    if (this.dlg().nativeElement.open) this.dlg().nativeElement.close();
    this.list.reload();
    this.listTitle().nativeElement.focus();
  }
}
