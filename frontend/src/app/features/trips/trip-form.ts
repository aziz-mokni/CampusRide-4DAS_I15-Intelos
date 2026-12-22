import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import * as L from 'leaflet';

import { ZardAlertComponent } from '@/shared/components/alert';
import { ZardButtonComponent } from '@/shared/components/button';
import { API, val, LocationResponse, TripResponse, UpdateTripRequest } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, V, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { TUNISIA_BOUNDS, cityCoords } from '../live/tunisia';
import { FIELD, linkBtn, toLocalInput } from './trip-ui';

type Target = 'departureId' | 'arrivalId';

@Component({
  selector: 'app-trip-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, FORM_HELPERS, ZardButtonComponent, ZardAlertComponent],
  styles: `
    dialog:modal { overscroll-behavior: contain; }
    dialog::backdrop { overflow: hidden; overscroll-behavior: contain; background: rgb(0 0 0 / 0.4); }
  `,
  template: `
    <div class="mx-auto max-w-xl">
      <p class="mb-2">
        <a [routerLink]="id() ? ['/trips', id()] : '/trips'" class="text-muted-foreground text-sm hover:underline">
          {{ id() ? '← Retour au trajet' : '← Tous les trajets' }}
        </a>
      </p>
      <h1 #heading tabindex="-1" class="mb-4 text-2xl font-semibold tracking-tight outline-none">
        {{ id() ? 'Modifier le trajet' : 'Proposer un trajet' }}
      </h1>

      @if (blocked()) {
        <div z-alert zType="destructive" zTitle="Votre compte est bloqué."
             zDescription="Vous ne pouvez pas proposer de trajet tant que votre compte est bloqué."></div>
        <div class="mt-4">
          <a routerLink="/trips" [class]="linkBtn('outline')">Retour aux trajets</a>
        </div>
      } @else if (needsVehicle()) {
        <div z-alert zType="destructive" zTitle="Vous ne pouvez pas encore proposer de trajet."
             [zDescription]="vehicleHelp"></div>
        <ng-template #vehicleHelp>
          Vous n'avez pas de véhicule enregistré.
          <a routerLink="/profile" class="text-foreground font-medium underline">Ajouter un véhicule dans mon profil</a>
        </ng-template>
        <div class="mt-4">
          <a routerLink="/trips" [class]="linkBtn('outline')">Retour aux trajets</a>
        </div>
      } @else if (id() && trip.isLoading()) {
        <p class="text-muted-foreground" role="status">Chargement du trajet…</p>
      } @else if (id() && trip.error()) {
        <div z-alert zType="destructive" zTitle="Trajet introuvable."></div>
        <div class="mt-4">
          <a routerLink="/trips" [class]="linkBtn('outline')">Retour aux trajets</a>
        </div>
      } @else if (id() && !canEdit()) {
        <div z-alert zType="destructive" zTitle="Modification impossible."
             [zDescription]="closed() ? 'Ce trajet est annulé ou terminé.' : 'Seul le conducteur ou un administrateur peut modifier ce trajet.'"></div>
        <div class="mt-4">
          <a [routerLink]="['/trips', id()]" [class]="linkBtn('outline')">Retour au trajet</a>
        </div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid gap-4">
          <div>
            <label for="departureId" class="text-sm font-medium">Départ <span aria-hidden="true">*</span></label>
            <div class="flex gap-2">
              <select id="departureId" name="departureId" formControlName="departureId" required [class]="field"
                      aria-describedby="departureId-err">
                <option value="">— Choisir un lieu —</option>
                @for (l of val(locations); track l.id) { <option [value]="l.id">{{ label(l) }}</option> }
              </select>
              <button z-button zType="outline" type="button" class="shrink-0" (click)="openLocation('departureId')">Nouveau lieu</button>
            </div>
            <app-field-error [control]="form.controls.departureId" id="departureId-err" />
          </div>

          <div>
            <label for="arrivalId" class="text-sm font-medium">Arrivée <span aria-hidden="true">*</span></label>
            <div class="flex gap-2">
              <select id="arrivalId" name="arrivalId" formControlName="arrivalId" required [class]="field"
                      aria-describedby="arrivalId-err">
                <option value="">— Choisir un lieu —</option>
                @for (l of val(locations); track l.id) { <option [value]="l.id">{{ label(l) }}</option> }
              </select>
              <button z-button zType="outline" type="button" class="shrink-0" (click)="openLocation('arrivalId')">Nouveau lieu</button>
            </div>
            <app-field-error [control]="form.controls.arrivalId" id="arrivalId-err" />
          </div>
          @if (locations.error()) {
            <p class="text-destructive text-sm" role="alert">Impossible de charger les lieux.</p>
          }

          <div>
            <label for="date" class="text-sm font-medium">Date et heure de départ <span aria-hidden="true">*</span></label>
            <input id="date" name="date" type="datetime-local" formControlName="date" required [min]="minDate"
                   [class]="field" aria-describedby="date-err" />
            <app-field-error [control]="form.controls.date" id="date-err" />
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label for="places" class="text-sm font-medium">
                {{ id() ? 'Places restantes' : 'Places proposées' }} <span aria-hidden="true">*</span>
              </label>
              <input id="places" name="places" type="number" inputmode="numeric" step="1" [min]="minPlaces()" required
                     formControlName="places" [class]="field" aria-describedby="places-err" />
              <app-field-error [control]="form.controls.places" id="places-err" />
            </div>
            <div>
              <label for="prix" class="text-sm font-medium">Prix par place (TND) <span aria-hidden="true">*</span></label>
              <input id="prix" name="prix" type="number" inputmode="decimal" step="0.5" min="0" required
                     formControlName="prix" [class]="field" aria-describedby="prix-err" />
              <app-field-error [control]="form.controls.prix" id="prix-err" />
            </div>
          </div>

          <div class="flex gap-2">
            <button z-button type="submit" [zLoading]="saving()" [zDisabled]="saving()">
              {{ id() ? 'Enregistrer les modifications' : 'Publier le trajet' }}
            </button>
            <a [routerLink]="id() ? ['/trips', id()] : '/trips'" [class]="linkBtn('ghost')">Annuler</a>
          </div>
        </form>
      }
    </div>

    <dialog #locDialog aria-labelledby="loc-title" class="bg-card text-card-foreground m-auto w-full max-w-lg rounded-xl border p-6 shadow-lg">
      <h1 id="loc-title" class="mb-4 text-lg font-semibold">Nouveau lieu</h1>
      <form [formGroup]="locForm" (ngSubmit)="addLocation()" novalidate class="grid gap-3">
        @for (f of locFields; track f.name) {
          <div>
            <label [for]="'loc-' + f.name" class="text-sm font-medium">{{ f.label }} <span aria-hidden="true">*</span></label>
            <input [id]="'loc-' + f.name" [name]="f.name" type="text" required [formControlName]="f.name" [class]="field"
                   [attr.autocomplete]="f.autocomplete" [attr.aria-describedby]="'loc-' + f.name + '-err'"
                   (blur)="f.name === 'ville' && centerOn($any($event.target).value)" />
            <app-field-error [control]="locForm.controls[f.name]" [id]="'loc-' + f.name + '-err'" />
          </div>
        }
        <div>
          <p id="loc-pin-label" class="text-sm font-medium">Point sur la carte</p>
          <div #pinMap role="region" aria-labelledby="loc-pin-label" aria-describedby="loc-pin-hint" class="isolate mt-1.5 h-56 rounded-md border"></div>
          <p id="loc-pin-hint" class="text-muted-foreground mt-1 text-xs" aria-live="polite">
            @if (pin(); as p) {
              Point placé : {{ p[0].toFixed(5) }}, {{ p[1].toFixed(5) }}. Cliquez ailleurs pour le déplacer.
            } @else {
              Cliquez sur l'entrée du campus. Facultatif : sans ce point, l'itinéraire part du centre-ville.
            }
          </p>
        </div>
        <div class="flex justify-end gap-2">
          <button z-button zType="ghost" type="button" (click)="locDialog.close()">Annuler</button>
          <button z-button type="submit" [zLoading]="savingLoc()" [zDisabled]="savingLoc()">Ajouter le lieu</button>
        </div>
      </form>
    </dialog>
  `,
})
export class TripForm implements OnInit {
  protected readonly val = val;
  /** Present on /trips/:id/edit. */
  readonly id = input<string>();

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  private readonly session = inject(Session);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly locDialog = viewChild.required<ElementRef<HTMLDialogElement>>('locDialog');
  private readonly pinMapEl = viewChild.required<ElementRef<HTMLElement>>('pinMap');
  /** Campus point picked on the dialog map, [lat, lng]. */
  protected readonly pin = signal<[number, number] | null>(null);
  private pinMap?: L.Map;
  private pinMarker?: L.CircleMarker;

