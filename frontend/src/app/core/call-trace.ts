import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { isDevMode } from '@angular/core';
import { tap } from 'rxjs';

/**
 * Tags every call to our API with an id that the services log and pass on, including through RabbitMQ events,
 * and logs the call in the console (dev only): [SYNC] [3fa9c1d2] POST /api/v1/bookings -> 202 (45 ms).
 * Follow the rest of the action with `node scripts/trace.mjs 3fa9c1d2`. See documentation/sync-async.md.
 */
export const callTrace: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req); // never on third-party URLs (map, addresses)
  const id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
  const start = performance.now();
  const log = (status: number) => {
    if (isDevMode()) console.info(`[SYNC] [${id}] ${req.method} ${req.url} -> ${status} (${Math.round(performance.now() - start)} ms)`);
  };
  return next(req.clone({ setHeaders: { 'X-Trace-Id': id } })).pipe(
    tap({
      next: (e) => e instanceof HttpResponse && log(e.status),
      error: (e) => log(e instanceof HttpErrorResponse ? e.status : 0),
    }),
  );
};
