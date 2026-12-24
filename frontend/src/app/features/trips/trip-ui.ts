import { buttonVariants, ZardButtonTypeVariants } from '@/shared/components/button';
import { inputVariants } from '@/shared/components/input/input.variants';
import { ZardBadgeTypeVariants } from '@/shared/components/badge/badge.variants';
import { LocationResponse, TripResponse, TripStatus } from '../../core/api.models';

/** Zard input look on native controls (keeps Angular's number/select value accessors). */
export const FIELD = inputVariants();

/** Button look on a real <a> (z-button on links adds role=button). */
export const linkBtn = (zType: ZardButtonTypeVariants = 'default') => buttonVariants({ zType });

export const STATUS: Record<TripStatus, { label: string; badge: ZardBadgeTypeVariants }> = {
  PUBLISHED: { label: 'Publié', badge: 'default' },
  FULL: { label: 'Complet', badge: 'secondary' },
  CANCELLED: { label: 'Annulé', badge: 'destructive' },
  COMPLETED: { label: 'Terminé', badge: 'outline' },
};

const dateFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'full', timeStyle: 'short' });
const priceFmt = new Intl.NumberFormat('fr-TN', { style: 'currency', currency: 'TND', maximumFractionDigits: 2 });

export const fmtDate = (iso: string) => dateFmt.format(new Date(iso));
export const fmtPrice = (n: number) => priceFmt.format(n);
export const place = (l: LocationResponse) => [l.campus, l.ville].filter(Boolean).join(', ');
/** Short name of a place: campus is optional, the city is not. */
export const spot = (l: LocationResponse) => l.campus || l.ville;

/** Closed, or its departure time has gone by. */
export const tripOver = (t: TripResponse) =>
  t.status === 'CANCELLED' || t.status === 'COMPLETED' || new Date(t.date).getTime() <= Date.now();

/** ISO instant → value for <input type="datetime-local"> (local time, minutes precision). */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** The live view opens 30 min before departure. */
export const LIVE_WINDOW_MS = 30 * 60_000;