  protected readonly field = FIELD;
  protected readonly linkBtn = linkBtn;
  protected readonly minDate = toLocalInput(new Date().toISOString());
  protected readonly saving = signal(false);
  protected readonly savingLoc = signal(false);
  /** Set when POST /trips answers 403 (blocked account or no vehicle). */
  private readonly forbidden = signal(false);
  private readonly blockedError = signal(false);
  private locTarget: Target = 'departureId';
  /** Form value as loaded, to PATCH only what changed. */
  private original: ReturnType<typeof this.form.getRawValue> | null = null;

  protected readonly form = this.fb.group(
    {
      departureId: ['', V.notBlank],
      arrivalId: ['', V.notBlank],
      date: ['', [V.notBlank, V.future]],
      places: [1 as number | null, [Validators.required, Validators.pattern(/^\d+$/)]],
      prix: [0 as number | null, [Validators.required, Validators.min(0)]],
    },
    { validators: V.differ('departureId', 'arrivalId') },
  );

  protected readonly locFields = [
    { name: 'campus', label: 'Campus', autocomplete: 'organization' },
    { name: 'ville', label: 'Ville', autocomplete: 'address-level2' },
    { name: 'adresse', label: 'Adresse', autocomplete: 'street-address' },
  ] as const;
  protected readonly locForm = this.fb.group({
    campus: ['', V.notBlank],
    ville: ['', V.notBlank],
    adresse: ['', V.notBlank],
  });

