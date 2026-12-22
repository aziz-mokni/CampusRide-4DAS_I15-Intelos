import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';

import { API } from '../../core/api.models';

/**
 * A photo of a conversation. The endpoint needs the bearer token, which an <img src> can't send,
 * so the bytes are fetched through HttpClient and shown from an object URL.
 */
@Component({
  selector: 'app-chat-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (url()) {
      <a [href]="url()" target="_blank" rel="noopener noreferrer">
        <img [src]="url()" alt="Photo envoyée" class="max-h-72 max-w-full rounded-lg object-cover" />
      </a>
    } @else if (failed()) {
      <span class="text-xs italic opacity-75">Photo indisponible.</span>
    } @else {
      <span class="text-xs opacity-75">Chargement de la photo…</span>
    }
  `,
})
export class ChatImage {
  readonly conversationId = input.required<string>();
  readonly attachmentId = input.required<string>();

  private readonly http = inject(HttpClient);
  protected readonly url = signal('');
  protected readonly failed = signal(false);

  constructor() {
    effect((onCleanup) => {
      const path = `${API}/conversations/${this.conversationId()}/attachments/${this.attachmentId()}`;
      let objectUrl = '';
      this.url.set('');
      this.failed.set(false);
      const sub = this.http.get(path, { responseType: 'blob' }).subscribe({
        next: (blob) => {
          objectUrl = URL.createObjectURL(blob);
          this.url.set(objectUrl);
        },
        error: () => this.failed.set(true),
      });
      onCleanup(() => {
        sub.unsubscribe();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
    });
  }
}
