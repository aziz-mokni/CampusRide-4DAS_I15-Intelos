import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ZardInputComponent } from '@/shared/components/input';
import { ZardTextareaComponent } from '@/shared/components/textarea';
import { FORM_HELPERS, V } from '../../core/forms';

// Backend: @NotBlank on names only. Lengths mirror the USERS columns (varchar 255, bio 1000):
// longer values would fail as a 500 instead of a 400.
export function profileControls(fb: NonNullableFormBuilder) {
  return {
    firstName: fb.control('', [V.notBlank, Validators.maxLength(255)]),
    lastName: fb.control('', [V.notBlank, Validators.maxLength(255)]),
    phone: fb.control('', [V.notBlank, Validators.pattern(/^\s*[2579]\d\s?\d{3}\s?\d{3}\s*$/)]),
    university: fb.control('', [V.notBlank, Validators.maxLength(255)]),
    photoUrl: fb.control('', [Validators.maxLength(255), Validators.pattern(/^https?:\/\/\S+$/i)]),
    bio: fb.control('', Validators.maxLength(1000)),
  };
}

/** Profile inputs, rendered inside the parent's <form>. `own` = the user's own data (autofill on). */
@Component({
  selector: 'app-profile-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ZardInputComponent, ZardTextareaComponent, FORM_HELPERS],
  host: { class: 'contents' },
  styles: `
    input, textarea { border-radius: 0.6rem; transition: border-color 0.15s, box-shadow 0.15s; }
    input:focus, textarea:focus { box-shadow: 0 0 0 3px rgb(37 99 235 / 0.18); }
    input[aria-invalid='true'], textarea[aria-invalid='true'] { border-color: #dc2626; background: rgb(220 38 38 / 0.04); }
  `,
  template: `
    @let f = controls();
    <div class="grid content-start gap-1.5">
      <label for="firstName" class="text-sm font-medium">Prénom <span aria-hidden="true">*</span></label>
      <input z-input id="firstName" name="firstName" required maxlength="255" [attr.autocomplete]="own() ? 'given-name' : 'off'"
        aria-describedby="firstName-err" [formControl]="f.firstName" />
      <app-field-error [control]="f.firstName" id="firstName-err" />
    </div>
    <div class="grid content-start gap-1.5">
      <label for="lastName" class="text-sm font-medium">Nom <span aria-hidden="true">*</span></label>
      <input z-input id="lastName" name="lastName" required maxlength="255" [attr.autocomplete]="own() ? 'family-name' : 'off'"
        aria-describedby="lastName-err" [formControl]="f.lastName" />
      <app-field-error [control]="f.lastName" id="lastName-err" />
    </div>
    <div class="grid content-start gap-1.5">
      <label for="phone" class="text-sm font-medium">Téléphone <span aria-hidden="true">*</span></label>
      <input z-input id="phone" name="phone" type="tel" inputmode="tel" required maxlength="10" placeholder="50 123 456" [attr.autocomplete]="own() ? 'tel' : 'off'"
        aria-describedby="phone-hint phone-err" [formControl]="f.phone" />
      <p id="phone-hint" class="text-muted-foreground text-xs">8 chiffres commençant par 2, 5, 7 ou 9.</p>
      <app-field-error [control]="f.phone" id="phone-err" />
    </div>
    <div class="grid content-start gap-1.5">
      <label for="university" class="text-sm font-medium">Université <span aria-hidden="true">*</span></label>
      <input z-input id="university" name="university" required maxlength="255" placeholder="ESPRIT" [attr.autocomplete]="own() ? 'organization' : 'off'"
        aria-describedby="university-err" [formControl]="f.university" />
      <app-field-error [control]="f.university" id="university-err" />
    </div>
    @if (own()) {
      <div class="grid content-start gap-1.5 sm:col-span-2">
        <label for="photoUrl" class="text-sm font-medium">Photo (adresse web)</label>
        <input z-input id="photoUrl" name="photoUrl" type="url" inputmode="url" maxlength="255" autocomplete="url"
          autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="https://…"
          aria-describedby="photoUrl-hint photoUrl-err" [formControl]="f.photoUrl" />
        <p id="photoUrl-hint" class="text-muted-foreground text-xs">Lien commençant par http:// ou https://.</p>
        <app-field-error [control]="f.photoUrl" id="photoUrl-err" />
      </div>
      <div class="grid content-start gap-1.5 sm:col-span-2">
        <label for="bio" class="text-sm font-medium">Bio</label>
        <textarea z-textarea id="bio" name="bio" rows="3" maxlength="1000" aria-describedby="bio-err" [formControl]="f.bio"></textarea>
        <app-field-error [control]="f.bio" id="bio-err" />
      </div>
    }
  `,
})
export class ProfileFields {
  readonly controls = input.required<ReturnType<typeof profileControls>>();
  readonly own = input(true);
}
