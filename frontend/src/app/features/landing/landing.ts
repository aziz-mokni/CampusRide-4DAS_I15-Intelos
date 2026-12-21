import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import { ZardButtonComponent } from '@/shared/components/button';
import { Session } from '../../core/auth';

@Component({
  selector: 'app-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, ZardButtonComponent],
  template: `
    <ng-template #cta let-size="size">
      @if (session.authenticated) {
        <a z-button [zSize]="size" routerLink="/trips">Ouvrir l'application</a>
      } @else {
        <div class="flex flex-wrap items-center gap-3">
          <button z-button [zSize]="size" type="button" (click)="session.login('/trips')">Se connecter</button>
          <button z-button zType="outline" [zSize]="size" type="button" (click)="session.register('/trips')">Créer un compte</button>
        </div>
      }
    </ng-template>

    <header class="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
      <span class="flex items-center gap-2 text-lg font-semibold tracking-tight"><span aria-hidden="true" class="bg-primary text-primary-foreground grid size-8 place-items-center rounded-md"><svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" stroke-dasharray="3 3" /></svg></span>CampusRide</span>
      <ng-container *ngTemplateOutlet="cta; context: { size: 'default' }" />
    </header>

    <main>
      <!-- Opening: the offer on the left, one bold route on the right (above the words on phones). -->
      <section aria-labelledby="hero-title" class="mx-auto grid max-w-6xl items-center gap-8 px-5 pt-6 pb-16 md:grid-cols-[5fr_6fr] md:gap-12 md:pt-12 md:pb-24">
        <svg viewBox="0 0 600 500" role="img" aria-label="Une route relie votre ville à votre campus" class="mx-auto max-h-[42svh] w-full md:order-last md:max-h-[70svh]">
          <path d="M80 420 C 260 420, 200 250, 330 250 S 400 80, 520 80" fill="none" class="stroke-primary" stroke-width="64" stroke-linecap="round" />
          <path d="M80 420 C 260 420, 200 250, 330 250 S 400 80, 520 80" fill="none" stroke="white" stroke-width="6" stroke-linecap="round" stroke-dasharray="20 22" />
          <circle cx="80" cy="420" r="40" class="fill-foreground" /><circle cx="80" cy="420" r="14" fill="white" />
          <circle cx="520" cy="80" r="40" class="fill-foreground" /><circle cx="520" cy="80" r="14" fill="white" />
          <text x="80" y="490" text-anchor="middle" class="fill-foreground" font-size="26" font-weight="500">Votre ville</text>
          <text x="520" y="22" text-anchor="middle" class="fill-foreground" font-size="26" font-weight="500">Campus</text>
        </svg>
        <div>
          <h1 id="hero-title" class="text-[clamp(2.5rem,6.2vw,5rem)] leading-[0.98] font-medium tracking-[-0.03em] text-balance">
            Partagez la route vers votre campus.
          </h1>
          <p class="text-muted-foreground mt-6 max-w-[34ch] text-lg text-pretty md:text-xl">
            Trouvez une place dans la voiture d'un autre étudiant, ou proposez les vôtres. Entre votre ville et votre université, partout en Tunisie.
          </p>
          <div class="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <ng-container *ngTemplateOutlet="cta; context: { size: 'lg' }" />
          </div>
        </div>
      </section>

      <!-- Passenger path: four stops on one line. -->
      <section aria-labelledby="steps-title" class="mx-auto max-w-6xl px-5 pb-20 md:pb-28">
        <h2 id="steps-title" class="max-w-xl text-3xl font-medium tracking-tight md:text-4xl">Votre trajet, du départ à l'avis.</h2>
        <ol class="border-primary/30 mt-10 grid gap-8 border-l-2 pl-6 md:grid-cols-4 md:gap-6 md:border-t-2 md:border-l-0 md:pt-8 md:pl-0">
          @for (s of steps; track s.title) {
            <li class="relative">
              <span aria-hidden="true" class="bg-primary ring-background absolute top-1.5 -left-[1.95rem] size-3 rounded-full ring-4 md:-top-[2.45rem] md:left-0"></span>
              <h3 class="text-lg font-semibold">{{ s.title }}</h3>
              <p class="text-muted-foreground mt-1.5 text-pretty">{{ s.text }}</p>
            </li>
          }
        </ol>
      </section>

      <!-- Drivers: change of scale and ground, with a labelled sample trip. -->
      <section aria-labelledby="drivers-title" class="bg-accent/60">
        <div class="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 md:grid-cols-2 md:py-28">
          <div>
            <h2 id="drivers-title" class="text-4xl font-medium tracking-tight text-balance md:text-5xl">Vous conduisez&nbsp;? Remplissez les sièges vides.</h2>
            <p class="text-muted-foreground mt-5 max-w-[40ch] text-lg text-pretty">
              Publiez votre trajet avec la date, le nombre de places et le prix par place. Les passagers réservent, vous discutez avec eux dans la messagerie.
            </p>
          </div>
          <figure class="mx-auto w-full max-w-sm">
            <div class="bg-card rounded-xl border p-5 shadow-sm">
              <p class="text-lg font-medium">Nabeul <span aria-hidden="true">→</span><span class="sr-only">vers</span> Tunis</p>
              <p class="text-muted-foreground text-sm">Lundi · départ 7 h 30</p>
              <dl class="mt-4 flex items-end justify-between border-t pt-4">
                <div><dt class="text-muted-foreground text-sm">Places libres</dt><dd class="text-2xl font-semibold tabular-nums">3</dd></div>
                <div class="text-right"><dt class="text-muted-foreground text-sm">Par place</dt><dd class="text-2xl font-semibold tabular-nums">8 TND</dd></div>
              </dl>
            </div>
            <figcaption class="text-muted-foreground mt-3 text-center text-sm">Exemple de trajet publié</figcaption>
          </figure>
        </div>
      </section>

      <!-- Trust: plain two-column text, no cards. -->
      <section aria-labelledby="trust-title" class="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <h2 id="trust-title" class="max-w-xl text-3xl font-medium tracking-tight md:text-4xl">Vous savez avec qui vous roulez.</h2>
        <div class="mt-10 grid gap-10 md:grid-cols-2">
          <div>
            <h3 class="text-lg font-semibold">Avis et score de confiance</h3>
            <p class="text-muted-foreground mt-2 max-w-[44ch] text-pretty">Après chaque trajet, le conducteur et ses passagers se notent. Le score de confiance s'affiche sur chaque profil.</p>
          </div>
          <div>
            <h3 class="text-lg font-semibold">Signalements suivis</h3>
            <p class="text-muted-foreground mt-2 max-w-[44ch] text-pretty">Un problème pendant un trajet&nbsp;? Signalez-le depuis la page du trajet. L'administration examine chaque signalement.</p>
          </div>
        </div>
      </section>

      <!-- Closing: how to get in. -->
      <section aria-labelledby="account-title" class="mx-auto max-w-6xl px-5 pb-24">
        <div class="bg-foreground text-background flex flex-col gap-6 rounded-2xl p-8 md:flex-row md:items-center md:justify-between md:p-12">
          <div>
            <h2 id="account-title" class="text-3xl font-medium tracking-tight">Inscription en une minute.</h2>
            <p class="mt-2 max-w-[46ch] opacity-75">Créez votre compte avec votre adresse e-mail, complétez votre profil, et c'est parti.</p>
          </div>
          <ng-container *ngTemplateOutlet="cta; context: { size: 'lg' }" />
        </div>
      </section>
    </main>

    <footer class="text-muted-foreground mx-auto max-w-6xl border-t px-5 py-6 text-sm">CampusRide · Covoiturage étudiant en Tunisie</footer>
  `,
})
export class Landing {
  protected readonly session = inject(Session);
  protected readonly steps = [
    { title: 'Cherchez', text: 'Indiquez votre ville, le campus, la date et votre prix maximum.' },
    { title: 'Réservez', text: 'Choisissez vos places en quelques clics et suivez la demande dans vos réservations.' },
    { title: 'Retrouvez-vous', text: 'Fixez le point de rendez-vous avec le conducteur dans la messagerie.' },
    { title: 'Évaluez', text: 'Laissez un avis après le trajet pour aider les suivants.' },
  ];
}
