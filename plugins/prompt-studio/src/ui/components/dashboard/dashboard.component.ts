/**
 * @module harness-prompt-studio/ui/components/dashboard
 * @description Project dashboard of Prompt Studio: totals, completions by model and by provider
 * as two bar charts with legends, input and output tokens and spend per local day for the last
 * 30 days, and the empty project view with "New Prompt" and "Import Project".
 * @summary Loads `GET /prompt-studio/projects/:projectId/dashboard` through the transport and
 * redraws when the project changes; the workspace bumps `revision` after an import or another
 * change. Currencies are never added: every currency has its own amount and its own day series.
 * The empty view imports a project file under the rules of the project panel.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
import {
  DcfApexBarChartComponent,
  DcfApexLineChartComponent,
  type BarChartConfig,
  type LineChartConfig,
} from "@decaf-ts/for-angular/charts";
import { TranslateService } from "@ngx-translate/core";
import type { PromptStudioDashboardView, PromptStudioImportNotice } from "../../../shared/contracts";
import { promptStudioErrorMessage } from "../../helpers/error";
import { formatPromptStudioMoney, promptStudioDate } from "../../helpers/format";
import { promptStudioLanguage } from "../../helpers/language";
import {
  openPromptStudioProjectPicker,
  promptStudioImportNoticeText,
  promptStudioImportProjectFile,
  type IPromptStudioImportOutcome,
} from "../../helpers/project-import";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  harnessPromptStudioDashboardTheme,
  type IHarnessPromptStudioDashboardTheme,
} from "./theme";

/**
 * @description Project dashboard (`ngx-decaf-harness-prompt-studio-dashboard`)
 * @class DcfHarnessPromptStudioDashboardComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-dashboard",
  standalone: true,
  imports: [
    CommonModule,
    DcfApexBarChartComponent,
    DcfApexLineChartComponent,
    DcfButtonComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./dashboard.component.html",
  styleUrl: "./dashboard.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioDashboardComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioDashboardTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioDashboardTheme>(() =>
    mergeTheme<IHarnessPromptStudioDashboardTheme>(harnessPromptStudioDashboardTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-dashboard-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Project whose dashboard is shown. */
  readonly projectId = input("");
  /** Whether the project holds at least one prompt; without one the empty view is drawn. */
  readonly hasPrompts = input(false);
  /** Bumped by the workspace after an import or another change, to reload the sums. */
  readonly revision = input(0);

  /** Emitted when New Prompt is pressed. */
  readonly newPromptEvent = output<void>();
  /** Emitted after a project file was imported, so the owner reloads the project lists. */
  readonly changedEvent = output<IPromptStudioImportOutcome>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = promptStudioLanguage(this.translate, this.destroyRef);

  /** Dashboard answer of the project. */
  protected readonly view = signal<PromptStudioDashboardView | null>(null);
  /** Whether the dashboard is being read. */
  protected readonly loading = signal(false);
  /** Why the dashboard could not be read. */
  protected readonly error = signal<string | null>(null);
  /** Whether an import is in flight. */
  protected readonly importBusy = signal(false);
  /** Refusal of the last import. */
  protected readonly importError = signal<string | null>(null);
  /** Result of the last import shown in the empty view. */
  protected readonly importOutcome = signal<IPromptStudioImportOutcome | null>(null);

  private loadSeq = 0;

  /** Bar chart configuration of the grouped counts. */
  protected readonly countChartConfig: Partial<BarChartConfig> = {
    xField: "label",
    yField: "count",
    legend: false,
  };
  /** Line chart configuration of the daily tokens. */
  protected readonly tokensChartConfig: Partial<LineChartConfig> = {
    xField: "label",
    yField: "tokens",
    seriesField: "series",
    legend: true,
  };
  /** Line chart configuration of the daily spend of one currency. */
  protected readonly spendChartConfig: Partial<LineChartConfig> = {
    xField: "label",
    yField: "cost",
    legend: false,
  };

  /** Completions grouped by model, for the chart and its legend. */
  protected readonly models = computed(() => this.view()?.models ?? []);
  /** Completions grouped by provider, for the chart and its legend. */
  protected readonly providers = computed(() => this.view()?.providers ?? []);
  /** Data points of the completions by model chart. */
  protected readonly modelChartData = computed(() =>
    this.models().map((group) => ({ label: group.model, count: group.count }))
  );
  /** Data points of the completions by provider chart. */
  protected readonly providerChartData = computed(() =>
    this.providers().map((group) => ({ label: group.provider, count: group.count }))
  );
  /** Labels of the input and output token series, in the active language. */
  protected readonly tokenSeriesLabels = computed(() => {
    this.language();
    return {
      input: this.translate.instant("harness.promptStudio.dashboard.inputTokensSeries"),
      output: this.translate.instant("harness.promptStudio.dashboard.outputTokensSeries"),
    };
  });
  /** Data points of the daily tokens chart: two series for each local day. */
  protected readonly tokensChartData = computed(() => {
    const labels = this.tokenSeriesLabels();
    const days = this.view()?.days ?? [];
    return days.flatMap((day) => [
      { label: day.day, series: labels.input, tokens: day.inputTokens },
      { label: day.day, series: labels.output, tokens: day.outputTokens },
    ]);
  });
  /** One daily spend chart per currency. */
  protected readonly spendCharts = computed(() =>
    (this.view()?.spendSeries ?? []).map((series) => ({
      currency: series.currency,
      data: series.points.map((point) => ({ label: point.day, cost: point.cost })),
    }))
  );
  /** Total spend amounts, one per currency. */
  protected readonly spendAmounts = computed(() => this.view()?.totals.spend ?? []);
  /** Formatted time of the latest completion, or an empty string when there is none. */
  protected readonly latestText = computed(() => {
    const latest = this.view()?.latest;
    return latest === null || latest === undefined ? "" : promptStudioDate(latest, this.language());
  });

  constructor() {
    effect(() => {
      const projectId = this.projectId();
      this.revision();
      this.hasPrompts();
      if (!projectId) {
        untracked(() => {
          this.view.set(null);
          this.error.set(null);
        });
        return;
      }
      untracked(() => void this.load(projectId));
    });
  }

  /** Reads the dashboard of one project, dropping a late answer of another project. */
  private async load(projectId: string): Promise<void> {
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const view = await this.transport.dashboard(projectId);
      if (seq === this.loadSeq && this.projectId() === projectId) this.view.set(view ?? null);
    } catch (failure) {
      if (seq === this.loadSeq && this.projectId() === projectId) {
        this.error.set(
          promptStudioErrorMessage(failure, this.translate.instant("harness.promptStudio.error"))
        );
      }
    } finally {
      if (seq === this.loadSeq) this.loading.set(false);
    }
  }

  /** Formats an amount in its currency. */
  protected money(amount: number, currency: string): string {
    return formatPromptStudioMoney(amount, currency, this.language());
  }

  /** Formats a whole number in the active language. */
  protected number(value: number): string {
    try {
      return new Intl.NumberFormat(this.language() || undefined).format(value);
    } catch {
      return String(value);
    }
  }

  /** Opens the browser file picker for a project file. */
  protected openImport(): void {
    if (this.importBusy()) return;
    openPromptStudioProjectPicker((file) => void this.importFile(file));
  }

  /** Translated line of one import notice. */
  protected noticeText(notice: PromptStudioImportNotice): string {
    return promptStudioImportNoticeText(this.translate, notice);
  }

  /** Imports one picked project file and reports its counts. */
  protected async importFile(file: File): Promise<void> {
    const projectId = this.projectId();
    if (!projectId || this.importBusy()) return;
    this.importError.set(null);
    this.importBusy.set(true);
    try {
      const outcome = await promptStudioImportProjectFile(
        this.transport,
        projectId,
        file,
        this.translate.instant("harness.promptStudio.importProject.invalidJson")
      );
      this.importOutcome.set(outcome);
      this.changedEvent.emit(outcome);
    } catch (failure) {
      this.importError.set(
        promptStudioErrorMessage(
          failure,
          this.translate.instant("harness.promptStudio.importProject.error")
        )
      );
    } finally {
      this.importBusy.set(false);
    }
  }
}
