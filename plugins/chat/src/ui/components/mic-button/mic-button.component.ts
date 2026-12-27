/**
 * @module harness-chat/ui/components/mic-button/mic-button.component
 * @description Composer microphone button, disabled until an audio capture API exists.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  output,
} from '@angular/core';
import { DcfButtonComponent, DcfIconComponent, DcfTooltipDirective, DcfTranslatePipe, Dynamic, generateRandomValue, mergeTheme } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { chatMicButtonTheme } from './theme';
import type { IChatMicButtonTheme } from './theme';

/** Microphone button of the chat composer; disabled by default. */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-mic-button',
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfIconComponent, DcfTooltipDirective, DcfTranslatePipe],
  templateUrl: './mic-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatMicButtonComponent implements IDecafComponent {
  /** Whether the microphone is disabled; disabled buttons stay focusable for the tooltip. */
  readonly disabled = input(true);
  /** Recording state reflected through `aria-pressed`. */
  readonly recording = input(false);
  /**
   * Raw accessible name and tooltip, already translated, in place of the translated
   * disabled-microphone key; empty keeps today's text. A stateful host (the voice plugin) sets
   * it per phase, with the failure reason when there is one.
   */
  readonly label = input('');
  readonly uid = input(`dcf-chat-mic-button-${generateRandomValue()}`);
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

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    // Library gap: ngx-decaf-button has no `ariaDisabled` input, and its `disabled` input would
    // take the button out of the tab order, hiding the tooltip from keyboard users.
    afterRenderEffect(() => {
      const disabled = this.disabled();
      const button = host.nativeElement.querySelector('button');
      if (disabled) button?.setAttribute('aria-disabled', 'true');
      else button?.removeAttribute('aria-disabled');
    });
  }

  /** Emits `toggleEvent` only while enabled; disabled clicks are swallowed. */
  handleClick(event: Event): void {
    if (this.disabled()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    this.toggleEvent.emit();
  }
}
