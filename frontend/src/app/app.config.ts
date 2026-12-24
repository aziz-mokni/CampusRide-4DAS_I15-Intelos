import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import {
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
  createInterceptorCondition,
  includeBearerTokenInterceptor,
  provideKeycloak,
  withAutoRefreshToken,
  AutoRefreshTokenService,
  UserActivityService,
  type IncludeBearerTokenCondition,
} from 'keycloak-angular';

import { provideZard } from '@/shared/core/provider/providezard';
import { routes } from './app.routes';
import { KEYCLOAK_CONFIG } from './core/auth';
import { callTrace } from './core/call-trace';

// Bearer token only on our own API calls (proxied to the gateway), never on third-party URLs (map tiles).
const apiOnly = createInterceptorCondition<IncludeBearerTokenCondition>({ urlPattern: /^\/api\//i });

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideKeycloak({
      config: KEYCLOAK_CONFIG,
      initOptions: {
        onLoad: 'check-sso',
        pkceMethod: 'S256',
        silentCheckSsoRedirectUri: location.origin + '/silent-check-sso.html',
      },
      features: [withAutoRefreshToken({ onInactivityTimeout: 'logout', sessionTimeout: 1_800_000 })],
      providers: [AutoRefreshTokenService, UserActivityService],
    }),
    { provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG, useValue: [apiOnly] },
    provideHttpClient(withInterceptors([callTrace, includeBearerTokenInterceptor])),
    provideRouter(routes, withComponentInputBinding()),
    provideZard(),
  ],
};
