/**
 * @module harness-prompt-studio/ui/components/preview
 * @description Preview dialog of Prompt Studio: the SHA-256 hash and the composed system and
 * user text, each with a copy control.
 * @summary Composes with the shared `composePrompt`, the same function Generate uses on the
 * server, so both report the same composed text and hash for the same prompt. The hash is the
 * SHA-256 of the JSON of `sent`.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessChatCodeBlockComponent, DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import type { PromptStudioPromptView } from "../../../shared/contracts";
import { composePrompt, versionsFromTexts } from "../../../shared/compose";
import { DcfHarnessPromptStudioFingerprintComponent } from "../fingerprint/fingerprint.component";
import { harnessPromptStudioPreviewTheme, type IHarnessPromptStudioPreviewTheme } from "./theme";

/**
 * @description Preview dialog (`ngx-decaf-harness-prompt-studio-preview`)
 * @class DcfHarnessPromptStudioPreviewComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-preview",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessChatCodeBlockComponent,
    DcfHarnessModalComponent,
    DcfHarnessPromptStudioFingerprintComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./preview.component.html",
  styleUrl: "./preview.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioPreviewComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioPreviewTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioPreviewTheme>(() =>
    mergeTheme<IHarnessPromptStudioPreviewTheme>(harnessPromptStudioPreviewTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-preview-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the dialog is open. */
  readonly open = model(false);
  /** The prompt shown: messages and variables of the draft. */
  readonly prompt = input<PromptStudioPromptView | null>(null);
  /** Draft texts by variant id. */
  readonly texts = input<Record<string, string>>({});
  /** Project variables of the prompt's project. */
  readonly projectVariables = input<Record<string, string>>({});

  /** Emitted when a composed text or the hash was copied. */
  readonly copyEvent = output<string>();

  /** Composed prompt of the draft, or `null` while no prompt is shown. */
  readonly composed = computed(() => {
    const prompt = this.prompt();
    if (!prompt) return null;
    return composePrompt(
      { messages: prompt.messages ?? [], variables: prompt.variables ?? {} },
      versionsFromTexts(this.texts(), prompt.versions ?? {}),
      this.projectVariables()
    );
  });

  /** SHA-256 hash of the composed `sent` JSON. */
  readonly hash = computed(() => this.composed()?.hash ?? "");

  /** Composed system text. */
  readonly systemText = computed(
    () => this.composed()?.sent.find((message) => message.role === "system")?.text ?? ""
  );

  /** Composed user text. */
  readonly userText = computed(
    () => this.composed()?.sent.find((message) => message.role === "user")?.text ?? ""
  );

  /** Copies a text and reports it. */
  protected copy(what: "hash" | "system" | "user"): void {
    const value =
      what === "hash" ? this.hash() : what === "system" ? this.systemText() : this.userText();
    try {
      void navigator.clipboard?.writeText(value).catch(() => undefined);
    } catch {
      // A browser without the clipboard API keeps the text on screen.
    }
    this.copyEvent.emit(what);
  }
}
