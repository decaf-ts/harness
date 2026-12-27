import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type { IHarnessEvalsTheme } from "./theme";
import { harnessEvalsTheme } from "./theme";
import type { EvalRunView, EvalSuiteView } from "@decaf-ts/harness-core/ui/common";

type EvalTab =
  "overview" | "cases" | "runs" | "datasets" | "graders" | "settings";

let nextEvalsId = 0;

function pct(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

function relative(timestamp: number | undefined): string {
  if (!timestamp) return "—";
  const delta = Date.now() - timestamp;
  const minutes = Math.round(delta / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return `${days}d`;
}

/**
 * @description Evals management page (`ngx-decaf-harness-evals-page`).
 * @summary Two-pane eval suites surface: a searchable suite list (pass-rate
 * badges, target kind, last-run age) and a tabbed suite detail with headline
 * tiles, the suite definition (target, model, frozen dataset, graders,
 * regression gate, schedule) and the recent run table. Renders through an
 * external template and the {@link harnessEvalsTheme} slots; native controls use
 * the library components and the rich definition/run tables stay native with
 * scoped headers. Purely presentational; the host supplies suites, the selected
 * suite and its runs, and reacts to the emitted intents. When the host sets
 * `loading` it renders a status line, and when it sets `error` an alert, above
 * the panes.
 * @class HarnessEvalsPage
 * @category HarnessEvals
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-evals-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./harness-evals.page.html",
  styleUrl: "./harness-evals.page.scss",
})
export class HarnessEvalsPage {
  /** Theme slots of the evals management page. */
  readonly theme: IHarnessEvalsTheme = harnessEvalsTheme;
  private readonly uid = `harness-evals-${nextEvalsId++}`;
  /** Stable id of the suite search field. */
  readonly searchId = `${this.uid}-search`;

  readonly suites = input<readonly EvalSuiteView[]>([]);
  readonly selected = input<EvalSuiteView | null>(null);
  readonly runs = input<readonly EvalRunView[]>([]);
  readonly latest = input<EvalRunView | null>(null);
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly activeTab = model<EvalTab>("overview");

  readonly selectSuite = output<string>();
  readonly newRun = output<string>();
  readonly duplicateSuite = output<string>();
  readonly openRun = output<string>();

  protected readonly tabs: readonly EvalTab[] = [
    "overview",
    "cases",
    "runs",
    "datasets",
    "graders",
    "settings",
  ];

  protected readonly query = signal("");
  protected readonly filteredSuites = computed(() => {
    const term = this.query().trim().toLowerCase();
    if (!term) return this.suites();
    return this.suites().filter(
      (suite) =>
        suite.title.toLowerCase().includes(term) ||
        suite.targetKind.toLowerCase().includes(term) ||
        suite.datasetId.toLowerCase().includes(term)
    );
  });

  protected pct(value: number | undefined): string {
    return pct(value);
  }

  protected relative(value: number | undefined): string {
    return relative(value);
  }

  /**
   * @description Theme text tone of a gate value.
   * @param {EvalRunView['gate'] | undefined} value - the gate outcome to style.
   * @return {string} the pass/fail/warn tone slot, or an empty string when absent.
   */
  protected gateClass(value: EvalRunView["gate"] | undefined): string {
    return value ? (this.theme.gateTone[value] ?? "") : "";
  }

  protected graderList(suite: EvalSuiteView): string {
    if (!suite.graders.length) return "—";
    return suite.graders.map((grader) => grader.kind).join(" · ");
  }

  protected runFor(suiteId: string): EvalRunView | undefined {
    return this.runs().find((run) => run.suiteId === suiteId);
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @return {string} the normalized string value.
   */
  valueOf(value: unknown): string {
    const raw =
      value &&
      typeof value === "object" &&
      "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /**
   * @description Filter the suite list and emit the search term.
   * @param {unknown} value - the library input event detail or raw search text.
   * @return {void}
   */
  protected onSearch(value: unknown): void {
    const term = this.valueOf(value);
    this.query.set(term);
    this.searchChange.emit(term);
  }

  readonly searchChange = output<string>();
}
