import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ZardButtonComponent } from '@/shared/components/button';

/** Where authGuard sends a logged-in user whose profile can't be loaded (USERS or the gateway is down). */
@Component({
  selector: 'app-unavailable',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ZardButtonComponent],
  template: `
    <main aria-labelledby="unavailable-title" class="mx-auto max-w-xl px-4 py-14">
      <h1 id="unavailable-title" class="text-2xl font-semibold tracking-tight">CampusRide est momentanément indisponible</h1>
      <p class="mt-3">Vous êtes bien connecté, mais votre profil n'a pas pu être chargé. Réessayez dans une minute.</p>
      <button z-button type="button" class="mt-6" [zLoading]="retrying()" [zDisabled]="retrying()" (click)="retry()">Réessayer</button>
    </main>
  `,
})
export class Unavailable {
  private readonly router = inject(Router);
  /** Page the user was heading to (query param). */
  readonly from = input<string>();
  protected readonly retrying = signal(false);

  protected async retry(): Promise<void> {
    this.retrying.set(true);
    await this.router.navigateByUrl(this.from() ?? '/trips');
    this.retrying.set(false); // still down: the guard sent us back here
  }
}
