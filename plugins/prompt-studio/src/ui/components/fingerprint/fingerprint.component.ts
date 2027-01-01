/**
 * @module harness-prompt-studio/ui/components/fingerprint
 * @description Fingerprint line of Prompt Studio: the SHA-256 hash of the composed prompt.
 * @summary Shown in the Preview dialog beside the composed messages; plain text and the hash in
 * the monospace font.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from "@angular/core";
import {
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  harnessPromptStudioFingerprintTheme,
  type IHarnessPromptStudioFingerprintTheme,
} from "./theme";

/**
 * @description Fingerprint line (`ngx-decaf-harness-prompt-studio-fingerprint`)
 * @class DcfHarnessPromptStudioFingerprintComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-fingerprint",
  standalone: true,
  imports: [CommonModule, DcfTranslatePipe],
  templateUrl: "./fingerprint.component.html",
  styleUrl: "./fingerprint.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioFingerprintComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioFingerprintTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioFingerprintTheme>(() =>
    mergeTheme<IHarnessPromptStudioFingerprintTheme>(harnessPromptStudioFingerprintTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-fingerprint-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** SHA-256 hash of the composed prompt. */
  readonly hash = input("");

  /** Label of the line. */
  protected readonly label = "harness.promptStudio.preview.hash";
}
