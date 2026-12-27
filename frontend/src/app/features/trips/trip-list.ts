import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ZardAlertComponent } from '@/shared/components/alert';
import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { API, val, TripResponse, TripStatus } from '../../core/api.models';
import { FORM_HELPERS, clean, submittable } from '../../core/forms';
import { FIELD, STATUS, fmtDate, fmtPrice, linkBtn, place } from './trip-ui';

const SIZE = 20;
const STATUS_FILTERS: { value: TripStatus | ''; label: string }[] = [
  { value: '', label: 'Tous' },
  { value: 'PUBLISHED', label: 'Publiés' },
  { value: 'FULL', label: 'Complets' },
  { value: 'COMPLETED', label: 'Terminés' },
  { value: 'CANCELLED', label: 'Annulés' },
];

import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendar, lucideMapPin, lucideUsers, lucideWallet } from '@ng-icons/lucide';

@Component({
  selector: 'app-trip-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  viewProviders: [provideIcons({ lucideMapPin, lucideCalendar, lucideWallet, lucideUsers })],
  imports: [NgIcon, ReactiveFormsModule, RouterLink, FORM_HELPERS, ZardButtonComponent, ZardBadgeComponent, ZardAlertComponent],
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 #heading tabindex="-1" class="text-2xl font-semibold tracking-tight outline-none">Trajets</h1>
      <a routerLink="/trips/new" [class]="linkBtn()">Proposer un trajet</a>
    </div>

    <nav aria-label="Vue" class="mb-4 flex gap-1 border-b">
      <a [routerLink]="[]" [queryParams]="{ mine: null, status: null, page: null }" queryParamsHandling="merge"
         [attr.aria-current]="mine() ? null : 'page'" [class]="tab(!mine())">Tous les trajets</a>
      <a [routerLink]="[]" [queryParams]="{ mine: 1, page: null }" queryParamsHandling="merge"
         [attr.aria-current]="mine() ? 'page' : null" [class]="tab(!!mine())">Mes trajets (conducteur)</a>
    </nav>

    <search class="mb-6 block">
      <form [formGroup]="form" (ngSubmit)="search()" aria-label="Rechercher un trajet" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-start">
        <div>
          <label for="from" class="text-sm font-medium">Départ</label>
          <input id="from" name="from" type="search" formControlName="from" [class]="field" placeholder="Campus, ville…"
                 autocomplete="off" autocorrect="off" spellcheck="false" />
        </div>
        <div>
          <label for="to" class="text-sm font-medium">Arrivée</label>
          <input id="to" name="to" type="search" formControlName="to" [class]="field" placeholder="Campus, ville…"
                 autocomplete="off" autocorrect="off" spellcheck="false" />
        </div>
        <div>
          <label for="date" class="text-sm font-medium">Date</label>
          <input id="date" name="date" type="date" formControlName="date" [class]="field" />
        </div>
        <div>
          <label for="maxPrice" class="text-sm font-medium">Prix max (TND)</label>
          <input id="maxPrice" name="maxPrice" type="number" inputmode="decimal" min="0" step="0.5" formControlName="maxPrice"
                 [class]="field" aria-describedby="maxPrice-err" />
          <app-field-error [control]="form.controls.maxPrice" id="maxPrice-err" />
        </div>
        <div class="flex gap-2 lg:pt-5">
          <button z-button type="submit">Rechercher</button>
          <button z-button zType="ghost" type="button" (click)="reset()">Effacer</button>
        </div>
      </form>
    </search>

    @if (mine()) {
      <nav aria-label="Filtrer par statut" class="mb-4 flex flex-wrap gap-1.5">
        @for (s of statusFilters; track s.label) {
          <a [routerLink]="[]" [queryParams]="{ status: s.value || null, page: null }" queryParamsHandling="merge"
             [attr.aria-current]="(statusParam() ?? '') === s.value ? 'true' : null"
             [class]="pill((statusParam() ?? '') === s.value)">{{ s.label }}</a>
        }
      </nav>
    }

    <section aria-labelledby="results-title" [attr.aria-busy]="trips.isLoading()">
      <h2 id="results-title" class="sr-only">Résultats</h2>
      @if (trips.error()) {
        <z-alert zType="destructive" zTitle="Impossible de charger les trajets." [zDescription]="errorText()" />
      } @else if (trips.isLoading() && !trips.hasValue()) {
        <p class="text-muted-foreground" role="status">Chargement des trajets…</p>
      } @else if (shown().length === 0) {
        <p class="text-muted-foreground rounded-lg border border-dashed p-8 text-center" role="status">
          {{ mine() ? "Aucun trajet publié à votre nom sur cette page." : 'Aucun trajet ne correspond à votre recherche.' }}
        </p>
      } @else {
        <p class="sr-only" role="status">{{ shown().length }} trajet(s) affiché(s).</p>
        <ul class="grid gap-3 md:grid-cols-2">
          @for (t of shown(); track t.id) {
            <li>
              <a [routerLink]="['/trips', t.id]"
                 class="bg-card focus-visible:ring-ring/50 block rounded-2xl border border-t-4 border-t-indigo-600 p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-xl outline-none focus-visible:ring-3 motion-reduce:transform-none">
                <div class="flex items-start justify-between gap-2">
                  <p class="text-base font-bold"><ng-icon name="lucideMapPin" aria-hidden="true" class="mr-1 align-[-2px]" />{{ place(t.departure) }} → {{ place(t.arrival) }}</p>
                  <z-badge [zType]="status[t.status].badge">{{ status[t.status].label }}</z-badge>
                </div>
                <p class="text-muted-foreground mt-1 text-sm"><ng-icon name="lucideCalendar" aria-hidden="true" class="mr-1 align-[-2px]" />{{ fmtDate(t.date) }}</p>
                <p class="mt-2 text-sm">
                  <strong class="mr-3 rounded-full bg-teal-100 px-3 py-1 text-teal-900"><ng-icon name="lucideWallet" aria-hidden="true" class="mr-1 align-[-2px]" />{{ fmtPrice(t.prix) }}</strong>
                  <ng-icon name="lucideUsers" aria-hidden="true" class="mr-1 align-[-2px]" />
                  {{ t.places }} place{{ t.places > 1 ? 's' : '' }} restante{{ t.places > 1 ? 's' : '' }}
                </p>
              </a>
            </li>
          }
        </ul>
      }
    </section>

    <nav aria-label="Pagination" class="mt-6 flex items-center justify-between">
      <button z-button zType="outline" type="button" [zDisabled]="pageNo() === 0" (click)="goPage(-1)">Précédent</button>
      <span class="text-muted-foreground text-sm">Page {{ pageNo() + 1 }}</span>
      <button z-button zType="outline" type="button" [zDisabled]="!hasNext()" (click)="goPage(1)">Suivant</button>
    </nav>
  `,
})
export class TripList {
  // Query params, bound by withComponentInputBinding.
  readonly from = input<string>();
  readonly to = input<string>();
  readonly date = input<string>();
  readonly maxPrice = input<string>();
  readonly page = input<string>();
  readonly mine = input<string>();
  readonly statusParam = input<string>(undefined, { alias: 'status' });

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly field = FIELD;
  protected readonly status = STATUS;
  protected readonly statusFilters = STATUS_FILTERS;
  protected readonly fmtDate = fmtDate;
  protected readonly fmtPrice = fmtPrice;
  protected readonly place = place;
  protected readonly linkBtn = linkBtn;

  protected readonly form = inject(NonNullableFormBuilder).group({
    from: '',
    to: '',
    date: '',
    maxPrice: [null as number | null, Validators.min(0)],
  });

  protected readonly pageNo = computed(() => Math.max(0, Number(this.page()) || 0));

  protected readonly trips = httpResource<TripResponse[]>(() => ({
    url: this.mine() ? `${API}/trips/mine` : `${API}/trips`,
    params: clean({
      from: this.from() ?? '',
      to: this.to() ?? '',
      date: this.date() ?? '',
      maxPrice: this.maxPrice() ?? '',
      status: this.mine() ? (this.statusParam() ?? '') : '',
      page: this.pageNo(),
      size: SIZE,
    }),
  }));

  protected readonly shown = computed(() => val(this.trips) ?? []);
  // The API returns a plain array with no total: a full page means there may be more.
  protected readonly hasNext = computed(() => (val(this.trips)?.length ?? 0) === SIZE);
  protected readonly errorText = computed(() => {
    const e = this.trips.error() as { status?: number } | undefined;
    return e?.status === 0 ? 'Serveur injoignable.' : 'Réessayez dans un instant.';
  });

  constructor() {
    // Keep the form in sync with the URL (back/forward, shared links).
    effect(() => {
      const mp = this.maxPrice();
      this.form.setValue({
        from: this.from() ?? '',
        to: this.to() ?? '',
        date: this.date() ?? '',
        maxPrice: mp != null && mp !== '' && !isNaN(+mp) ? +mp : null,
      });
    });
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected tab(active: boolean): string {
    return `-mb-px border-b-2 px-3 py-2 text-sm ${active ? 'border-primary font-medium' : 'text-muted-foreground border-transparent hover:text-foreground'}`;
  }

  protected pill(active: boolean): string {
    return `rounded-full border px-3 py-1 text-xs ${active ? 'bg-primary text-primary-foreground border-primary font-medium' : 'hover:bg-accent text-muted-foreground'}`;
  }

  protected search(): void {
    if (!submittable(this.form)) return;
    const v = clean(this.form.getRawValue());
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...v, mine: this.mine() || null, status: this.mine() ? this.statusParam() || null : null },
    });
  }

  protected goPage(delta: number): void {
    const page = this.pageNo() + delta;
    this.router.navigate([], { relativeTo: this.route, queryParams: { page: page || null }, queryParamsHandling: 'merge' });
  }

  protected reset(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { mine: this.mine() || null } });
  }
}