  protected readonly locations = httpResource<LocationResponse[]>(() => `${API}/trips/locations`, { defaultValue: [] });
  protected readonly trip = httpResource<TripResponse>(() => (this.id() ? `${API}/trips/${this.id()}` : undefined));

  protected readonly minPlaces = computed(() => (this.id() ? 0 : 1));
  protected readonly closed = computed(() => ['CANCELLED', 'COMPLETED'].includes(val(this.trip)?.status ?? ''));
  protected readonly canEdit = computed(() => {
    const t = val(this.trip);
    return !!t && !this.closed() && (t.driverId === this.session.userId || this.session.isAdmin());
  });
  protected readonly blocked = computed(() => !this.id() && this.blockedError());
  protected readonly needsVehicle = computed(() => !this.id() && !this.blocked() && this.forbidden());

  constructor() {
    effect(() => {
      const t = val(this.trip);
      if (!t) return;
      this.form.setValue({
        departureId: t.departure.id,
        arrivalId: t.arrival.id,
        date: toLocalInput(t.date),
        places: t.places,
        prix: t.prix,
      });
      this.original = this.form.getRawValue();
      // UpdateTripRequest.date has no @Future: only a *changed* date must be in the future.
      const unchanged = this.original.date;
      this.form.controls.date.setValidators([V.notBlank, (c) => (c.value === unchanged ? null : V.future(c))]);
      this.form.controls.date.updateValueAndValidity();
    });
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  ngOnInit(): void {
    // places: @Min(1) on create, @Min(0) on edit.
    this.form.controls.places.addValidators(Validators.min(this.minPlaces()));
  }

  protected label(l: LocationResponse): string {
    return `${l.campus} — ${l.ville} (${l.adresse})`;
  }

  protected submit(): void {
    if (!submittable(this.form)) return;
    const v = this.form.getRawValue();
    const date = new Date(v.date).toISOString();

    if (!this.id()) {
      const body = clean({ ...v, date });
      this.saving.set(true);
      this.http.post<TripResponse>(`${API}/trips`, body).subscribe({
        next: (t) => {
          this.toaster.success('Trajet publié.');
          this.router.navigate(['/trips', t.id]);
        },
        error: (e) => this.fail(e),
      });
      return;
    }

    const o = this.original!;
    const patch: UpdateTripRequest = {};
    if (v.departureId !== o.departureId) patch.departureId = v.departureId;
    if (v.arrivalId !== o.arrivalId) patch.arrivalId = v.arrivalId;
    if (v.date !== o.date) patch.date = date;
    if (v.places !== o.places) patch.places = v.places!;
    if (v.prix !== o.prix) patch.prix = v.prix!;
    if (!Object.keys(patch).length) {
      this.toaster.show('Aucune modification à enregistrer.');
      return;
    }
    this.saving.set(true);
    this.http.patch<TripResponse>(`${API}/trips/${this.id()}`, patch).subscribe({
      next: (t) => {
        this.toaster.success('Trajet modifié.');
        this.router.navigate(['/trips', t.id]);
      },
      error: (e) => this.fail(e),
    });
  }

  private fail(e: unknown): void {
    this.saving.set(false);
    if (e instanceof HttpErrorResponse && e.status === 403 && !this.id()) {
      const detail = typeof e.error?.detail === 'string' ? e.error.detail.toLowerCase() : '';
      if (detail.includes('blocked')) this.blockedError.set(true);
      else this.forbidden.set(true);
      return;
    }
    if (e instanceof HttpErrorResponse && e.status === 409) {
      this.toaster.error('Ce trajet est clôturé ou a été modifié entre-temps. Rechargez la page.');
      return;
    }
    this.toaster.error(applyProblem(e, this.form));
  }

  protected openLocation(target: Target): void {
    this.locTarget = target;
    this.locForm.reset();
    this.pin.set(null);
    this.pinMarker?.remove();
    this.pinMarker = undefined;
    this.locDialog().nativeElement.showModal();
    // Leaflet needs a laid-out container: build the map on first open, resize it on the next ones.
    if (!this.pinMap) {
      this.pinMap = L.map(this.pinMapEl().nativeElement, { maxBounds: TUNISIA_BOUNDS, minZoom: 6, maxZoom: 18 });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(this.pinMap);
      this.pinMap.on('click', (e: L.LeafletMouseEvent) => this.setPin([e.latlng.lat, e.latlng.lng]));
    }
    this.pinMap.invalidateSize();
    this.pinMap.fitBounds(TUNISIA_BOUNDS);
  }

  /** Zooms the picker to the typed city, until a point is placed. */
  protected centerOn(ville: string): void {
    const c = cityCoords(ville);
    if (c && !this.pin()) this.pinMap?.setView(c, 13);
  }

  private setPin(at: [number, number]): void {
    this.pin.set(at);
    if (this.pinMarker) this.pinMarker.setLatLng(at);
    else this.pinMarker = L.circleMarker(at, { radius: 8, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }).addTo(this.pinMap!);
  }

  protected addLocation(): void {
    if (!submittable(this.locForm)) return;
    this.savingLoc.set(true);
    // Idempotent: an existing (campus, ville, adresse) comes back as is.
    const [latitude, longitude] = this.pin() ?? [];
    this.http.post<LocationResponse>(`${API}/trips/locations`, clean({ ...this.locForm.getRawValue(), latitude, longitude })).subscribe({
      next: (l) => {
        this.savingLoc.set(false);
        this.locations.update((all) => (all.some((x) => x.id === l.id) ? all : [...all, l]));
        this.form.controls[this.locTarget].setValue(l.id);
        this.form.controls[this.locTarget].markAsTouched();
        this.locDialog().nativeElement.close();
        this.toaster.success('Lieu ajouté.');
      },
      error: (e) => {
        this.savingLoc.set(false);
        this.toaster.error(applyProblem(e, this.locForm));
      },
    });
  }
}
