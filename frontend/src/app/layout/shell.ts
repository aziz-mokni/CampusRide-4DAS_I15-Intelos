import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { ZardButtonComponent } from '@/shared/components/button';
import { Session } from '../core/auth';
import { NotificationBell } from '../features/notifications/notification-bell';

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ZardButtonComponent, NotificationBell],
  template: `
    <header class="bg-background/95 sticky top-0 z-40 border-b backdrop-blur">
      <!-- Phones: the section links wrap onto their own scrollable row under the brand. -->
      <nav aria-label="Navigation principale" class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-1 px-4 md:h-14">
        <a routerLink="/trips" class="mr-4 flex h-14 items-center gap-2 font-semibold tracking-tight"><span aria-hidden="true" class="bg-primary text-primary-foreground grid size-7 place-items-center rounded-md"><svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" stroke-dasharray="3 3" /></svg></span>CampusRide</a>
        @if (session.me()) {
          <div class="-mx-4 order-last flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-2 md:order-none md:mx-0 md:w-auto md:overflow-visible md:p-0">
          @for (l of links; track l.path) {
            <a
              [routerLink]="l.path"
              routerLinkActive="bg-accent text-accent-foreground"
              ariaCurrentWhenActive="page"
              class="hover:bg-accent shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap"
              >{{ l.label }}</a
            >
          }
          @if (session.isAdmin()) {
            <a routerLink="/admin/bookings" routerLinkActive="bg-accent" ariaCurrentWhenActive="page" class="hover:bg-accent shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap">Toutes les réservations</a>
            <a routerLink="/admin/users" routerLinkActive="bg-accent" ariaCurrentWhenActive="page" class="hover:bg-accent shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap">Utilisateurs</a>
            <a routerLink="/admin/reports" routerLinkActive="bg-accent" ariaCurrentWhenActive="page" class="hover:bg-accent shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap">Signalements</a>
          }
          </div>
        }
        <span class="flex-1"></span>
        @if (session.me()) {
          <app-notification-bell />
          <a routerLink="/profile" class="hover:bg-accent shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap">{{ session.me()!.firstName }}</a>
        }
        <button z-button zType="ghost" zSize="sm" type="button" (click)="session.logout()">Déconnexion</button>
      </nav>
    </header>
    <main class="mx-auto max-w-6xl px-4 py-6">
      <router-outlet />
    </main>
  `,
})
export class Shell {
  protected readonly session = inject(Session);
  protected readonly links = [
    { path: '/trips', label: 'Trajets' },
    { path: '/bookings', label: 'Réservations' },
    { path: '/messages', label: 'Messages' },
  ];
}
