import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ZardBadgeComponent } from '@/shared/components/badge';
import { ZardButtonComponent } from '@/shared/components/button';
import { ZardDialogService } from '@/shared/components/dialog';
import { ZardInputComponent } from '@/shared/components/input';
import { API, val, UpdateProfileRequest, UserResponse, VehicleRequest, VehicleResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, V, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { confirmAction } from './confirm';
import { History } from './history';
import { ProfileFields, profileControls } from './profile-fields';

@Component({
  selector: 'app-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ZardBadgeComponent, ZardButtonComponent, ZardInputComponent, ProfileFields, FORM_HELPERS, History],
  template: `
    @if (session.me(); as me) {
    <div class="mx-auto max-w-3xl space-y-10">
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-3xl font-medium tracking-tight">Mon profil</h1>
        @if (me.driver) {
          <z-badge zType="secondary">Conducteur</z-badge>
        }
        @if (me.status === 'BLOCKED') {
          <z-badge zType="destructive">Compte bloqué</z-badge>
        }
        <a [routerLink]="['/users', me.id]" class="ml-auto text-sm underline-offset-4 hover:underline">Mon profil public</a>
      </div>

      <section aria-labelledby="pf-title" class="space-y-4">
        <h2 id="pf-title" class="text-lg font-medium">Informations personnelles</h2>
        <p class="text-muted-foreground text-sm">E-mail : {{ me.email }}</p>
        <form [formGroup]="profile" (ngSubmit)="saveProfile()" aria-labelledby="pf-title" class="bg-card grid gap-5 rounded-xl border p-6 sm:grid-cols-2">
          <app-profile-fields [controls]="profile.controls" />
          <div class="flex justify-end border-t pt-5 sm:col-span-2">
            <button z-button type="submit" [zLoading]="savingProfile()" [zDisabled]="savingProfile()">Enregistrer le profil</button>
          </div>
        </form>
      </section>

      <section aria-labelledby="pw-title" class="space-y-4">
        <h2 id="pw-title" class="text-lg font-medium">Mot de passe</h2>
        @if (!showPassword()) {
          <div class="bg-card flex flex-wrap items-center justify-between gap-4 rounded-xl border p-6">
            <p class="text-muted-foreground text-sm">Modifiez le mot de passe que vous utilisez pour vous connecter.</p>
            <button z-button type="button" zType="outline" (click)="showPassword.set(true)">Changer le mot de passe</button>
          </div>
        } @else {
          <form [formGroup]="password" (ngSubmit)="changePassword()" aria-labelledby="pw-title" class="bg-card grid gap-5 rounded-xl border p-6 sm:grid-cols-2">
            <div class="grid content-start gap-1.5 sm:col-span-2">
              <label for="pw-current" class="text-sm font-medium">Mot de passe actuel <span aria-hidden="true">*</span></label>
              <input z-input id="pw-current" type="password" autocomplete="current-password" required
                aria-describedby="pw-current-err" formControlName="currentPassword" />
              <app-field-error [control]="password.controls.currentPassword" id="pw-current-err" />
            </div>
            <div class="grid content-start gap-1.5">
              <label for="pw-new" class="text-sm font-medium">Nouveau mot de passe <span aria-hidden="true">*</span></label>
              <input z-input id="pw-new" type="password" autocomplete="new-password" required minlength="8"
                aria-describedby="pw-new-hint pw-new-err" formControlName="newPassword" />
              <p id="pw-new-hint" class="text-muted-foreground text-xs">8 caractères minimum.</p>
              <app-field-error [control]="password.controls.newPassword" id="pw-new-err" />
            </div>
            <div class="grid content-start gap-1.5">
              <label for="pw-confirm" class="text-sm font-medium">Confirmer le nouveau mot de passe <span aria-hidden="true">*</span></label>
              <input z-input id="pw-confirm" type="password" autocomplete="new-password" required
                aria-describedby="pw-confirm-err" formControlName="confirm" />
              <app-field-error [control]="password.controls.confirm" id="pw-confirm-err" />
            </div>
            <div class="flex justify-end gap-2 border-t pt-5 sm:col-span-2">
              <button z-button type="button" zType="ghost" (click)="cancelPassword()">Annuler</button>
              <button z-button type="submit" [zLoading]="savingPassword()" [zDisabled]="savingPassword()">Changer le mot de passe</button>
            </div>
          </form>
        }
      </section>

      <section aria-labelledby="veh-title" class="space-y-4">
        <h2 id="veh-title" class="text-lg font-medium">Mes véhicules</h2>
        @if (!me.driver) {
          <p class="text-muted-foreground text-sm">Ajoutez un véhicule pour pouvoir proposer des trajets.</p>
        }

        @if (vehicles.isLoading()) {
          <p class="text-muted-foreground text-sm" role="status">Chargement des véhicules…</p>
        } @else if (vehicles.error()) {
          <p class="text-destructive text-sm" role="alert">
            Impossible de charger vos véhicules.
            <button type="button" class="underline" (click)="vehicles.reload()">Réessayer</button>
          </p>
        } @else {
          <ul class="bg-card divide-y rounded-xl border overflow-hidden">
            @for (v of val(vehicles); track v.id) {
              <li class="flex flex-wrap items-center gap-3 p-3">
                <div class="flex-1">
                  <p class="font-medium">{{ v.brand }} {{ v.model }}@if (v.color) {<span class="text-muted-foreground"> · {{ v.color }}</span>}</p>
                  <p class="text-muted-foreground text-sm">{{ v.plateNumber }} · {{ v.seats }} place{{ v.seats > 1 ? 's' : '' }}</p>
                </div>
                <button z-button zType="outline" zSize="sm" type="button" (click)="edit(v)">
                  Modifier<span class="sr-only"> {{ v.brand }} {{ v.model }}</span>
                </button>
                <button z-button zType="ghost" zSize="sm" type="button" class="text-destructive" (click)="remove(v)">
                  Supprimer<span class="sr-only"> {{ v.brand }} {{ v.model }}</span>
                </button>
              </li>
            } @empty {
              <li class="text-muted-foreground p-3 text-sm">Aucun véhicule enregistré.</li>
            }
          </ul>
        }

        <form [formGroup]="vehicle" (ngSubmit)="saveVehicle()" aria-labelledby="vf-title" class="bg-card grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
          <h3 id="vf-title" #vfTitle tabindex="-1" class="font-medium sm:col-span-2">
            {{ editingId() ? 'Modifier le véhicule' : 'Ajouter un véhicule' }}
          </h3>
          <div class="grid content-start gap-1.5">
            <label for="brand" class="text-sm font-medium">Marque <span aria-hidden="true">*</span></label>
            <input z-input id="brand" name="brand" required maxlength="255" autocomplete="off" aria-describedby="brand-err" formControlName="brand" />
            <app-field-error [control]="vehicle.controls.brand" id="brand-err" />
          </div>
          <div class="grid content-start gap-1.5">
            <label for="model" class="text-sm font-medium">Modèle <span aria-hidden="true">*</span></label>
            <input z-input id="model" name="model" required maxlength="255" autocomplete="off" aria-describedby="model-err" formControlName="model" />
            <app-field-error [control]="vehicle.controls.model" id="model-err" />
          </div>
          <div class="grid content-start gap-1.5">
            <label for="plateNumber" class="text-sm font-medium">Immatriculation <span aria-hidden="true">*</span></label>
            <input z-input id="plateNumber" name="plateNumber" required maxlength="255" autocomplete="off"
              autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="123 TU 4567"
              aria-describedby="plateNumber-err" formControlName="plateNumber" />
            <app-field-error [control]="vehicle.controls.plateNumber" id="plateNumber-err" />
          </div>
          <div class="grid content-start gap-1.5">
            <label for="color" class="text-sm font-medium">Couleur</label>
            <input z-input id="color" name="color" maxlength="255" autocomplete="off" aria-describedby="color-err" formControlName="color" />
            <app-field-error [control]="vehicle.controls.color" id="color-err" />
          </div>
          <div class="grid content-start gap-1.5">
            <label for="seats" class="text-sm font-medium">Places <span aria-hidden="true">*</span></label>
            <input z-input id="seats" name="seats" type="number" inputmode="numeric" min="1" max="9" step="1" required
              aria-describedby="seats-err" formControlName="seats" />
            <app-field-error [control]="vehicle.controls.seats" id="seats-err" />
          </div>
          <div class="flex gap-2 sm:col-span-2">
            <button z-button type="submit" [zLoading]="savingVehicle()" [zDisabled]="savingVehicle()">
              {{ editingId() ? 'Enregistrer le véhicule' : 'Ajouter le véhicule' }}
            </button>
            @if (editingId()) {
              <button z-button zType="outline" type="button" (click)="resetVehicle()">Annuler</button>
            }
          </div>
        </form>
      </section>

      <app-history />
    </div>
    }
  `,
})
export class ProfilePage {
  protected readonly val = val;
  private readonly http = inject(HttpClient);
  protected readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly dialog = inject(ZardDialogService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly vfTitle = viewChild.required<ElementRef<HTMLElement>>('vfTitle');

  /** authGuard guarantees a profile before this route activates. */
  private readonly base = `${API}/users/${this.session.userId}`;

  protected readonly profile = this.fb.group(profileControls(this.fb));
  protected readonly savingProfile = signal(false);

  protected readonly vehicles = httpResource<VehicleResponse[]>(() => `${this.base}/vehicles`);
  protected readonly vehicle = this.fb.group({
    brand: this.fb.control('', [V.notBlank, Validators.maxLength(255)]),
    model: this.fb.control('', [V.notBlank, Validators.maxLength(255)]),
    plateNumber: this.fb.control('', [V.notBlank, Validators.maxLength(255)]),
    color: this.fb.control('', Validators.maxLength(255)),
    seats: this.fb.control<number | null>(4, [Validators.required, Validators.min(1), Validators.max(9), Validators.pattern(/^\d+$/)]),
  });
  protected readonly editingId = signal<string | null>(null);

  protected readonly showPassword = signal(false);
  protected readonly savingPassword = signal(false);
  protected readonly password = this.fb.group({
    currentPassword: this.fb.control('', V.notBlank),
    newPassword: this.fb.control('', [V.notBlank, Validators.minLength(8), Validators.maxLength(128)]),
    confirm: this.fb.control('', V.notBlank),
  });
  protected readonly savingVehicle = signal(false);

  constructor() {
    const p = this.session.me()!.profile;
    this.profile.setValue({
      firstName: p.firstName ?? '',
      lastName: p.lastName ?? '',
      phone: p.phone ?? '',
      university: p.university ?? '',
      photoUrl: p.photoUrl ?? '',
      bio: p.bio ?? '',
    });
  }

  protected cancelPassword(): void {
    this.password.reset();
    this.showPassword.set(false);
  }

  /** Checked then changed in Keycloak by USERS (PUT /users/me/password): the password is never stored by us. */
  protected async changePassword(): Promise<void> {
    const f = this.password;
    if (!submittable(f)) return;
    const { currentPassword, newPassword, confirm } = f.getRawValue(); // a password is never trimmed
    if (newPassword !== confirm) {
      f.controls.confirm.setErrors({ server: 'Les deux mots de passe ne correspondent pas.' });
      f.controls.confirm.markAsTouched();
      return;
    }
    this.savingPassword.set(true);
    try {
      await firstValueFrom(this.http.put<void>(`${API}/users/me/password`, { currentPassword, newPassword }));
      this.toaster.success('Mot de passe modifié.');
      this.cancelPassword();
    } catch (e) {
      const msg = applyProblem(e, f);
      if (e instanceof HttpErrorResponse && e.status === 400 && msg.includes('actuel')) {
        f.controls.currentPassword.setErrors({ server: msg });
      }
      this.toaster.error(msg);
    } finally {
      this.savingPassword.set(false);
    }
  }

  protected saveProfile(): void {
    if (!submittable(this.profile)) return;
    this.savingProfile.set(true);
    const body: UpdateProfileRequest = clean(this.profile.getRawValue());
    this.http.put<UserResponse>(this.base, body).subscribe({
      next: (me) => {
        this.session.me.set(me);
        this.savingProfile.set(false);
        this.toaster.success('Profil enregistré.');
      },
      error: (e) => {
        this.savingProfile.set(false);
        this.toaster.error(applyProblem(e, this.profile));
      },
    });
  }

  protected edit(v: VehicleResponse): void {
    this.editingId.set(v.id);
    this.vehicle.reset({ brand: v.brand, model: v.model, plateNumber: v.plateNumber, color: v.color ?? '', seats: v.seats });
    this.vfTitle().nativeElement.focus();
  }

  protected resetVehicle(): void {
    this.editingId.set(null);
    this.vehicle.reset();
  }

  protected async saveVehicle(): Promise<void> {
    if (!submittable(this.vehicle)) return;
    this.savingVehicle.set(true);
    const id = this.editingId();
    const body = clean(this.vehicle.getRawValue()) as VehicleRequest;
    try {
      await firstValueFrom(
        id
          ? this.http.put<VehicleResponse>(`${this.base}/vehicles/${id}`, body)
          : this.http.post<VehicleResponse>(`${this.base}/vehicles`, body),
      );
      this.toaster.success(id ? 'Véhicule modifié.' : 'Véhicule ajouté.');
      this.resetVehicle();
      this.vehicles.reload();
      if (!id) await this.refreshMe();
    } catch (e) {
      const msg = applyProblem(e, this.vehicle);
      if (e instanceof HttpErrorResponse && e.status === 409) this.vehicle.controls.plateNumber.setErrors({ server: msg });
      this.toaster.error(msg);
    } finally {
      this.savingVehicle.set(false);
    }
  }

  protected async remove(v: VehicleResponse): Promise<void> {
    const ok = await confirmAction(this.dialog, 'Supprimer ce véhicule ?', `${v.brand} ${v.model} (${v.plateNumber}) sera retiré de votre profil.`, 'Supprimer');
    if (!ok) return;
    try {
      await firstValueFrom(this.http.delete<void>(`${this.base}/vehicles/${v.id}`));
      this.toaster.success('Véhicule supprimé.');
      if (this.editingId() === v.id) this.resetVehicle();
      this.vehicles.reload();
      await this.refreshMe();
    } catch (e) {
      this.toaster.error(applyProblem(e));
    }
  }

  /** `driver` is derived server-side from the vehicle list. */
  private async refreshMe(): Promise<void> {
    this.session.me.set(await firstValueFrom(this.http.get<UserResponse>(`${API}/users/me`)));
  }
}
