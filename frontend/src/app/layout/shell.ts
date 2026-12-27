import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCarFront, lucideClipboardList, lucideLogOut, lucideMessagesSquare,
  lucideShieldAlert, lucideTicket, lucideUsers,
} from '@ng-icons/lucide';

import { ZardButtonComponent } from '@/shared/components/button';
import { Session } from '../core/auth';
import { NotificationBell } from '../features/notifications/notification-bell';

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ZardButtonComponent, NotificationBell, NgIcon],
  viewProviders: [provideIcons({ lucideCarFront, lucideClipboardList, lucideLogOut, lucideMessagesSquare, lucideShieldAlert, lucideTicket, lucideUsers })],
  styles: `
    /* Le bord du menu est une route : bitume et marquage blanc. */
    header::after { content: ''; display: block; height: 6px; background: var(--lane) center / 100% 2px no-repeat, var(--asphalt); }
  `,
  template: `
    <header class="bg-card sticky top-0 z-40">
      <!-- Phones: the section links wrap onto their own scrollable row under the brand. -->
      <nav aria-label="Navigation principale" class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-1 px-4 md:min-h-16 md:px-6">
        <a routerLink="/trips" class="mr-4 flex h-14 items-center gap-2 font-semibold tracking-tight"><span aria-hidden="true" class="bg-primary text-primary-foreground grid size-7 place-items-center rounded-md"><svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" stroke-dasharray="3 3" /></svg></span>CampusRide</a>
        @if (session.me()) {
          <div class="-mx-4 order-last flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-2 md:order-none md:mx-0 md:w-auto md:overflow-visible md:p-0">
          @for (l of links; track l.path) {
            <a [routerLink]="l.path" routerLinkActive="bg-accent text-accent-foreground" ariaCurrentWhenActive="page" class="hover:bg-accent flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors"><ng-icon [name]="l.icon" aria-hidden="true" />{{ l.label }}</a>
          }
          @if (session.isAdmin()) {
            <a routerLink="/admin/bookings" routerLinkActive="bg-accent text-accent-foreground" ariaCurrentWhenActive="page" class="hover:bg-accent flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors"><ng-icon name="lucideClipboardList" aria-hidden="true" />Toutes les réservations</a>
            <a routerLink="/admin/users" routerLinkActive="bg-accent text-accent-foreground" ariaCurrentWhenActive="page" class="hover:bg-accent flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors"><ng-icon name="lucideUsers" aria-hidden="true" />Utilisateurs</a>
            <a routerLink="/admin/reports" routerLinkActive="bg-accent text-accent-foreground" ariaCurrentWhenActive="page" class="hover:bg-accent flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors"><ng-icon name="lucideShieldAlert" aria-hidden="true" />Signalements</a>
          }
          </div>
        }
        <span class="flex-1"></span>
        @if (session.me()) {
          <app-notification-bell />
          <a routerLink="/profile" class="hover:bg-accent flex h-8 shrink-0 items-center rounded-lg px-2.5 text-sm whitespace-nowrap transition-colors">{{ session.me()!.firstName }}</a>
        }
        <button z-button zType="ghost" zSize="sm" type="button" (click)="session.logout()"><ng-icon name="lucideLogOut" aria-hidden="true" /><span class="max-sm:sr-only">Déconnexion</span></button>
      </nav>
    </header>
    <main class="mx-auto max-w-7xl px-4 py-8 md:px-6">
      <router-outlet />
    </main>
  `,
})
export class Shell {
  protected readonly session = inject(Session);
  protected readonly links = [
    { path: '/trips', label: 'Trajets', icon: 'lucideCarFront' },
    { path: '/bookings', label: 'Réservations', icon: 'lucideTicket' },
    { path: '/messages', label: 'Messages', icon: 'lucideMessagesSquare' },
  ];
}
