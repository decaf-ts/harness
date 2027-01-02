/**
 * @module harness-prompt-studio/ui/components/export-prompt
 * @description Export prompt dialog of Prompt Studio: asks how variables are displayed (Value or
 * Name) and offers txt, csv, xlsx and json; submitting downloads the prompt file.
 * @summary The dialog owns the `GET /prompt-studio/prompts/:id/export` request through
 * `transport.exportPrompt(id, { format, variables })` and saves the answered file. It is opened
 * from Preview and from the completions actions of the workspace.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioPromptExportFormat,
  PromptStudioVariablesMode,
} from "../../../shared/contracts";
import { promptStudioDownloadFile } from "../../helpers/download";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  harnessPromptStudioExportPromptTheme,
  type IHarnessPromptStudioExportPromptTheme,
} from "./theme";

/** Formats offered for a prompt export. */
export const PROMPT_STUDIO_PROMPT_EXPORT_FORMATS: readonly PromptStudioPromptExportFormat[] = [
  "txt",
  "csv",
  "xlsx",
  "json",
];

/** Ways to display the variables of a prompt export. */
export const PROMPT_STUDIO_VARIABLES_MODES: readonly PromptStudioVariablesMode[] = [
  "value",
  "name",
];

/**
 * @description Export prompt dialog (`ngx-decaf-harness-prompt-studio-export-prompt`)
 * @class DcfHarnessPromptStudioExportPromptComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-export-prompt",
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfHarnessModalComponent, DcfTranslatePipe],
  templateUrl: "./export-prompt.component.html",
  styleUrl: "./export-prompt.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioExportPromptComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioExportPromptTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioExportPromptTheme>(() =>
    mergeTheme<IHarnessPromptStudioExportPromptTheme>(
      harnessPromptStudioExportPromptTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-export-prompt-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the dialog is open. */
  readonly open = model(false);
  /** Prompt exported. */
  readonly promptId = input("");
  /** Emitted after the file was downloaded with the chosen options. */
  readonly exportedEvent = output<{
    format: PromptStudioPromptExportFormat;
    variables: PromptStudioVariablesMode;
  }>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);

  /** Chosen format. */
  protected readonly format = signal<PromptStudioPromptExportFormat>("txt");
  /** Chosen way to display variables. */
  protected readonly variables = signal<PromptStudioVariablesMode>("value");
  /** Whether the export request is in flight. */
  protected readonly busy = signal(false);
  /** Refusal of the export request. */
  protected readonly error = signal<string | null>(null);
  protected readonly formats = PROMPT_STUDIO_PROMPT_EXPORT_FORMATS;
  protected readonly variableModes = PROMPT_STUDIO_VARIABLES_MODES;

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.error.set(null));
    });
  }

  /** Chooses the export format. */
  protected setFormat(format: PromptStudioPromptExportFormat): void {
    this.format.set(format);
  }

  /** Chooses how variables are displayed. */
  protected setVariables(mode: PromptStudioVariablesMode): void {
    this.variables.set(mode);
  }

  /** Translation key of a variables mode label. */
  protected variablesModeKey(mode: PromptStudioVariablesMode): string {
    return `harness.promptStudio.exportPrompt.variables.${mode}`;
  }

  /** Sends the export request and downloads the answered file. */
  protected async submit(): Promise<void> {
    const id = this.promptId();
    if (!id || this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      const options = { format: this.format(), variables: this.variables() };
      const file = await this.transport.exportPrompt(id, options);
      promptStudioDownloadFile(file);
      this.exportedEvent.emit(options);
      this.open.set(false);
    } catch (failure) {
      this.error.set(
        promptStudioErrorMessage(failure, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }
}
