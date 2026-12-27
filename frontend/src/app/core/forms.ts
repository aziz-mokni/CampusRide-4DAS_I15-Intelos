import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, Directive, inject, input } from '@angular/core';
import { AbstractControl, FormGroup, NgControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';

/**
 * Client-side mirrors of the backend bean-validation rules. Every form must validate with these
 * and call `submittable(form)` before sending anything to the gateway.
 */
export const V = {
  /** @NotBlank: rejects '', null and whitespace-only. */
  notBlank: ((c: AbstractControl) =>
    typeof c.value === 'string' ? (c.value.trim() ? null : { required: true }) : c.value == null ? { required: true } : null) as ValidatorFn,

  /** Place names: no HTML, same rule as trip-service. */
  noHtml: Validators.pattern(/^[^<>]*$/),

  /** 8 to 20 digits, spaces and the usual separators, with an optional leading +. */
  phone: Validators.pattern(/^\+?[\d\s().-]{8,20}$/),

  /** @Future on an <input type="datetime-local"> value. */
  future: ((c: AbstractControl) =>
    !c.value || new Date(c.value).getTime() > Date.now() ? null : { future: true }) as ValidatorFn,

  /** Group validator: field `a` must differ from field `b` (error set on `b`). */
  differ(a: string, b: string): ValidatorFn {
    return (g: AbstractControl) => {
      const cb = g.get(b);
      const same = !!g.get(a)?.value && g.get(a)?.value === cb?.value;
      const errs = { ...(cb?.errors ?? {}) };
      if (same) errs['differ'] = true;
      else delete errs['differ'];
      cb?.setErrors(Object.keys(errs).length ? errs : null, { emitEvent: false });
      return null;
    };
  },
};

const MESSAGES: Record<string, (e: any) => string> = {
  required: () => 'Ce champ est obligatoire.',
  email: () => 'Adresse e-mail invalide.',
  minlength: (e) => `Au moins ${e.requiredLength} caractères.`,
  maxlength: (e) => `Au plus ${e.requiredLength} caractères.`,
  min: (e) => `La valeur minimale est ${e.min}.`,
  max: (e) => `La valeur maximale est ${e.max}.`,
  pattern: () => 'Format invalide.',
  future: () => 'La date doit être dans le futur.',
  differ: () => 'Doit être différent du départ.',
  server: (e) => String(e),
};

export function errorText(errors: ValidationErrors | null | undefined): string {
  if (!errors) return '';
  const [key, val] = Object.entries(errors)[0];
  return (MESSAGES[key] ?? (() => 'Valeur invalide.'))(val);
}

/** Marks everything touched (so errors show) and returns true only when valid. Call before every submit. */
export function submittable(form: AbstractControl): boolean {
  form.markAllAsTouched();
  form.updateValueAndValidity();
  return form.valid;
}

/** Trims string values and drops empty optional strings, so '' never reaches the backend. */
export function clean<T extends object>(value: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    const t = typeof v === 'string' ? v.trim() : v;
    if (t !== '' && t !== null && t !== undefined) out[k] = t;
  }
  return out as T;
}

/**
 * Turns any gateway/service error into a user message and, when the service reported field
 * errors, sets `{ server: msg }` on the matching controls. Handles the three ProblemDetail
 * dialects (user-auth "f : msg, ...", trip/notif/meeting "f msg; ...", reputation `errors{}`),
 * booking's default Spring error JSON, empty 401/403 bodies and the gateway's degraded 503.
 */
export function applyProblem(err: unknown, form?: FormGroup): string {
  if (!(err instanceof HttpErrorResponse)) return 'Erreur inattendue.';
  if (err.status === 0) return 'Serveur injoignable. Vérifiez votre connexion.';
  const body = err.error && typeof err.error === 'object' ? err.error : {};
  if (err.status === 401) return 'Session expirée, veuillez vous reconnecter.';
  if (err.status === 403 && !body.detail) return "Vous n'avez pas les droits pour cette action.";
  if (body.degraded) return 'Service temporairement indisponible, réessayez dans un instant.';

  const fields: Record<string, string> = { ...(body.errors && !Array.isArray(body.errors) ? body.errors : {}) };
  if (Array.isArray(body.errors)) for (const e of body.errors) if (e.field) fields[e.field] = e.defaultMessage;
  if (err.status === 400 && typeof body.detail === 'string' && !Object.keys(fields).length) {
    for (const part of body.detail.split(/[;,]\s*/)) {
      const m = part.match(/^(\w+)\s*:?\s+(.+)$/);
      if (m && form?.get(m[1])) fields[m[1]] = m[2];
    }
  }
  if (form) for (const [f, msg] of Object.entries(fields)) form.get(f)?.setErrors({ server: msg });
  if (Object.keys(fields).length) return 'Certains champs sont invalides.';
  return body.detail || body.message || body.title || `Erreur ${err.status}.`;
}

/** Puts aria-invalid on every reactive-form control once the user has interacted with it
 *  (touched), mirroring the visual :user-invalid timing. */
@Directive({
  selector: 'input[formControlName], textarea[formControlName], select[formControlName], input[formControl], textarea[formControl], select[formControl]',
  host: { '[attr.aria-invalid]': 'invalid()' },
})
export class AriaInvalidDirective {
  private readonly ctrl = inject(NgControl, { self: true });
  protected invalid(): 'true' | null {
    return this.ctrl.invalid && this.ctrl.touched ? 'true' : null;
  }
}

/** `<app-field-error [control]="f.controls.x" id="x-error" />`; point the input's aria-describedby at the id. */
@Component({
  selector: 'app-field-error',
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'block text-destructive text-sm empty:hidden' },
  template: `@if (control().touched && control().invalid) { {{ text() }} }`,
})
export class FieldErrorComponent {
  readonly control = input.required<AbstractControl>();
  protected text = () => errorText(this.control().errors);
}

export const FORM_HELPERS = [AriaInvalidDirective, FieldErrorComponent] as const;
