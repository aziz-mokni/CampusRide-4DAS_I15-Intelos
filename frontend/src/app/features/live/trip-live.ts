import { HttpClient, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { latLngToCell } from 'h3-js';
import * as L from 'leaflet';

import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { ZardDialogService } from '@/shared/components/dialog';
import { API, val, TripResponse, UpdateTripRequest } from '../../core/api.models';
import { Session } from '../../core/auth';
import { applyProblem } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { confirmAction } from '../account/confirm';
import { place, spot } from '../trips/trip-ui';
import { TUNISIA_BOUNDS, inTunisia, placeCoords } from './tunisia';

/** OSRM /route answer, only the fields we read. */
interface OsrmRoute {
  routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
}
// Public OSRM demo server: fair use only, no key. Receives the two place coordinates, never the user's position.
// ponytail: demo server; point this at a self-hosted OSRM (same API) before real traffic.
const OSRM = 'https://router.project-osrm.org/route/v1/driving';

type GeoState = 'idle' | 'waiting' | 'tracking' | 'outside' | 'denied' | 'unavailable' | 'unsupported';
const GEO_MESSAGES: Record<GeoState, string> = {
  idle: '',
  waiting: 'Recherche de votre position…',
  tracking: 'Position partagée sur cette carte.',
  outside: 'Votre position est hors de Tunisie : elle est ignorée.',
  denied: "Accès à la position refusé. Autorisez-le dans les réglages du navigateur pour l'afficher.",
  unavailable: 'Position indisponible pour le moment. Nouvel essai en cours…',
  unsupported: "Votre navigateur ne permet pas la géolocalisation.",
};

/** Leaflet renders a string as HTML, and place names are typed by users: always give it an element. */
function textNode(text: string): HTMLElement {
  const el = document.createElement('span');
  el.textContent = text;
  return el;
}

@Component({
  selector: 'app-trip-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ZardBadgeComponent, ZardButtonComponent],
  template: `
    <section aria-labelledby="live-title" class="space-y-4">
      <a [routerLink]="['/trips', id()]" class="text-muted-foreground text-sm hover:underline">← Retour au trajet</a>
      <h1 id="live-title" class="text-3xl font-medium tracking-tight">Trajet en cours</h1>

      @if (trip.isLoading()) {
        <p class="text-muted-foreground" role="status">Chargement du trajet…</p>
      } @else if (trip.error()) {
        <p class="text-destructive" role="alert">{{ errorText() }}</p>
      } @else if (val(trip); as t) {
        <div class="flex flex-wrap items-center gap-3">
          <p class="text-lg">
            <span class="font-medium">{{ place(t.departure) }}</span>
            <span aria-hidden="true">&nbsp;→&ngsp;</span><span class="sr-only">vers</span>
            <span class="font-medium">{{ place(t.arrival) }}</span>
          </p>
          <z-badge [zType]="t.status === 'CANCELLED' ? 'destructive' : 'secondary'">{{ statusLabel[t.status] }}</z-badge>
        </div>
        <p class="text-muted-foreground text-sm">Départ le {{ when.format(date(t.date)) }}</p>
      }

      <div class="flex flex-wrap items-center gap-2">
        @if (geo() === 'idle' || geo() === 'denied' || geo() === 'unsupported') {
          <button z-button type="button" (click)="share()">Partager ma position</button>
        } @else {
          <button z-button zType="outline" type="button" (click)="stop()">Arrêter le partage</button>
        }
        @if (canFinish()) {
          <button z-button zType="destructive" type="button" [zLoading]="ending()" [zDisabled]="ending()" (click)="finish()">
            Terminer le trajet
          </button>
        }
      </div>

      <p role="status" class="min-h-5 text-sm" [class.text-destructive]="geo() === 'outside' || geo() === 'denied'">
        {{ geoMessages[geo()] }}
      </p>

      <div
        #map
        role="region"
        aria-label="Carte du trajet"
        aria-describedby="live-position"
        class="isolate h-[28rem] w-full rounded-lg border"
      ></div>

      <dl id="live-position" class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt class="text-muted-foreground">Itinéraire</dt>
        <dd>
          @if (road(); as r) {
            {{ km(r.distance) }} par la route, environ {{ duration(r.duration) }}
          } @else if (route() && roadRes.isLoading()) {
            Calcul de l'itinéraire…
          } @else if (route()) {
            À vol d'oiseau (itinéraire routier indisponible)
          } @else if (val(trip)) {
            Lieu de départ ou d'arrivée non localisé
          } @else {
            —
          }
        </dd>
        @if (route(); as r) {
          @if (!r.exact) {
            <dt class="text-muted-foreground">Précision</dt>
            <dd>Centre-ville : le lieu n'a pas encore de point sur la carte</dd>
          }
        }
        @if (fix(); as f) {
          <dt class="text-muted-foreground">Coordonnées</dt>
          <dd>{{ f.lat.toFixed(5) }}, {{ f.lng.toFixed(5) }} (± {{ f.accuracy.toFixed(0) }} m)</dd>
        }
      </dl>

      <p class="text-muted-foreground text-sm">
        Votre position reste sur cet appareil : elle n'est pas transmise aux autres participants du trajet.
      </p>
    </section>
  `,
})
export class TripLive {
  protected readonly val = val;
  protected readonly place = place;
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  private readonly dialog = inject(ZardDialogService);
  private readonly mapEl = viewChild.required<ElementRef<HTMLElement>>('map');

  protected readonly trip = httpResource<TripResponse>(() => `${API}/trips/${this.id()}`);
  protected readonly errorText = computed(() => applyProblem(this.trip.error()));
  protected readonly canFinish = computed(() => {
    const t = val(this.trip);
    return !!t && t.driverId === this.session.userId && (t.status === 'PUBLISHED' || t.status === 'FULL');
  });
  protected readonly statusLabel: Record<TripResponse['status'], string> = {
    PUBLISHED: 'Publié',
    FULL: 'Complet',
    CANCELLED: 'Annulé',
    COMPLETED: 'Terminé',
  };
  protected readonly when = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'full', timeStyle: 'short' });
  protected readonly date = (iso: string) => new Date(iso);
  protected readonly geoMessages = GEO_MESSAGES;
  protected readonly geo = signal<GeoState>('idle');
  protected readonly fix = signal<{ lat: number; lng: number; accuracy: number } | null>(null);
  protected readonly ending = signal(false);

  private map?: L.Map;
  private readonly mapReady = signal(false);
  /** Departure and arrival points: exact when the place has coordinates, else city centres. */
  protected readonly route = computed(() => {
    const t = val(this.trip);
    const a = t && placeCoords(t.departure);
    const b = t && placeCoords(t.arrival);
    return a && b ? { a: a.at, b: b.at, exact: a.exact && b.exact, from: spot(t.departure), to: spot(t.arrival) } : null;
  });
  /** Driving route between the two points (OSRM takes lng,lat). */
  protected readonly roadRes = httpResource<OsrmRoute>(() => {
    const r = this.route();
    return r ? `${OSRM}/${r.a[1]},${r.a[0]};${r.b[1]},${r.b[0]}?overview=full&geometries=geojson` : undefined;
  });
  protected readonly road = computed(() => val(this.roadRes)?.routes?.[0]);
  protected readonly km = (m: number) => `${Math.round(m / 1000)} km`;
  protected readonly duration = (s: number) => {
    const min = Math.round(s / 60);
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
  };
  private accuracyLayer?: L.Circle;
  private marker?: L.CircleMarker;
  private watchId?: number;

  constructor() {
    afterNextRender(() => {
      const map = L.map(this.mapEl().nativeElement, {
        maxBounds: TUNISIA_BOUNDS,
        maxBoundsViscosity: 1,
        minZoom: 6,
        maxZoom: 18,
        preferCanvas: true,
      }).fitBounds(TUNISIA_BOUNDS);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      this.map = map;
      this.mapReady.set(true);
    });
    effect((onCleanup) => {
      const r = this.route();
      const map = this.map;
      if (!this.mapReady() || !map || !r) return;
      const road = this.road();
      // Road geometry once OSRM answers; meanwhile (or if it fails) a dashed straight line.
      const line = road
        ? L.polyline(road.geometry.coordinates.map(([lng, lat]) => [lat, lng] as L.LatLngTuple), { color: '#005b9a', weight: 5, opacity: 0.85 })
        : L.polyline([r.a, r.b], { color: '#005b9a', weight: 3, opacity: 0.7, dashArray: '6 8' });
      const layer = L.featureGroup([
        line,
        L.circleMarker(r.a, { radius: 7, color: '#fff', weight: 2, fillColor: '#2b2e33', fillOpacity: 1 }).bindTooltip(textNode(`Départ : ${r.from}`)),
        L.circleMarker(r.b, { radius: 7, color: '#fff', weight: 2, fillColor: '#005b9a', fillOpacity: 1 }).bindTooltip(textNode(`Arrivée : ${r.to}`)),
      ]).addTo(map);
      // Frame the itinerary unless live tracking already owns the view.
      if (!this.marker) map.fitBounds(layer.getBounds(), { padding: [32, 32], maxZoom: 13, animate: false });
      onCleanup(() => layer.remove());
    });
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      this.map?.remove();
    });
  }

  /** Only on an explicit click: never ask for the position on page load. */
  protected share(): void {
    if (!('geolocation' in navigator)) return this.geo.set('unsupported');
    this.geo.set('waiting');
    this.watchId = navigator.geolocation.watchPosition(
      (p) => this.onPosition(p.coords),
      (e) => {
        if (e.code !== e.PERMISSION_DENIED) return this.geo.set('unavailable');
        this.stop();
        this.geo.set('denied');
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
  }

  protected stop(): void {
    if (this.watchId !== undefined) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = undefined;
    this.geo.set('idle');
  }

  private onPosition({ latitude: lat, longitude: lng, accuracy }: GeolocationCoordinates): void {
    // Outside Tunisia: keep the last good fix and leave the map where it is.
    if (!inTunisia(latLngToCell(lat, lng, 6))) return this.geo.set('outside');
    this.geo.set('tracking');
    this.fix.set({ lat, lng, accuracy });
    const map = this.map;
    if (!map) return;
    if (this.accuracyLayer && this.marker) {
      this.accuracyLayer.setLatLng([lat, lng]).setRadius(accuracy);
      this.marker.setLatLng([lat, lng]);
      map.panTo([lat, lng]);
    } else {
      this.accuracyLayer = L.circle([lat, lng], { radius: accuracy, color: '#ea580c', weight: 1, fillOpacity: 0.15 }).addTo(map);
      this.marker = L.circleMarker([lat, lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#ea580c', fillOpacity: 1 }).addTo(map);
      map.setView([lat, lng], 14);
    }
  }

  protected async finish(): Promise<void> {
    const ok = await confirmAction(
      this.dialog,
      'Terminer le trajet ?',
      'Le trajet passera au statut « Terminé ». Les participants pourront ensuite laisser un avis.',
      'Terminer',
    );
    if (!ok) return;
    this.ending.set(true);
    const body: UpdateTripRequest = { status: 'COMPLETED' };
    this.http.patch<TripResponse>(`${API}/trips/${this.id()}`, body).subscribe({
      next: () => {
        this.toaster.success('Trajet terminé.');
        this.router.navigate(['/trips', this.id()]);
      },
      error: (e) => {
        this.ending.set(false);
        this.toaster.error(applyProblem(e));
      },
    });
  }
}
