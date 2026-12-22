import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMessageSquare } from '@ng-icons/lucide';
import { catchError, firstValueFrom, of } from 'rxjs';

import { ZardButtonComponent } from '@/shared/components/button';
import { API, ConversationResponse, TripResponse, UserResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { applyProblem } from '../../core/forms';
import { Toaster } from '../../core/toast';

/**
 * "Contact the driver" for a trip. There is one conversation per person (like Messenger): if you already
 * talk with this driver, whatever the trip, the button opens that conversation instead of creating another.
 * meeting-service participants are Keycloak subs; UserResponse exposes the driver's `keycloakId`.
 */
@Component({
  selector: 'app-contact-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgIcon, ZardButtonComponent],
  viewProviders: [provideIcons({ lucideMessageSquare })],
  template: `
    @if (trip().driverId !== session.userId) {
      @switch (state()) {
        @case ('loading') {
          <button z-button zType="outline" type="button" zLoading>Contacter le conducteur</button>
        }
        @case ('open') {
          <a z-button zType="outline" [routerLink]="['/messages', conversationId()]">
            <ng-icon name="lucideMessageSquare" aria-hidden="true" /> Ouvrir la conversation
          </a>
        }
        @case ('create') {
          <button z-button zType="outline" type="button" [zLoading]="busy()" (click)="create()">
            <ng-icon name="lucideMessageSquare" aria-hidden="true" /> Contacter le conducteur
          </button>
        }
        @default {
          <button z-button zType="outline" type="button" aria-disabled="true" aria-describedby="contact-hint" class="cursor-not-allowed opacity-50">
            <ng-icon name="lucideMessageSquare" aria-hidden="true" /> Contacter le conducteur
          </button>
          <p id="contact-hint" class="text-muted-foreground mt-1 text-xs">
            La messagerie avec le conducteur n’est pas disponible pour le moment.
          </p>
        }
      }
    }
  `,
})
export class ContactButton {
  readonly trip = input.required<TripResponse>();

  protected readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);

  protected readonly state = signal<'loading' | 'open' | 'create' | 'unavailable'>('loading');
  protected readonly conversationId = signal('');
  protected readonly busy = signal(false);
  private driverSub = '';

  constructor() {
    effect(() => this.resolve(this.trip()));
  }

  private async resolve(trip: TripResponse): Promise<void> {
    this.state.set('loading');
    const [convs, driver] = await Promise.all([
      firstValueFrom(this.http.get<ConversationResponse[]>(`${API}/conversations`).pipe(catchError(() => of(null)))),
      firstValueFrom(this.http.get<UserResponse>(`${API}/users/${trip.driverId}`).pipe(catchError(() => of(null)))),
    ]);
    this.driverSub = driver?.keycloakId ?? '';
    const existing =
      convs?.find((c) => c.tripId === trip.id) ??
      (this.driverSub
        ? convs?.find((c) => c.participantIds.length === 2 && c.participantIds.includes(this.driverSub))
        : undefined);
    if (existing) {
      this.conversationId.set(existing.id);
      return this.state.set('open');
    }
    this.state.set(convs && this.driverSub ? 'create' : 'unavailable');
  }

  protected async create(): Promise<void> {
    if (this.busy() || !this.driverSub) return;
    this.busy.set(true);
    try {
      // The backend returns the existing conversation with this driver if there is one.
      const c = await firstValueFrom(
        this.http.post<ConversationResponse>(`${API}/conversations`, {
          tripId: this.trip().id,
          participantIds: [this.driverSub],
        }),
      );
      await this.router.navigate(['/messages', c.id]);
    } catch (e) {
      this.toaster.error(applyProblem(e));
    } finally {
      this.busy.set(false);
    }
  }
}
