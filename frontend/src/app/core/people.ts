import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, firstValueFrom, of } from 'rxjs';

import { API, UserSummary } from './api.models';

/** Displayed name of a user. Change here to show something else (e.g. the e-mail local part). */
export const fullName = (u: UserSummary) => `${u.firstName} ${u.lastName}`.trim();

@Injectable({ providedIn: 'root' })
export class People {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Promise<UserSummary | null>>();

  /** Resolves a Keycloak sub to a user (cached); null if unknown. */
  byKeycloakId(sub: string): Promise<UserSummary | null> {
    let p = this.cache.get(sub);
    if (!p) {
      p = firstValueFrom(
        this.http.get<UserSummary>(`${API}/users/by-keycloak/${sub}`).pipe(catchError(() => of(null))),
      );
      this.cache.set(sub, p);
    }
    return p;
  }
}
