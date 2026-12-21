import type { ZardBadgeTypeVariants } from '@/shared/components/badge';
import type { BookingStatus } from '../../core/api.models';

export const STATUS: Record<BookingStatus, { label: string; badge: ZardBadgeTypeVariants }> = {
  PENDING: { label: 'En attente', badge: 'secondary' },
  CONFIRMED: { label: 'Confirmée', badge: 'default' },
  REJECTED: { label: 'Refusée', badge: 'destructive' },
  CANCELLED: { label: 'Annulée', badge: 'outline' },
  COMPLETED: { label: 'Terminée', badge: 'secondary' },
};

/** A booking that still holds seats: the user shouldn't book the same trip again. */
export const isActive = (s: BookingStatus) => s === 'PENDING' || s === 'CONFIRMED';

const moneyFmt = new Intl.NumberFormat('fr-TN', { style: 'currency', currency: 'TND' });
export const money = (n: number) => moneyFmt.format(n);

const dateFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'full', timeStyle: 'short' });
/** Works for ISO instants and for zone-less LocalDateTime (read as local time; µs trimmed). */
export const dateTime = (s: string) => dateFmt.format(new Date(s.replace(/(\.\d{3})\d+/, '$1')));
