/**
 * @module agent/components/chat-mic-button
 * @description Composer microphone button, disabled until an audio capture API exists.
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { DcfTranslatePipe, Dynamic, mergeTheme } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { chatMicButtonTheme } from './theme';
import type { IChatMicButtonTheme } from './theme';

/** Microphone button of the chat composer; disabled by default. */
@Dynamic()
@Component({
  selector: 'ngx-decaf-chat-mic-button',
  standalone: true,
  imports: [CommonModule, DcfTranslatePipe],
  templateUrl: './chat-mic-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfChatMicButtonComponent implements IDecafComponent {
  /** Whether the microphone is disabled; disabled buttons stay focusable for the tooltip. */
  readonly disabled = input(true);
  /** Recording state reflected through `aria-pressed`. */
  readonly recording = input(false);
  readonly uid = input('dcf-chat-mic-button');
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  readonly theme = input<Partial<IChatMicButtonTheme>>();
  /** Emitted on activation while enabled. */
  readonly toggleEvent = output<void>();

  protected readonly resolvedTheme = computed<IChatMicButtonTheme>(() =>
    mergeTheme<IChatMicButtonTheme>(chatMicButtonTheme, this.theme())
  );
  protected readonly buttonClass = computed(() =>
    `${this.resolvedTheme().button} ${this.disabled() ? this.resolvedTheme().disabled : this.resolvedTheme().enabled}`.trim()
  );

  /** Emits `toggleEvent` only while enabled; disabled clicks are swallowed. */
  handleClick(event: MouseEvent): void {
    if (this.disabled()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    this.toggleEvent.emit();
  }
}
