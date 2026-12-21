import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { ZardButtonComponent } from '@/shared/components/button';
import { ZardInputComponent } from '@/shared/components/input';
import { API, CreateUserRequest, UserResponse } from '../../core/api.models';
import { Session } from '../../core/auth';
import { FORM_HELPERS, V, applyProblem, clean, submittable } from '../../core/forms';
import { Toaster } from '../../core/toast';
import { ProfileFields, profileControls } from './profile-fields';

@Component({
  selector: 'app-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ZardButtonComponent, ZardInputComponent, ProfileFields, FORM_HELPERS],
  template: `
    <section aria-labelledby="onb-title" class="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 id="onb-title" class="text-2xl font-semibold tracking-tight">Bienvenue sur CampusRide</h1>
        <p class="text-muted-foreground mt-1">Complétez votre profil pour commencer à voyager.</p>
      </div>
      <form [formGroup]="form" (ngSubmit)="submit()" class="grid gap-4 sm:grid-cols-2">
        <div class="grid content-start gap-1.5 sm:col-span-2">
          <label for="email" class="text-sm font-medium">Adresse e-mail</label>
          <input z-input id="email" name="email" type="email" autocomplete="email" readonly
            aria-describedby="email-hint email-err" formControlName="email" />
          <p id="email-hint" class="text-muted-foreground text-xs">Fournie par votre compte, non modifiable.</p>
          <app-field-error [control]="form.controls.email" id="email-err" />
        </div>
        <app-profile-fields [controls]="form.controls" />
        <div class="sm:col-span-2">
          <button z-button type="submit" [zLoading]="saving()" [zDisabled]="saving()">Créer mon profil</button>
        </div>
      </form>
    </section>
  `,
})
export class Onboarding {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly saving = signal(false);
  protected readonly form = this.fb.group({
    email: this.fb.control(this.session.email, [V.notBlank, Validators.email]),
    ...profileControls(this.fb),
  });

  constructor() {
    if (this.session.me()) this.router.navigate(['/trips'], { replaceUrl: true });
  }

  protected submit(): void {
    if (!submittable(this.form)) return;
    this.saving.set(true);
    // No password: this creates the USERS profile of the logged-in Keycloak account.
    const body: CreateUserRequest = clean(this.form.getRawValue());
    this.http.post<UserResponse>(`${API}/users`, body).subscribe({
      next: (me) => {
        this.session.me.set(me);
        this.router.navigate(['/trips']);
      },
      error: (e) => {
        this.saving.set(false);
        this.toaster.error(applyProblem(e, this.form));
      },
    });
  }
}
