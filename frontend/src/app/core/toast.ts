import { ChangeDetectionStrategy, Component, ElementRef, Injectable, effect, inject, signal, viewChild } from '@angular/core';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'error';
}

@Injectable({ providedIn: 'root' })
export class Toaster {
  readonly toasts = signal<Toast[]>([]);
  /** Fallback live-region text for browsers without document.ariaNotify(). */
  readonly announcement = signal('');
  private seq = 0;

  show(text: string, kind: Toast['kind'] = 'info', ttlMs = 6000): void {
    const t = { id: ++this.seq, text, kind };
    this.toasts.update((l) => [...l, t]);
    const doc = document as Document & { ariaNotify?: (s: string) => void };
    if (doc.ariaNotify) doc.ariaNotify(text);
    else this.announcement.set(text);
    // ponytail: fixed ttl; pause-on-focus is handled by the close button staying reachable.
    if (ttlMs) setTimeout(() => this.dismiss(t.id), ttlMs);
  }
  success = (text: string) => this.show(text, 'success');
  error = (text: string) => this.show(text, 'error', 10000);

  dismiss(id: number): void {
    this.toasts.update((l) => l.filter((t) => t.id !== id));
  }
}

const supportsPopover = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

/** Single toast container, mounted once in the shell. popover="manual" keeps it in the top layer;
 *  without Popover support the attribute is ignored and the fixed-position region still works. */
@Component({
  selector: 'app-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="sr-only">Annonces vocales</p>
    <div class="sr-only" aria-live="polite">{{ toaster.announcement() }}</div>
    <div
      #region
      popover="manual"
      role="region"
      aria-label="Annonces"
      class="toast-region fixed inset-auto right-4 bottom-4 m-0 flex max-w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 border-0 bg-transparent p-0"
    >
      @for (t of toaster.toasts(); track t.id) {
        <div
          class="toast bg-card text-card-foreground flex items-start gap-3 rounded-lg border p-3 shadow-lg"
          [class.border-destructive]="t.kind === 'error'"
          [class.border-emerald-500]="t.kind === 'success'"
        >
          <p class="flex-1 text-sm break-words">{{ t.text }}</p>
          <button type="button" class="text-muted-foreground hover:text-foreground text-sm" (click)="close(t.id)">
            Fermer
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .toast {
      transition: opacity 0.2s, translate 0.2s;
      @starting-style { opacity: 0; translate: 0 0.5rem; }
    }
    @media (prefers-reduced-motion: reduce) { .toast { transition: none; } }
  `,
})
export class ToastsComponent {
  protected readonly toaster = inject(Toaster);
  private readonly region = viewChild.required<ElementRef<HTMLElement>>('region');

  constructor() {
    effect(() => {
      const el = this.region().nativeElement;
      const any = this.toaster.toasts().length > 0;
      if (!supportsPopover) return;
      if (any && !el.matches(':popover-open')) el.showPopover();
      if (!any && el.matches(':popover-open')) el.hidePopover();
    });
  }

  protected close(id: number): void {
    const region = this.region().nativeElement;
    const hadFocus = region.contains(document.activeElement);
    this.toaster.dismiss(id);
    // Keep keyboard users in the stack: focus the next close button if focus was inside.
    if (hadFocus) queueMicrotask(() => region.querySelector<HTMLButtonElement>('button')?.focus());
  }
}
