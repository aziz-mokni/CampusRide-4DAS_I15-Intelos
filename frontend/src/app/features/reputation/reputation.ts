import { HttpClient } from '@angular/common/http';
import { Injectable, Signal, inject, signal } from '@angular/core';

import { API, ReportReason, ReportStatus, SanctionType, UserResponse } from '../../core/api.models';

/** GET /users/{id} once per id for the whole app session; undefined = loading, null = failed. */
@Injectable({ providedIn: 'root' })
export class People {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Signal<UserResponse | null | undefined>>();

  get(id: string): Signal<UserResponse | null | undefined> {
    let s = this.cache.get(id);
    if (!s) {
      const w = signal<UserResponse | null | undefined>(undefined);
      this.http.get<UserResponse>(`${API}/users/${id}`).subscribe({ next: (u) => w.set(u), error: () => w.set(null) });
      this.cache.set(id, (s = w.asReadonly()));
    }
    return s;
  }

  name(id: string): string {
    const u = this.get(id)();
    return u ? `${u.firstName} ${u.lastName}` : u === null ? 'Utilisateur inconnu' : 'Chargement…';
  }
}

const dateFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'medium', timeStyle: 'short' });
export const fmtDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : '');

export const REASONS: Record<ReportReason, string> = {
  DANGEROUS_DRIVING: 'Conduite dangereuse',
  NO_SHOW: 'Absence au rendez-vous',
  INAPPROPRIATE_BEHAVIOR: 'Comportement inapproprié',
  FRAUD: 'Fraude',
  OTHER: 'Autre',
};
export const REPORT_STATUS: Record<ReportStatus, string> = {
  PENDING: 'En attente',
  UNDER_REVIEW: "En cours d'examen",
  ACCEPTED: 'Accepté',
  REJECTED: 'Rejeté',
};
export const SANCTIONS: Record<SanctionType, string> = {
  WARNING: 'Avertissement',
  SUSPENSION: 'Suspension',
  BAN: 'Bannissement',
};
export const entries = <K extends string>(r: Record<K, string>) => Object.entries(r) as [K, string][];

/** Classes for a native modal <dialog> (scroll containment per the dialog guide). */
export const DIALOG_CLASS =
  'bg-card text-card-foreground m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border p-6 shadow-lg overscroll-contain backdrop:bg-black/50 backdrop:overflow-hidden backdrop:overscroll-contain';
