import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { ZardDialogService } from '@/shared/components/dialog';
import { ZardInputComponent } from '@/shared/components/input';
import { ZardTableImports } from '@/shared/components/table';
import { API, val, CreateUserRequest, PagedUsers, UserResponse, UserStatus } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, V, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { confirmAction } from './confirm';
import { ProfileFields, profileControls } from './profile-fields';

const SIZE = 20; // backend accepts 1..100

@Component({
  selector: 'app-admin-users',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ZardBadgeComponent, ZardButtonComponent, ZardInputComponent, ZardTableImports, ProfileFields, FORM_HELPERS],
  template: `
    <div class="space-y-6">
      <h1 class="text-3xl font-medium tracking-tight">Utilisateurs</h1>

      <details class="bg-card rounded-xl border p-6">
        <summary class="cursor-pointer text-lg font-medium">Créer un compte</summary>
        <p class="text-muted-foreground mt-2 text-sm">
          Crée le compte de connexion (identifiant = e-mail, rôle USER) et le profil. Communiquez le mot de passe à l'utilisateur.
        </p>
        <form [formGroup]="form" (ngSubmit)="create()" aria-label="Créer un compte" class="mt-6 grid gap-5 border-t pt-6 sm:grid-cols-2">
          <div class="grid content-start gap-1.5">
            <label for="email" class="text-sm font-medium">E-mail <span aria-hidden="true">*</span></label>
            <input z-input id="email" name="email" type="email" required maxlength="255" autocomplete="off"
              autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="email-err" formControlName="email" />
            <app-field-error [control]="form.controls.email" id="email-err" />
          </div>
          <div class="grid content-start gap-1.5">
            <label for="password" class="text-sm font-medium">Mot de passe initial <span aria-hidden="true">*</span></label>
            <input z-input id="password" name="password" type="password" required minlength="8" autocomplete="new-password"
              aria-describedby="password-hint password-err" formControlName="password" />
            <p id="password-hint" class="text-muted-foreground text-xs">8 caractères minimum.</p>
            <app-field-error [control]="form.controls.password" id="password-err" />
          </div>
          <app-profile-fields [controls]="form.controls" [own]="false" />
          <div class="flex justify-end border-t pt-5 sm:col-span-2">
            <button z-button type="submit" [zLoading]="creating()" [zDisabled]="creating()">Créer le compte</button>
          </div>
        </form>
      </details>

      @if (users.error()) {
        <p class="text-destructive" role="alert">
          {{ errorText() }} <button type="button" class="underline" (click)="users.reload()">Réessayer</button>
        </p>
      } @else {
        <div class="bg-card overflow-x-auto rounded-xl border" [attr.aria-busy]="users.isLoading()">
          <table z-table>
            <caption class="sr-only">Comptes utilisateurs, page {{ page() + 1 }} sur {{ totalPages() }}</caption>
            <thead z-table-header>
              <tr z-table-row>
                <th z-table-head scope="col">Nom</th>
                <th z-table-head scope="col">E-mail</th>
                <th z-table-head scope="col">Université</th>
                <th z-table-head scope="col">Rôle</th>
                <th z-table-head scope="col">Statut</th>
                <th z-table-head scope="col">Créé le</th>
                <th z-table-head scope="col"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody z-table-body>
              @for (u of val(users)?.content ?? []; track u.id) {
                <tr z-table-row>
                  <td z-table-cell><a [routerLink]="['/users', u.id]" class="font-medium whitespace-nowrap hover:underline"><span aria-hidden="true" class="bg-muted text-muted-foreground mr-2 inline-grid size-8 place-items-center rounded-full text-xs font-medium">{{ u.firstName.charAt(0) }}{{ u.lastName.charAt(0) }}</span>{{ u.firstName }} {{ u.lastName }}</a></td>
                  <td z-table-cell>{{ u.email }}</td>
                  <td z-table-cell>{{ u.profile.university ?? '—' }}</td>
                  <td z-table-cell><span [class.font-medium]="u.role === 'ADMIN'">{{ u.role === 'ADMIN' ? 'Admin' : 'Utilisateur' }}</span>@if (u.driver) {<span class="text-muted-foreground"> · conducteur</span>}</td>
                  <td z-table-cell>
                    <z-badge [zType]="u.status === 'BLOCKED' ? 'destructive' : 'secondary'">{{ u.status === 'BLOCKED' ? 'Bloqué' : 'Actif' }}</z-badge>
                  </td>
                  <td z-table-cell>{{ day.format(date(u.createdAt)) }}</td>
                  <td z-table-cell class="text-right">
                    @if (u.id !== session.userId) {
                      <div class="flex justify-end gap-2">
                        <button z-button zSize="sm" type="button" zType="outline"
                          [zDisabled]="busyId() === u.id" (click)="toggle(u)">
                          {{ u.status === 'BLOCKED' ? 'Débloquer' : 'Bloquer' }}<span class="sr-only"> {{ u.firstName }} {{ u.lastName }}</span>
                        </button>
                        <button z-button zSize="sm" type="button" zType="destructive"
                          [zDisabled]="busyId() === u.id" (click)="remove(u)">
                          Supprimer<span class="sr-only"> {{ u.firstName }} {{ u.lastName }}</span>
                        </button>
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr z-table-row>
                  <td z-table-cell colspan="7" class="text-muted-foreground py-6 text-center">
                    {{ users.isLoading() ? 'Chargement…' : 'Aucun utilisateur.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <nav aria-label="Pagination" class="flex items-center justify-between gap-2">
          <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() === 0" (click)="page.set(page() - 1)">Précédent</button>
          <p class="text-muted-foreground text-sm">
            Page {{ page() + 1 }} sur {{ totalPages() }} · {{ val(users)?.totalElements ?? 0 }} comptes
          </p>
          <button z-button zType="outline" zSize="sm" type="button" [zDisabled]="page() + 1 >= totalPages()" (click)="page.set(page() + 1)">Suivant</button>
        </nav>
      }
    </div>
  `,
})
export class AdminUsers {
  protected readonly val = val;
  private readonly http = inject(HttpClient);
  protected readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly dialog = inject(ZardDialogService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly page = signal(0);
  protected readonly users = httpResource<PagedUsers>(() => ({ url: `${API}/users`, params: { page: this.page(), size: SIZE } }));
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil((val(this.users)?.totalElements ?? 0) / SIZE)));
  protected readonly errorText = computed(() => applyProblem(this.users.error()));
  protected readonly busyId = signal<string | null>(null);
  protected readonly day = new Intl.DateTimeFormat('fr-TN', { dateStyle: 'medium' });
  protected readonly date = (iso: string) => new Date(iso);

  protected readonly creating = signal(false);
  protected readonly form = this.fb.group({
    email: this.fb.control('', [V.notBlank, Validators.email, Validators.maxLength(255)]),
    // Required here: without a password the backend would create a profile for the admin's own account.
    password: this.fb.control('', [V.notBlank, Validators.minLength(8)]),
    ...profileControls(this.fb),
  });

  protected async toggle(u: UserResponse): Promise<void> {
    const block = u.status !== 'BLOCKED';
    const name = `${u.firstName} ${u.lastName}`;
    const ok = block
      ? await confirmAction(this.dialog, `Bloquer ${name} ?`, 'Ses trajets à venir seront annulés automatiquement et il ne pourra plus réserver ni publier.', 'Bloquer')
      : await confirmAction(this.dialog, `Débloquer ${name} ?`, "L'utilisateur pourra de nouveau utiliser CampusRide. Ses trajets annulés ne sont pas rétablis.", 'Débloquer');
    if (!ok) return;
    this.busyId.set(u.id);
    const status: UserStatus = block ? 'BLOCKED' : 'ACTIVE';
    try {
      await firstValueFrom(this.http.patch<UserResponse>(`${API}/users/${u.id}/status`, { status }));
      this.toaster.success(block ? `${name} est bloqué.` : `${name} est débloqué.`);
      this.users.reload();
    } catch (e) {
      this.toaster.error(applyProblem(e));
    } finally {
      this.busyId.set(null);
    }
  }

  protected async remove(u: UserResponse): Promise<void> {
    const name = `${u.firstName} ${u.lastName}`;
    const ok = await confirmAction(
      this.dialog,
      `Supprimer le compte de ${name} ?`,
      "Le profil et les véhicules sont supprimés définitivement, et le compte de connexion est désactivé : s'il essaie de se connecter, il verra que son compte a été supprimé par un administrateur.",
      'Supprimer',
    );
    if (!ok) return;
    this.busyId.set(u.id);
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/users/${u.id}`));
      this.toaster.success(`Le compte de ${name} est supprimé.`);
      this.users.reload();
    } catch (e) {
      this.toaster.error(applyProblem(e));
    } finally {
      this.busyId.set(null);
    }
  }

  protected async create(): Promise<void> {
    if (!submittable(this.form)) return;
    this.creating.set(true);
    const raw = this.form.getRawValue();
    const body: CreateUserRequest = { ...clean(raw), password: raw.password }; // a password is never trimmed
    try {
      const u = await firstValueFrom(this.http.post<UserResponse>(`${API}/users`, body));
      this.toaster.success(`Compte créé pour ${u.email}.`);
      this.form.reset();
      this.users.reload();
    } catch (e) {
      const msg = applyProblem(e, this.form);
      if (e instanceof HttpErrorResponse && e.status === 409) this.form.controls.email.setErrors({ server: msg });
      this.toaster.error(msg);
    } finally {
      this.creating.set(false);
    }
  }
}
