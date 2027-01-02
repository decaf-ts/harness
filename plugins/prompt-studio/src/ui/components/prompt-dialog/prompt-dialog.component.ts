/**
 * @module harness-prompt-studio/ui/components/prompt-dialog
 * @description Completion prompt dialog: hash, frozen system and user text, output, output
 * character and word counts, and the input and output tokens.
 * @summary Every text has a copy control that puts that text on the clipboard. The dialog reads
 * only the frozen fields of the completion, so it shows the same texts after the prompt, a block
 * or a dataset item changes or is deleted.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfHarnessChatCodeBlockComponent,
  DcfHarnessModalComponent,
} from "@decaf-ts/harness-core/ui/common";
import type { PromptStudioCompletionView } from "../../../shared/contracts";
import {
  harnessPromptStudioPromptDialogTheme,
  type IHarnessPromptStudioPromptDialogTheme,
} from "./theme";

/**
 * @description Completion prompt dialog (`ngx-decaf-harness-prompt-studio-prompt-dialog`)
 * @class DcfHarnessPromptStudioPromptDialogComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-prompt-dialog",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessChatCodeBlockComponent,
    DcfHarnessModalComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
  ],
  templateUrl: "./prompt-dialog.component.html",
  styleUrl: "./prompt-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioPromptDialogComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioPromptDialogTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioPromptDialogTheme>(() =>
    mergeTheme<IHarnessPromptStudioPromptDialogTheme>(harnessPromptStudioPromptDialogTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-prompt-dialog-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the dialog is open. */
  readonly open = model(false);
  /** Completion whose frozen prompt is shown. */
  readonly completion = input<PromptStudioCompletionView | null>(null);

  /** Emitted with the completion id when Export is pressed. */
  readonly exportEvent = output<string>();

  private readonly translate = inject(TranslateService);

  /** Frozen system text of the completion. */
  protected readonly systemText = computed<string>(
    () => this.completion()?.sent?.find((message) => message.role === "system")?.text ?? ""
  );

  /** Frozen user text of the completion. */
  protected readonly userText = computed<string>(
    () => this.completion()?.sent?.find((message) => message.role === "user")?.text ?? ""
  );

  /** Stored output of the completion. */
  protected readonly outputText = computed<string>(() => this.completion()?.output ?? "");

  /** Characters of the output. */
  protected readonly outputChars = computed<number>(() => this.outputText().length);

  /** Words of the output (blank runs do not count). */
  protected readonly outputWords = computed<number>(() => {
    const trimmed = this.outputText().trim();
    return trimmed.length ? trimmed.split(/\s+/).length : 0;
  });

  /** Input tokens of the completion, or `null` when no usage was stored. */
  protected readonly inputTokens = computed<number | null>(() => {
    const usage = this.completion()?.usage;
    return usage && typeof usage.inputTokens === "number" ? usage.inputTokens : null;
  });

  /** Output tokens of the completion, or `null` when no usage was stored. */
  protected readonly outputTokens = computed<number | null>(() => {
    const usage = this.completion()?.usage;
    return usage && typeof usage.outputTokens === "number" ? usage.outputTokens : null;
  });

  /** Copies a text on the clipboard. */
  protected copy(text: string): void {
    try {
      void navigator.clipboard?.writeText(text).catch(() => undefined);
    } catch {
      // A browser without the clipboard API still leaves the text on screen.
    }
  }

  /** Accessible label of a copy control. */
  protected copyLabel(key: string): string {
    return this.translate.instant(key);
  }
}
