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
    :host {
      --primary: #4338ca; --primary-foreground: #fff;
      display: block; min-height: 100vh;
      background:
        radial-gradient(60rem 30rem at 0% 0%, rgb(99 102 241 / 0.13), transparent 70%),
        radial-gradient(50rem 28rem at 100% 10%, rgb(20 184 166 / 0.12), transparent 70%);
    }
    header { box-shadow: 0 8px 30px -18px rgb(49 46 129 / 0.45); }
    header::after {
      content: ''; display: block; height: 3px;
      background: repeating-linear-gradient(90deg, #4338ca 0 18px, transparent 18px 26px, #14b8a6 26px 44px, transparent 44px 52px);
    }
    .nav-link { display: flex; align-items: center; gap: 0.4rem; border-radius: 999px; transition: background 0.15s, color 0.15s; }
    .nav-link ng-icon { font-size: 1.05rem; }
    .nav-link:hover { background: rgb(99 102 241 / 0.1); }
    .nav-on, .nav-on:hover { background: linear-gradient(120deg, #4338ca, #0f766e); color: #fff; }
    :host ::ng-deep main h1 { font-size: 2rem; font-weight: 800; letter-spacing: -0.03em; }
    :host ::ng-deep main :is(article, details, z-card, form.bg-card, .overflow-x-auto.rounded-lg) {
      background: var(--card); border-radius: 1rem;
      box-shadow: 0 14px 34px -24px rgb(49 46 129 / 0.55);
    }
    :host ::ng-deep main article { border-left: 4px solid #4338ca; transition: transform 0.15s, box-shadow 0.15s; }
    :host ::ng-deep main article:hover { transform: translateY(-2px); box-shadow: 0 18px 36px -20px rgb(49 46 129 / 0.6); }
    :host ::ng-deep main thead { background: rgb(99 102 241 / 0.08); }
    :host ::ng-deep main tbody tr:hover { background: rgb(20 184 166 / 0.07); }
    :host ::ng-deep main [z-button] { border-radius: 999px; font-weight: 600; }
    :host ::ng-deep main :is(input:not([type='radio'], [type='checkbox']), select, textarea) { border-radius: 0.7rem; }
    @media (prefers-reduced-motion: reduce) { :host ::ng-deep main article { transition: none; transform: none !important; } }
  `,
  template: `
    <header class="bg-background/95 sticky top-0 z-40 border-b backdrop-blur">
      <!-- Phones: the section links wrap onto their own scrollable row under the brand. -->
      <nav aria-label="Navigation principale" class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-1 px-4 md:min-h-16">
        <a routerLink="/trips" class="mr-4 flex h-14 items-center gap-2 font-semibold tracking-tight"><span aria-hidden="true" class="bg-primary text-primary-foreground grid size-7 place-items-center rounded-md"><svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" stroke-dasharray="3 3" /></svg></span>CampusRide</a>
        @if (session.me()) {
          <div class="-mx-4 order-last flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-2 md:order-none md:mx-0 md:w-auto md:overflow-visible md:p-0">
          @for (l of links; track l.path) {
            <a [routerLink]="l.path" routerLinkActive="nav-on" ariaCurrentWhenActive="page" class="nav-link shrink-0 px-3 py-1.5 text-sm font-medium whitespace-nowrap"><ng-icon [name]="l.icon" aria-hidden="true" />{{ l.label }}</a>
          }
          @if (session.isAdmin()) {
            <a routerLink="/admin/bookings" routerLinkActive="nav-on" ariaCurrentWhenActive="page" class="nav-link shrink-0 px-3 py-1.5 text-sm font-medium whitespace-nowrap"><ng-icon name="lucideClipboardList" aria-hidden="true" />Toutes les réservations</a>
            <a routerLink="/admin/users" routerLinkActive="nav-on" ariaCurrentWhenActive="page" class="nav-link shrink-0 px-3 py-1.5 text-sm font-medium whitespace-nowrap"><ng-icon name="lucideUsers" aria-hidden="true" />Utilisateurs</a>
            <a routerLink="/admin/reports" routerLinkActive="nav-on" ariaCurrentWhenActive="page" class="nav-link shrink-0 px-3 py-1.5 text-sm font-medium whitespace-nowrap"><ng-icon name="lucideShieldAlert" aria-hidden="true" />Signalements</a>
          }
          </div>
        }
        <span class="flex-1"></span>
        @if (session.me()) {
          <app-notification-bell />
          <a routerLink="/profile" class="hover:bg-accent shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap">{{ session.me()!.firstName }}</a>
        }
        <button z-button zType="ghost" zSize="sm" type="button" (click)="session.logout()"><ng-icon name="lucideLogOut" aria-hidden="true" />Déconnexion</button>
      </nav>
    </header>
    <main class="mx-auto max-w-6xl px-4 py-8">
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
