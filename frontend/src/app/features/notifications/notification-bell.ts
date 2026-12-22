import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBan,
  lucideBell,
  lucideCarFront,
  lucideCircleCheck,
  lucideCircleX,
  lucideCreditCard,
  lucideMessageSquare,
  lucideShieldAlert,
  lucideStar,
  lucideTriangleAlert,
  lucideUserPlus,
} from '@ng-icons/lucide';

import { ZardButtonComponent } from '@/shared/components/button';
import { NotificationResponse } from '../../core/api.models';
import { NotificationsStore, TYPE_META, formatDate } from './notifications.store';

export const TYPE_ICONS = {
  lucideBan,
  lucideCarFront,
  lucideCircleCheck,
  lucideCircleX,
  lucideCreditCard,
  lucideMessageSquare,
  lucideShieldAlert,
  lucideStar,
  lucideTriangleAlert,
  lucideUserPlus,
};

/** Header bell: native popover (light-dismiss, Esc and focus return come for free). */
@Component({
  selector: 'app-notification-bell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, RouterLink, ZardButtonComponent],
  viewProviders: [provideIcons({ lucideBell, ...TYPE_ICONS })],
  template: `
    <button
      z-button
      zType="ghost"
      zSize="icon"
      type="button"
      class="bell relative"
      popovertarget="notif-popover"
      [attr.aria-label]="label()"
    >
      <ng-icon name="lucideBell" aria-hidden="true" />
      @if (store.unreadCount()) {
        <span aria-hidden="true" class="bg-destructive absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white">
          {{ store.unreadCount() > 99 ? '99+' : store.unreadCount() }}
        </span>
      }
      @if (store.unavailable()) {
        <span aria-hidden="true" class="absolute right-0.5 bottom-0.5 size-2 rounded-full bg-amber-500"></span>
      }
    </button>

    <div
      #pop
      popover
      id="notif-popover"
      role="dialog"
      aria-labelledby="notif-popover-title"
      class="notif-popover bg-popover text-popover-foreground w-[min(24rem,calc(100vw-2rem))] rounded-lg border p-0 shadow-lg"
    >
      <div class="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h2 id="notif-popover-title" class="text-sm font-semibold">Notifications</h2>
        @if (store.unreadCount()) {
          <button z-button zType="link" zSize="sm" type="button" (click)="store.markAllRead()">Tout marquer comme lu</button>
        }
      </div>
      @if (store.unavailable()) {
        <p class="border-b bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          Notifications momentanément indisponibles.
        </p>
      }
      @if (latest().length) {
        <ul class="max-h-[60vh] overflow-y-auto">
          @for (n of latest(); track n.id) {
            <li class="border-b last:border-b-0">
              <button
                type="button"
                class="hover:bg-muted focus-visible:bg-muted flex w-full gap-3 px-3 py-2 text-left outline-none"
                (click)="open(n, pop)"
              >
                <ng-icon [name]="meta[n.type].icon" aria-hidden="true" class="text-muted-foreground mt-0.5 shrink-0" />
                <span class="min-w-0 flex-1">
                  <span class="block text-sm" [class.font-semibold]="n.status === 'SENT'">{{ n.message }}</span>
                  <span class="text-muted-foreground block text-xs">
                    {{ meta[n.type].label }} · {{ fmt(n.createdAt) }}
                    @if (n.status === 'SENT') { <span class="sr-only">(non lue)</span> }
                  </span>
                </span>
                @if (n.status === 'SENT') {
                  <span aria-hidden="true" class="bg-primary mt-1.5 size-2 shrink-0 rounded-full"></span>
                }
              </button>
            </li>
          }
        </ul>
      } @else {
        <p class="text-muted-foreground px-3 py-6 text-center text-sm">
          {{ store.loaded() ? 'Aucune notification.' : 'Chargement…' }}
        </p>
      }
      <div class="border-t px-3 py-2 text-right">
        <a routerLink="/notifications" class="text-primary text-sm underline-offset-4 hover:underline" (click)="pop.hidePopover()">Voir tout</a>
      </div>
    </div>
  `,
  styles: `
    .bell { anchor-name: --notif-bell; }
    /* Fallback (no anchor positioning): pinned under the header, top-right. */
    .notif-popover { position: fixed; inset: 3.75rem 1rem auto auto; margin: 0; }
    @supports (position-area: block-end) {
      .notif-popover {
        position-anchor: --notif-bell;
        inset: auto;
        margin-top: 0.5rem;
        position-area: block-end span-inline-start;
        position-try-fallbacks: flip-inline;
      }
    }
  `,
})
export class NotificationBell {
  protected readonly store = inject(NotificationsStore);
  private readonly router = inject(Router);
  protected readonly meta = TYPE_META;
  protected readonly fmt = formatDate;
  protected readonly latest = computed(() => this.store.items().slice(0, 8));
  protected readonly label = computed(() => {
    const n = this.store.unreadCount();
    return `Notifications, ${n} non lue${n > 1 ? 's' : ''}` + (this.store.unavailable() ? ' (momentanément indisponibles)' : '');
  });

  /** Marks the notification as read; a new-message notification also opens the messages. */
  protected open(n: NotificationResponse, pop: HTMLElement): void {
    this.store.markRead(n.id);
    if (n.type === 'MESSAGE_RECEIVED') {
      pop.hidePopover();
      void this.router.navigateByUrl('/messages');
    }
  }

  constructor() {
    // Rendered by the shell only once the user is authenticated and has a profile.
    this.store.start();
  }
}
