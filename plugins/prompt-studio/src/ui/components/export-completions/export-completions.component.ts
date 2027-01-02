/**
 * @module harness-prompt-studio/ui/components/export-completions
 * @description Export completions dialog of Prompt Studio: the filters switch, the include
 * columns and csv, xlsx and json; it exports the selected completions or one completion when
 * `completionId` is given.
 * @summary "Apply search and filters" is offered only when search or a filter is active; without
 * one the dialog says no search or filter is active and disables it. Submitting calls
 * `transport.exportCompletions(promptId, query)` with the chosen flags and downloads the answered
 * file.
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
  DcfCheckboxComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioCompletionFilters,
  PromptStudioCompletionsExportQuery,
  PromptStudioTableFormat,
} from "../../../shared/contracts";
import { promptStudioDownloadFile } from "../../helpers/download";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  harnessPromptStudioExportCompletionsTheme,
  type IHarnessPromptStudioExportCompletionsTheme,
} from "./theme";

/** Formats offered for a completions export. */
export const PROMPT_STUDIO_TABLE_FORMATS: readonly PromptStudioTableFormat[] = [
  "csv",
  "xlsx",
  "json",
];

/**
 * @description Export completions dialog (`ngx-decaf-harness-prompt-studio-export-completions`)
 * @class DcfHarnessPromptStudioExportCompletionsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-export-completions",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessModalComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./export-completions.component.html",
  styleUrl: "./export-completions.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioExportCompletionsComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioExportCompletionsTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioExportCompletionsTheme>(() =>
    mergeTheme<IHarnessPromptStudioExportCompletionsTheme>(
      harnessPromptStudioExportCompletionsTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-export-completions-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the dialog is open. */
  readonly open = model(false);
  /** Prompt whose completions are exported. */
  readonly promptId = input("");
  /** Active search and filters of the completions list; absent when none is active. */
  readonly filters = input<PromptStudioCompletionFilters | undefined>(undefined);
  /** One completion to export instead of the filtered list. */
  readonly completionId = input<string | null>(null);
  /** Emitted after the file was downloaded with the chosen query. */
  readonly exportedEvent = output<PromptStudioCompletionsExportQuery>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);

  /** Chosen format. */
  protected readonly format = signal<PromptStudioTableFormat>("csv");
  /** Whether the active search and filters are applied. */
  protected readonly applyFilters = signal(false);
  /** Whether the completion info columns are included. */
  protected readonly includeInfo = signal(false);
  /** Whether the rating column is included. */
  protected readonly includeRatings = signal(false);
  /** Whether the frozen model settings column is included. */
  protected readonly includeSettings = signal(false);
  /** Whether the frozen sent prompt columns are included. */
  protected readonly includePrompts = signal(false);
  /** Whether the export request is in flight. */
  protected readonly busy = signal(false);
  /** Refusal of the export request. */
  protected readonly error = signal<string | null>(null);
  protected readonly formats = PROMPT_STUDIO_TABLE_FORMATS;

  /** Whether any search or filter is active in the list. */
  protected readonly hasActiveFilters = computed<boolean>(() => {
    const filters = this.filters();
    if (!filters) return false;
    return (
      (filters.rating?.length ?? 0) > 0 ||
      !!filters.search?.trim() ||
      !!filters.ref?.trim() ||
      filters.archived === true
    );
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.error.set(null);
        this.applyFilters.set(false);
      });
    });
  }

  /** Chooses the export format. */
  protected setFormat(format: PromptStudioTableFormat): void {
    this.format.set(format);
  }

  /** Sends the export request with the chosen flags and downloads the answered file. */
  protected async submit(): Promise<void> {
    const promptId = this.promptId();
    if (!promptId || this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      const filters = this.filters();
      const applyFilters = this.applyFilters() && this.hasActiveFilters();
      const completionId = this.completionId();
      const query: PromptStudioCompletionsExportQuery = {
        format: this.format(),
        applyFilters,
        includeInfo: this.includeInfo(),
        includeRatings: this.includeRatings(),
        includeSettings: this.includeSettings(),
        includePrompts: this.includePrompts(),
        ...(applyFilters && filters ? { filters: { ...filters } } : {}),
        ...(completionId ? { completionId } : {}),
      };
      const file = await this.transport.exportCompletions(promptId, query);
      promptStudioDownloadFile(file);
      this.exportedEvent.emit(query);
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
