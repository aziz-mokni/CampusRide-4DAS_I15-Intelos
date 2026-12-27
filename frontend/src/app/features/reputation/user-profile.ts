import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, linkedSignal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ZardAvatarComponent } from '@/shared/components/avatar';
import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { API, Page, Review, Sanction, Score, UserResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { People, SANCTIONS, fmtDate } from './reputation';

@Component({
  selector: 'app-user-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ZardAvatarComponent, ZardBadgeComponent, ZardButtonComponent],
  template: `
    @if (user.isLoading()) {
      <p class="text-muted-foreground">Chargement du profil…</p>
    } @else if (user.error()) {
      <h1 class="text-3xl font-medium tracking-tight">Profil</h1>
      <p class="text-destructive mt-2">
        {{ notFound() ? 'Utilisateur introuvable.' : 'Impossible de charger ce profil.' }}
        @if (!notFound()) {
          <button z-button zType="link" type="button" (click)="user.reload()">Réessayer</button>
        }
      </p>
    } @else if (user.hasValue()) {
      @let u = user.value();
      <header class="flex items-center gap-4">
        <z-avatar zSize="lg" [zSrc]="u.profile.photoUrl ?? ''" [zFallback]="(u.firstName[0] ?? '') + (u.lastName[0] ?? '')" zAlt="" />
        <div>
          <h1 class="text-3xl font-medium tracking-tight">{{ u.firstName }} {{ u.lastName }}</h1>
          @if (u.profile.university) {
            <p class="text-muted-foreground">{{ u.profile.university }}</p>
          }
        </div>
      </header>
      @if (u.profile.bio) {
        <p class="mt-4 max-w-prose whitespace-pre-line">{{ u.profile.bio }}</p>
      }
    }

    @if (!user.error()) {
      <section aria-labelledby="score-title" class="mt-8">
        <h2 id="score-title" class="text-lg font-medium">Réputation</h2>
        @if (score.isLoading()) {
          <p class="text-muted-foreground mt-2 text-sm">Chargement…</p>
        } @else if (score.hasValue()) {
          @let s = score.value();
          <dl class="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div class="bg-card rounded-xl border p-3">
              <dt class="text-muted-foreground text-sm">Note moyenne</dt>
              <dd class="text-2xl font-medium tabular-nums">{{ s.reviewCount ? s.averageRating.toFixed(1) + ' / 5' : '—' }}</dd>
            </div>
            <div class="bg-card rounded-xl border p-3">
              <dt class="text-muted-foreground text-sm">Avis reçus</dt>
              <dd class="text-2xl font-medium tabular-nums">{{ s.reviewCount }}</dd>
            </div>
            <div class="bg-card rounded-xl border p-3">
              <dt class="text-muted-foreground text-sm">Score de confiance</dt>
              <dd class="text-2xl font-medium tabular-nums">{{ s.reviewCount ? s.trustScore.toFixed(1) + ' / 5' : '—' }}</dd>
            </div>
            <div class="bg-card rounded-xl border p-3">
              <dt class="text-muted-foreground text-sm">Signalements validés</dt>
              <dd class="text-2xl font-medium tabular-nums">{{ s.validatedReports }}</dd>
            </div>
          </dl>
        } @else if (scoreMissing()) {
          <p class="text-muted-foreground mt-2 text-sm">Pas encore d'avis.</p>
        } @else {
          <p class="text-destructive mt-2 text-sm">Impossible de charger la réputation.</p>
        }
      </section>

      <section aria-labelledby="reviews-title" class="mt-8">
        <h2 id="reviews-title" #reviewsTitle tabindex="-1" class="text-lg font-medium outline-none">Avis reçus</h2>
        @if (reviews.error()) {
          <p class="text-destructive mt-2 text-sm">
            Impossible de charger les avis.
            <button z-button zType="link" type="button" (click)="reviews.reload()">Réessayer</button>
          </p>
        } @else if (reviews.hasValue()) {
          @let p = reviews.value();
          @if (!p.content.length) {
            <p class="text-muted-foreground mt-2 text-sm">Aucun avis pour le moment.</p>
          } @else {
            <ul class="mt-3 space-y-3" [attr.aria-busy]="reviews.isLoading()">
              @for (r of p.content; track r.id) {
                <li class="bg-card rounded-xl border p-4">
                  <div class="flex flex-wrap items-baseline justify-between gap-2">
                    <a [routerLink]="['/users', r.authorId]" class="font-medium hover:underline">{{ people.name(r.authorId) }}</a>
                    <span class="text-muted-foreground text-sm">
                      {{ r.type === 'DRIVER_TO_PASSENGER' ? 'en tant que passager' : 'en tant que conducteur' }} ·
                      <a [routerLink]="['/trips', r.tripId]" class="hover:underline">{{ fmt(r.createdAt) }}</a>
                    </span>
                  </div>
                  <p class="mt-1">
                    <span aria-hidden="true" class="text-amber-500">{{ '★'.repeat(r.rating) }}</span
                    ><span aria-hidden="true" class="text-muted-foreground">{{ '★'.repeat(5 - r.rating) }}</span>
                    <span class="sr-only">{{ r.rating }} sur 5</span>
                  </p>
                  @if (r.comment) {
                    <p class="mt-1 text-sm whitespace-pre-line">{{ r.comment }}</p>
                  }
                </li>
              }
            </ul>
            @if (p.page.totalPages > 1) {
              <nav aria-label="Pagination des avis" class="mt-4 flex items-center gap-3">
                <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() === 0" (click)="go(-1)">Précédent</button>
                <span class="text-sm">Page {{ p.page.number + 1 }} sur {{ p.page.totalPages }}</span>
                <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() + 1 >= p.page.totalPages" (click)="go(1)">Suivant</button>
              </nav>
            }
          }
        } @else {
          <p class="text-muted-foreground mt-2 text-sm">Chargement des avis…</p>
        }
      </section>

      @if (self()) {
        <section aria-labelledby="sanctions-title" class="mt-8">
          <h2 id="sanctions-title" class="text-lg font-medium">Mes sanctions</h2>
          @if (sanctions.hasValue()) {
            @if (!sanctions.value().length) {
              <p class="text-muted-foreground mt-2 text-sm">Aucune sanction.</p>
            } @else {
              <ul class="mt-3 space-y-3">
                @for (s of sanctions.value(); track s.id) {
                  <li class="bg-card rounded-xl border p-4">
                    <z-badge zType="destructive">{{ sanctionLabel[s.type] }}</z-badge>
                    <p class="text-muted-foreground mt-1 text-sm">
                      Depuis le {{ fmt(s.startDate) }}
                      @if (s.endDate) {
                        · jusqu'au {{ fmt(s.endDate) }}
                      }
                    </p>
                    @if (s.reason) {
                      <p class="mt-1 text-sm">{{ s.reason }}</p>
                    }
                  </li>
                }
              </ul>
            }
          } @else if (sanctions.error()) {
            <p class="text-destructive mt-2 text-sm">Impossible de charger vos sanctions.</p>
          } @else {
            <p class="text-muted-foreground mt-2 text-sm">Chargement…</p>
          }
        </section>
      }
    }
  `,
})
export class UserProfile {
  readonly id = input.required<string>();

  private readonly session = inject(Session);
  protected readonly people = inject(People);
  protected readonly fmt = fmtDate;
  protected readonly sanctionLabel = SANCTIONS;
  private readonly reviewsTitle = viewChild<ElementRef<HTMLElement>>('reviewsTitle');

  protected readonly self = computed(() => this.id() === this.session.userId);
  protected readonly page = linkedSignal({ source: this.id, computation: () => 0 });

  protected readonly user = httpResource<UserResponse>(() => `${API}/users/${this.id()}`);
  protected readonly notFound = computed(() => (this.user.error() as HttpErrorResponse | undefined)?.status === 404);
  protected readonly score = httpResource<Score>(() => `${API}/users/${this.id()}/score`);
  protected readonly scoreMissing = computed(() => (this.score.error() as HttpErrorResponse | undefined)?.status === 404);
  protected readonly reviews = httpResource<Page<Review>>(() => ({
    url: `${API}/users/${this.id()}/reviews`,
    params: { page: this.page(), size: 10, sort: 'createdAt,desc' },
  }));
  protected readonly sanctions = httpResource<Sanction[]>(() => (this.self() ? `${API}/users/${this.id()}/sanctions` : undefined));

  protected go(delta: number): void {
    this.page.update((p) => p + delta);
    this.reviewsTitle()?.nativeElement.focus();
  }
}
