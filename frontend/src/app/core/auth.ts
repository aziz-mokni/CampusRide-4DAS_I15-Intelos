import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { createAuthGuard } from 'keycloak-angular';
import Keycloak from 'keycloak-js';
import { firstValueFrom } from 'rxjs';

import { API, Sanction, UserResponse } from './api.models';

export const KEYCLOAK_CONFIG = {
  url: 'http://localhost:8180',
  realm: 'covoiturage',
  clientId: 'campusride-api',
};

/** Current user: Keycloak identity (sub, roles) + USERS profile (internal id). */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly kc = inject(Keycloak);
  private readonly http = inject(HttpClient);

  /** USERS profile; null until loaded or when the user still has no profile (onboarding). */
  readonly me = signal<UserResponse | null>(null);
  readonly isAdmin = computed(() => !!this.me() && this.kc.hasRealmRole('ADMIN'));

  get authenticated(): boolean {
    return !!this.kc.authenticated;
  }
  /** Keycloak `sub` — used by meeting-service participants. */
  get sub(): string {
    return this.kc.subject ?? '';
  }
  /** Internal USERS id — used by trips, bookings, reputation. */
  get userId(): string {
    return this.me()?.id ?? '';
  }
  get email(): string {
    return (this.kc.tokenParsed?.['email'] as string | undefined) ?? '';
  }

  /** Loads GET /users/me once; resolves null on 404 (no profile yet). */
  async ensureMe(): Promise<UserResponse | null> {
    if (this.me()) return this.me();
    try {
      this.me.set(await firstValueFrom(this.http.get<UserResponse>(`${API}/users/me`)));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) return null;
      throw e;
    }
    return this.me();
  }

  /** What keeps the user out of the app: account blocked (USERS) or suspension still running (REPUTATION). */
  readonly restriction = signal<{ kind: 'BLOCKED' | 'SUSPENDED'; sanction?: Sanction } | null>(null);
  private checkedAt = 0;

  /** Refreshed at most once a minute (or on demand): a sanction can fall, or end, while the app is open. */
  async checkRestriction(force = false): Promise<void> {
    if (!force && Date.now() - this.checkedAt < 60_000) return;
    // If a service is down, keep what we know rather than lock everybody out.
    const [me, sanctions] = await Promise.all([
      firstValueFrom(this.http.get<UserResponse>(`${API}/users/me`)).catch(() => this.me()),
      firstValueFrom(this.http.get<Sanction[]>(`${API}/users/${this.userId}/sanctions`)).catch(() => null),
    ]);
    this.checkedAt = Date.now();
    this.me.set(me);
    if (me?.status === 'BLOCKED') {
      // No sanction when an admin blocked the account directly.
      this.restriction.set({ kind: 'BLOCKED', sanction: sanctions?.find((s) => s.type === 'BAN') });
    } else if (sanctions) {
      const running = sanctions
        .filter((s) => s.type === 'SUSPENSION' && Date.parse(s.endDate ?? '') > Date.now())
        .sort((a, b) => Date.parse(b.endDate!) - Date.parse(a.endDate!))[0];
      this.restriction.set(running ? { kind: 'SUSPENDED', sanction: running } : null);
    }
  }

  login(redirectPath = '/trips'): Promise<void> {
    return this.kc.login({ redirectUri: location.origin + redirectPath });
  }

  /** Page d'inscription Keycloak ; au retour, authGuard envoie vers /onboarding (profil USERS). */
  register(redirectPath = '/trips'): Promise<void> {
    return this.kc.register({ redirectUri: location.origin + redirectPath });
  }

  logout(): Promise<void> {
    this.me.set(null);
    return this.kc.logout({ redirectUri: location.origin + '/' });
  }
}

/** Still open to a restricted user: the explanation, cancelling a booking, reading notifications. */
const ALLOWED_WHEN_RESTRICTED = /^\/(sanction|bookings|notifications)(?=$|[/?#])/;

/** Every app route: must be logged in, have a USERS profile (else /onboarding) and not be suspended or blocked (else /sanction). */
export const authGuard = createAuthGuard(async (_route, state, { authenticated, keycloak }) => {
  const session = inject(Session);
  const router = inject(Router);
  if (!authenticated) {
    await keycloak.login({ redirectUri: location.origin + state.url });
    return false;
  }
  let me: UserResponse | null;
  try {
    me = await session.ensureMe();
  } catch {
    // Throwing here would cancel the navigation and leave a blank page after login.
    return router.createUrlTree(['/unavailable'], { queryParams: { from: state.url } });
  }
  if (!me && !state.url.startsWith('/onboarding')) return router.parseUrl('/onboarding');
  if (!me) return true;
  await session.checkRestriction();
  if (session.restriction()) return ALLOWED_WHEN_RESTRICTED.test(state.url) || router.parseUrl('/sanction');
  return !state.url.startsWith('/sanction') || router.parseUrl('/trips');
});

export const adminGuard = createAuthGuard(async (_r, _s, { authenticated, grantedRoles }) => {
  const router = inject(Router);
  return (authenticated && grantedRoles.realmRoles.includes('ADMIN')) || router.parseUrl('/trips');
});
