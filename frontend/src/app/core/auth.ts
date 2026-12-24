import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { createAuthGuard } from 'keycloak-angular';
import Keycloak from 'keycloak-js';
import { firstValueFrom } from 'rxjs';

import { API, UserResponse } from './api.models';

const keycloakUrl = location.hostname.endsWith('.app.github.dev')
  ? `${location.origin}/auth`
  : 'http://localhost:8180';

export const KEYCLOAK_CONFIG = {
  url: keycloakUrl,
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

/** Every app route: must be logged in, and must have a USERS profile (else /onboarding). */
export const authGuard = createAuthGuard(async (_route, state, { authenticated, keycloak }) => {
  const session = inject(Session);
  const router = inject(Router);
  if (!authenticated) {
    await keycloak.login({ redirectUri: location.origin + state.url });
    return false;
  }
  const me = await session.ensureMe();
  if (!me && !state.url.startsWith('/onboarding')) return router.parseUrl('/onboarding');
  return true;
});

export const adminGuard = createAuthGuard(async (_r, _s, { authenticated, grantedRoles }) => {
  const router = inject(Router);
  return (authenticated && grantedRoles.realmRoles.includes('ADMIN')) || router.parseUrl('/trips');
});
