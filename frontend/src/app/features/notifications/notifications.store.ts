import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API, NotificationResponse, NotificationType } from '../../core/api.models';
import { applyProblem } from '../../core/forms';
import { Toaster } from '../../core/toast';

const BASE_MS = 15_000;
const MAX_MS = 120_000;
const MAX_TOASTS = 3;

export const TYPE_META: Record<NotificationType, { icon: string; label: string }> = {
  BOOKING_CONFIRMED: { icon: 'lucideCircleCheck', label: 'Réservation confirmée' },
  BOOKING_REJECTED: { icon: 'lucideCircleX', label: 'Réservation refusée' },
  BOOKING_CANCELLED: { icon: 'lucideBan', label: 'Réservation annulée' },
  PAYMENT_COMPLETED: { icon: 'lucideCreditCard', label: 'Paiement effectué' },
  PAYMENT_FAILED: { icon: 'lucideTriangleAlert', label: 'Paiement échoué' },
  TRIP_CANCELLED: { icon: 'lucideCarFront', label: 'Trajet annulé' },
  TRIP_COMPLETED: { icon: 'lucideCircleCheck', label: 'Trajet terminé' },
  REVIEW_PUBLISHED: { icon: 'lucideStar', label: 'Nouvel avis' },
  SANCTION_APPLIED: { icon: 'lucideShieldAlert', label: 'Sanction' },
  USER_REGISTERED: { icon: 'lucideUserPlus', label: 'Bienvenue' },
  MESSAGE_RECEIVED: { icon: 'lucideMessageSquare', label: 'Nouveau message' },
};

const dateFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'short', timeStyle: 'short' });
export const formatDate = (iso: string) => dateFmt.format(new Date(iso));

const byDateDesc = (a: NotificationResponse, b: NotificationResponse) => b.createdAt.localeCompare(a.createdAt);

/**
 * In-app notifications. The backend has no push channel, so "live" = polling every 15 s
 * (paused while the tab is hidden, exponential back-off on errors). Mutations are optimistic.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  private readonly http = inject(HttpClient);
  private readonly toaster = inject(Toaster);

  readonly items = signal<NotificationResponse[]>([]);
  readonly loaded = signal(false);
  /** Last poll failed (503 degraded, offline, ...): shown discreetly, never toasted. */
  readonly unavailable = signal(false);
  readonly unreadCount = computed(() => this.items().filter((n) => n.status === 'SENT').length);

  private started = false;
  private seen: Set<string> | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private delay = BASE_MS;
  /** Optimistic changes, re-applied on top of poll results so a stale in-flight poll can't undo them.
   *  Kept after success too (READ and deletion are terminal); dropped on rollback. */
  private readonly overrides = new Map<string, 'READ' | 'GONE'>();

  /** Starts polling; once started, just refetches now. */
  start(): void {
    if (this.started) return void this.refresh();
    this.started = true;
    document.addEventListener('visibilitychange', () =>
      document.visibilityState === 'visible' ? this.refresh() : clearTimeout(this.timer),
    );
    addEventListener('online', () => this.refresh());
    this.refresh();
  }

  async refresh(): Promise<void> {
    clearTimeout(this.timer);
    try {
      const list = await firstValueFrom(
        this.http.get<NotificationResponse[]>(`${API}/notifications`, { params: { channel: 'IN_APP', size: 50 } }),
      );
      const merged = list
        .filter((n) => this.overrides.get(n.id) !== 'GONE')
        .map((n) => (this.overrides.get(n.id) === 'READ' ? { ...n, status: 'READ' as const } : n))
        .sort(byDateDesc);
      this.announce(merged);
      this.items.set(merged);
      this.unavailable.set(false);
      this.delay = BASE_MS;
    } catch {
      this.unavailable.set(true);
      this.delay = Math.min(this.delay * 2, MAX_MS);
    } finally {
      this.loaded.set(true);
      clearTimeout(this.timer);
      if (document.visibilityState === 'visible') this.timer = setTimeout(() => this.refresh(), this.delay);
    }
  }

  /** Toasts ids never seen before (not on the first load): up to 3, then one summary. */
  private announce(list: NotificationResponse[]): void {
    const fresh = this.seen ? list.filter((n) => !this.seen!.has(n.id) && n.status === 'SENT') : [];
    this.seen ??= new Set();
    for (const n of list) this.seen.add(n.id);
    for (const n of fresh.slice(0, MAX_TOASTS)) this.toaster.show(n.message);
    const rest = fresh.length - MAX_TOASTS;
    if (rest > 0) this.toaster.show(`+${rest} nouvelles notifications`);
  }

  /** Optimistic PATCH (no body → READ). Returns false when rolled back. */
  async markRead(id: string, quiet = false): Promise<boolean> {
    if (this.items().find((n) => n.id === id)?.status !== 'SENT') return true;
    this.setStatus(id, 'READ');
    this.overrides.set(id, 'READ');
    try {
      await firstValueFrom(this.http.patch(`${API}/notifications/${id}`, null));
      return true;
    } catch (e) {
      this.overrides.delete(id);
      this.setStatus(id, 'SENT');
      if (!quiet) this.toaster.error(applyProblem(e));
      return false;
    }
  }

  /** No bulk endpoint: parallel PATCHes, each rolled back on its own, one error toast at most. */
  async markAllRead(): Promise<void> {
    const ids = this.items().filter((n) => n.status === 'SENT').map((n) => n.id);
    const results = await Promise.all(ids.map((id) => this.markRead(id, true)));
    const failed = results.filter((ok) => !ok).length;
    if (failed) this.toaster.error(`${failed} notification(s) n'ont pas pu être marquées comme lues.`);
  }

  async remove(id: string): Promise<void> {
    const n = this.items().find((x) => x.id === id);
    if (!n) return;
    this.items.update((l) => l.filter((x) => x.id !== id));
    this.overrides.set(id, 'GONE');
    try {
      await firstValueFrom(this.http.delete(`${API}/notifications/${id}`));
    } catch (e) {
      // 404: already gone server-side, nothing to restore.
      if (!(e instanceof HttpErrorResponse && e.status === 404)) {
        this.overrides.delete(id);
        this.items.update((l) => [...l, n].sort(byDateDesc));
        this.toaster.error(applyProblem(e));
      }
    }
  }

  private setStatus(id: string, status: NotificationResponse['status']): void {
    this.items.update((l) => l.map((n) => (n.id === id ? { ...n, status } : n)));
  }
}
