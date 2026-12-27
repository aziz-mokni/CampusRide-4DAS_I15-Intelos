import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBell, lucideCheck, lucideCheckCheck, lucideTrash2 } from '@ng-icons/lucide';

import { ZardButtonComponent } from '@/shared/components/button';
import { ZardEmptyComponent } from '@/shared/components/empty';
import { TYPE_ICONS } from './notification-bell';
import { NotificationsStore, TYPE_META, formatDate } from './notifications.store';

@Component({
  selector: 'app-notifications-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, ZardButtonComponent, ZardEmptyComponent],
  viewProviders: [provideIcons({ lucideBell, lucideCheck, lucideCheckCheck, lucideTrash2, ...TYPE_ICONS })],
  template: `
    <section aria-labelledby="notif-h" class="mx-auto max-w-3xl">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 id="notif-h" class="text-3xl font-medium tracking-tight">Notifications</h1>
        <button z-button zType="outline" type="button" (click)="store.markAllRead()" [zDisabled]="!store.unreadCount()">
          <ng-icon name="lucideCheckCheck" aria-hidden="true" /> Tout marquer comme lu
        </button>
      </div>

      <div role="group" aria-label="Filtre" class="mb-4 inline-flex rounded-md border p-0.5">
        @for (f of filters; track f.value) {
          <button
            type="button"
            class="rounded px-3 py-1 text-sm"
            [class.bg-accent]="filter() === f.value"
            [attr.aria-pressed]="filter() === f.value"
            (click)="filter.set(f.value)"
          >
            {{ f.label }}@if (f.value === 'unread') { ({{ store.unreadCount() }}) }
          </button>
        }
      </div>

      @if (store.unavailable()) {
        <p role="status" class="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          Notifications momentanément indisponibles. Nouvel essai automatique.
        </p>
      }

      @if (!store.loaded()) {
        <p class="text-muted-foreground" role="status">Chargement…</p>
      } @else if (visible().length) {
        <ul class="bg-card divide-y rounded-xl border overflow-hidden">
          @for (n of visible(); track n.id) {
            <li class="flex items-start gap-3 p-3" [class.bg-muted]="n.status === 'SENT'">
              <ng-icon [name]="meta[n.type].icon" aria-hidden="true" class="text-muted-foreground mt-1 shrink-0" />
              <div class="min-w-0 flex-1">
                <p class="text-sm" [class.font-semibold]="n.status === 'SENT'">{{ n.message }}</p>
                <p class="text-muted-foreground text-xs">
                  {{ meta[n.type].label }} · <time [attr.datetime]="n.createdAt">{{ fmt(n.createdAt) }}</time>
                  @if (n.status === 'SENT') { · <span>Non lue</span> }
                </p>
              </div>
              @if (n.status === 'SENT') {
                <button z-button zType="ghost" zSize="icon-sm" type="button" [attr.aria-label]="'Marquer comme lue : ' + n.message" (click)="store.markRead(n.id)">
                  <ng-icon name="lucideCheck" aria-hidden="true" />
                </button>
              }
              <button z-button zType="ghost" zSize="icon-sm" type="button" [attr.aria-label]="'Supprimer : ' + n.message" (click)="store.remove(n.id)">
                <ng-icon name="lucideTrash2" aria-hidden="true" />
              </button>
            </li>
          }
        </ul>
      } @else {
        <z-empty
          zIcon="lucideBell"
          [zTitle]="filter() === 'unread' ? 'Aucune notification non lue' : 'Aucune notification'"
          zDescription="Les confirmations de réservation, paiements et avis apparaîtront ici."
        />
      }
    </section>
  `,
})
export class NotificationsPage {
  protected readonly store = inject(NotificationsStore);
  protected readonly meta = TYPE_META;
  protected readonly fmt = formatDate;
  protected readonly filters = [
    { value: 'unread', label: 'Non lues' },
    { value: 'all', label: 'Toutes' },
  ] as const;
  protected readonly filter = signal<'unread' | 'all'>('all');
  protected readonly visible = computed(() =>
    this.filter() === 'unread' ? this.store.items().filter((n) => n.status === 'SENT') : this.store.items(),
  );

  constructor() {
    this.store.start();
  }
}
