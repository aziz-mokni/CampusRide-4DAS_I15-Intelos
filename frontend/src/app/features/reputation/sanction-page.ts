import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ZardButtonComponent } from '@/shared/components/button';
import { Session } from '../../core/auth';
import { Toaster } from '../../core/toast';
import { fmtDate } from './reputation';

/** Where authGuard sends a suspended or blocked user. Warnings don't lead here: they are notifications. */
@Component({
  selector: 'app-sanction-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ZardButtonComponent],
  template: `
    @if (session.restriction(); as r) {
      <section aria-labelledby="sanction-title" class="mx-auto max-w-xl py-8">
        @if (r.kind === 'SUSPENDED') {
          <h1 id="sanction-title" class="text-3xl font-medium tracking-tight">Votre compte est suspendu</h1>
          <p class="mt-3">
            Vous pourrez de nouveau utiliser CampusRide après le
            <strong>{{ fmt(r.sanction?.endDate) }}</strong>.
          </p>
        } @else {
          <h1 id="sanction-title" class="text-3xl font-medium tracking-tight">Votre compte est bloqué</h1>
          <p class="mt-3">Vous ne pouvez plus utiliser CampusRide. Seul un administrateur peut débloquer votre compte.</p>
        }

        @if (r.sanction; as s) {
          <dl class="bg-card mt-6 divide-y rounded-xl border overflow-hidden">
            <div class="p-4">
              <dt class="text-muted-foreground text-sm">Motif</dt>
              <dd class="mt-1 whitespace-pre-line">{{ s.reason || 'Aucun motif précisé.' }}</dd>
            </div>
            <div class="p-4">
              <dt class="text-muted-foreground text-sm">Date de la décision</dt>
              <dd class="mt-1">{{ fmt(s.startDate) }}</dd>
            </div>
          </dl>
        }

        <p class="text-muted-foreground mt-6 text-sm">
          Vous pouvez toujours consulter et annuler <a routerLink="/bookings" class="text-foreground underline">vos réservations</a>
          et lire <a routerLink="/notifications" class="text-foreground underline">vos notifications</a>.
        </p>
        <div class="mt-6 flex flex-wrap gap-2">
          <button z-button type="button" [zLoading]="checking()" [zDisabled]="checking()" (click)="check()">Vérifier à nouveau</button>
          <button z-button zType="outline" type="button" (click)="session.logout()">Déconnexion</button>
        </div>
      </section>
    }
  `,
})
export class SanctionPage {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  protected readonly fmt = fmtDate;
  protected readonly checking = signal(false);

  protected async check(): Promise<void> {
    this.checking.set(true);
    await this.session.checkRestriction(true);
    this.checking.set(false);
    if (this.session.restriction()) this.toaster.show('Votre compte est toujours restreint.');
    else await this.router.navigateByUrl('/trips');
  }
}
