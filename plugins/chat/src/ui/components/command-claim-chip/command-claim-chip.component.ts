/**
 * @module harness-chat/ui/components/command-claim-chip/command-claim-chip.component
 * @description Claim chip shown in the composer draft while a leading-input
 * command (`/goal`, `/feedback`) is pending its arguments.
 * @summary Shows the claimed command token, its localized title and the input
 * hint; the remove button releases the claim and emits `remove`.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  DcfTooltipDirective,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { harnessCommandClaimChipTheme } from './theme';
import type { IHarnessCommandClaimChipTheme } from './theme';

/**
 * @description Composer claim chip of a leading-input command
 * @summary The host replaces the trigger token in the draft with this chip;
 * sending then dispatches the command line instead of a chat message.
 * @class DcfHarnessChatCommandClaimChipComponent
 * @category Agent
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-command-claim-chip',
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfIconComponent,
    DcfTranslatePipe,
    DcfTooltipDirective,
  ],
  templateUrl: './command-claim-chip.component.html',
  styleUrl: './command-claim-chip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatCommandClaimChipComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Registered command name, for example `goal`. */
  readonly command = input('');
  /** Localized command title, for example `Goal`. */
  readonly title = input('');
  /** `/<name>` token the chip replaces in the draft. */
  readonly token = input('');
  /** Input hint shown beside the token. */
  readonly hint = input('');
  /** Caller-provided classes appended to the root slot. */
  readonly className = input('');
  /** Per-instance identifier for the shared component contract. */
  readonly uid = input(
    `dcf-harness-command-claim-chip-${generateRandomValue()}`
  );
  /** Current locale model for the shared component contract. */
  readonly locale = model('');
  /** Refreshing model for the shared component contract. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Emits when the user releases the claim. */
  readonly remove = output<void>();

  /** Tailwind class slots of the component. */
  readonly theme: IHarnessCommandClaimChipTheme =
    harnessCommandClaimChipTheme;
  readonly elementClass = computed(
    () => `${this.theme.root} ${this.className()}`.trim()
  );
  /** Token label, defaulting to `/<command>`. */
  readonly tokenLabel = computed(
    () => this.token() || `/${this.command()}`.trim()
  );
  /** Name the chip quotes in the remove button accessible name. */
  readonly removeLabelName = computed(
    () => this.title() || this.tokenLabel()
  );

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          dark
        )
      );
    });
  }

  /** Emits the claim removal request. */
  handleRemove(): void {
    this.remove.emit();
  }
}
