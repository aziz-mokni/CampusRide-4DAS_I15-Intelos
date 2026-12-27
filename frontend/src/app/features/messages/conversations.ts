import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMessagesSquare, lucideTrash2 } from '@ng-icons/lucide';
import { firstValueFrom } from 'rxjs';

import { ZardButtonComponent } from '@/shared/components/button';
import { ZardDialogService } from '@/shared/components/dialog';
import { ZardEmptyComponent } from '@/shared/components/empty';
import { API, ConversationResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { applyProblem } from '../../core/forms';
import { People, fullName } from '../../core/people';
import { Toaster } from '../../core/toast';
import { confirmAction } from '../account/confirm';

const dateFmt = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'medium', timeStyle: 'short' });

@Component({
  selector: 'app-conversations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgIcon, ZardEmptyComponent, ZardButtonComponent],
  viewProviders: [provideIcons({ lucideMessagesSquare, lucideTrash2 })],
  template: `
    <section aria-labelledby="conv-h" class="mx-auto max-w-3xl">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h1 id="conv-h" class="text-3xl font-medium tracking-tight">Messages</h1>
        <a z-button routerLink="/messages/new">Nouvelle conversation</a>
      </div>
      @if (error()) {
        <p role="alert" class="text-destructive">{{ error() }}</p>
      } @else if (!convs()) {
        <p role="status" class="text-muted-foreground">Chargement…</p>
      } @else if (convs()!.length) {
        <ul class="bg-card divide-y rounded-xl border overflow-hidden">
          @for (c of convs(); track c.id) {
            <li class="flex items-center">
              <a [routerLink]="['/messages', c.id]" class="hover:bg-muted flex min-w-0 flex-1 items-center gap-3 p-3">
                <ng-icon name="lucideMessagesSquare" aria-hidden="true" class="text-muted-foreground shrink-0" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-medium">{{ title(c) }}</span>
                  <span class="text-muted-foreground block truncate text-sm">
                    @if (c.lastMessage) { {{ c.lastMessage }} } @else { Aucun message }
                  </span>
                </span>
                @if (c.lastMessageAt) {
                  <span class="text-muted-foreground shrink-0 text-xs">{{ fmt(c.lastMessageAt) }}</span>
                }
              </a>
              <button
                z-button
                zType="ghost"
                zSize="icon"
                type="button"
                class="mr-2 shrink-0"
                [attr.aria-label]="'Supprimer la conversation avec ' + title(c)"
                (click)="remove(c)"
              >
                <ng-icon name="lucideTrash2" aria-hidden="true" />
              </button>
            </li>
          }
        </ul>
      } @else {
        <z-empty
          zIcon="lucideMessagesSquare"
          zTitle="Aucune conversation"
          zDescription="Cliquez sur « Nouvelle conversation » pour écrire à un conducteur."
        />
      }
    </section>
  `,
})
export class Conversations {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly people = inject(People);
  private readonly dialog = inject(ZardDialogService);
  private readonly toaster = inject(Toaster);
  protected readonly convs = signal<ConversationResponse[] | null>(null);
  protected readonly names = signal<Record<string, string>>({});
  protected readonly error = signal('');
  protected readonly fmt = (iso: string) => dateFmt.format(new Date(iso));

  constructor() {
    this.load();
  }

  /** The other participant's name (the driver for a passenger, the passenger for a driver). */
  protected title(c: ConversationResponse): string {
    const other = c.participantIds.find((p) => p !== this.session.sub);
    return (other && this.names()[other]) || 'Conversation';
  }

  protected async remove(c: ConversationResponse): Promise<void> {
    const ok = await confirmAction(
      this.dialog,
      'Supprimer la conversation ?',
      `Elle disparaît de votre liste et l’historique est effacé pour vous. ${this.title(c)} la conserve.`,
      'Supprimer',
    );
    if (!ok) return;
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/conversations/${c.id}`));
      this.convs.update((l) => l?.filter((x) => x.id !== c.id) ?? l);
    } catch (e) {
      this.toaster.error(applyProblem(e));
    }
  }

  private async load(): Promise<void> {
    try {
      const convs = await firstValueFrom(this.http.get<ConversationResponse[]>(`${API}/conversations`));
      this.convs.set(convs);
      void this.loadNames(convs);
    } catch (e) {
      this.error.set(applyProblem(e));
    }
  }

  private async loadNames(convs: ConversationResponse[]): Promise<void> {
    const others = [...new Set(convs.flatMap((c) => c.participantIds).filter((p) => p !== this.session.sub))];
    const users = await Promise.all(others.map((s) => this.people.byKeycloakId(s)));
    this.names.set(Object.fromEntries(others.map((s, i) => [s, users[i] ? fullName(users[i]!) : ''])));
  }
}
