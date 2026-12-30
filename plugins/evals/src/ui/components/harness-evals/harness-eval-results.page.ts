import { NgStyle } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import type { IHarnessEvalResultsTheme } from "./theme";
import { harnessEvalResultsTheme } from "./theme";
import type { EvalCaseResultView, EvalComparisonRow, EvalRunView, EvalSuiteView } from "@decaf-ts/harness-core/ui/common";

function pct(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

function money(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return `$${value.toFixed(2)}`;
}

/**
 * @description Eval-results decision page (`ngx-decaf-harness-eval-results-page`).
 * @summary Headline tiles (pass rate, weighted score, regression gate, cost),
 * the model/prompt comparison table on the same frozen dataset, a score trend
 * over recent runs, a score distribution with failures-by-grader, and the
 * failing-cases table. Renders through an external template and the
 * {@link harnessEvalResultsTheme} slots; the action buttons use the library
 * button component and the comparison/failing tables stay native with scoped
 * headers. Supports export and promote intents. When the host sets `loading` it
 * renders a status line, and when it sets `error` an alert, above the tiles.
 * @class HarnessEvalResultsPage
 * @category HarnessEvals
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-eval-results-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfTranslatePipe, NgStyle],
  templateUrl: "./harness-eval-results.page.html",
  styleUrl: "./harness-eval-results.page.scss",
})
export class HarnessEvalResultsPage {
  /** Theme slots of the eval-results page. */
  readonly theme: IHarnessEvalResultsTheme = harnessEvalResultsTheme;
  readonly suite = input<EvalSuiteView | null>(null);
  readonly run = input<EvalRunView | null>(null);
  readonly runs = input<readonly EvalRunView[]>([]);
  readonly results = input<readonly EvalCaseResultView[]>([]);
  readonly comparison = input<readonly EvalComparisonRow[]>([]);
  /** Renders a `role="status"` line while the results load. */
  readonly loading = input(false);
  /** Renders a `role="alert"` line carrying the error text when the results fail. */
  readonly error = input<string | null>(null);

  readonly exportReport = output<void>();
  readonly promote = output<void>();
  readonly openCase = output<string>();

  protected readonly failing = computed(() =>
    this.results().filter((result) => !result.passed)
  );

  protected readonly bestRow = computed(() =>
    this.comparison().find((row) => row.best)
  );

  protected readonly trend = computed(() => {
    const runs = [...this.runs()].slice(-10);
    if (!runs.length) return [];
    const max = Math.max(...runs.map((run) => run.weightedScore), 0.0001);
    return runs.map((run) => ({
      id: run.id,
      value: run.weightedScore,
      height: Math.max(4, Math.round((run.weightedScore / max) * 100)),
      pass: run.gate === "pass" || run.status === "passed",
    }));
  });

  protected readonly distribution = computed(() => {
    const buckets = [
      { label: "0.9 – 1.0", tone: "pass", min: 0.9, max: 1.01 },
      { label: "0.8 – 0.9", tone: "pass", min: 0.8, max: 0.9 },
      { label: "0.6 – 0.8", tone: "warn", min: 0.6, max: 0.8 },
      { label: "< 0.6", tone: "fail", min: 0, max: 0.6 },
    ];
    const total = Math.max(this.results().length, 1);
    return buckets.map((bucket) => {
      const count = this.results().filter(
        (result) => result.score >= bucket.min && result.score < bucket.max
      ).length;
      return { ...bucket, count, width: Math.round((count / total) * 100) };
    });
  });

  protected readonly graderFailures = computed(() => {
    const counts = new Map<string, number>();
    for (const result of this.results()) {
      for (const score of result.graderScores) {
        if (score.passed) continue;
        counts.set(score.kind, (counts.get(score.kind) ?? 0) + 1);
      }
    }
    const max = Math.max(...counts.values(), 1);
    return [...counts.entries()].map(([label, count]) => ({
      label,
      count,
      width: Math.round((count / max) * 100),
      tone: count ? "fail" : "pass",
    }));
  });

  protected pct(value: number | undefined): string {
    return pct(value);
  }

  protected money(value: number | undefined): string {
    return money(value);
  }

  protected gateLabel(value: EvalRunView["gate"] | undefined): string {
    return value ? value.toUpperCase() : "—";
  }

  /**
   * @description Theme text tone of a run gate value.
   * @param {EvalRunView['gate'] | undefined} value - the gate outcome to style.
   * @return {string} the pass/fail/warn tone slot, or an empty string when absent.
   */
  protected gateTone(value: EvalRunView["gate"] | undefined): string {
    return value ? (this.theme.gateTone[value] ?? "") : "";
  }

  /**
   * @description Theme text tone of a pass-rate ratio.
   * @param {number} value - the pass rate in the 0..1 range.
   * @return {string} the pass/warn/fail tone slot for the ratio bracket.
   */
  protected passTone(value: number): string {
    return this.theme.gateTone[this.passState(value)];
  }

  /**
   * @description Semantic state key of a pass-rate ratio.
   * @param {number} value - the pass rate in the 0..1 range.
   * @return {string} `pass` at 0.9 or higher, `warn` at 0.75 or higher, else `fail`.
   */
  protected passState(value: number): string {
    if (value >= 0.9) return "pass";
    if (value >= 0.75) return "warn";
    return "fail";
  }

  /**
   * @description Theme text tone of a delta value.
   * @param {number} value - the delta against the baseline.
   * @return {string} the pass tone when positive, fail when negative, else empty.
   */
  protected deltaTone(value: number): string {
    if (value > 0) return this.theme.gateTone["pass"];
    if (value < 0) return this.theme.gateTone["fail"];
    return "";
  }

  /**
   * @description Theme fill slot of a distribution bucket tone.
   * @param {string} tone - `pass`, `warn`, `fail` or any other value.
   * @return {string} the matching distribution fill slot, defaulting to the brand fill.
   */
  protected barTone(tone: string): string {
    if (tone === "pass") return this.theme.distPass;
    if (tone === "warn") return this.theme.distWarn;
    if (tone === "fail") return this.theme.distFail;
    return this.theme.distDefault;
  }

  /**
   * @description Theme text tone of a run status.
   * @param {EvalRunView['status'] | undefined} value - the run lifecycle status.
   * @return {string} the pass tone for passed, fail tone for failed, else empty.
   */
  protected statusTone(value: EvalRunView["status"] | undefined): string {
    if (value === "passed") return this.theme.gateTone["pass"];
    if (value === "failed") return this.theme.gateTone["fail"];
    return "";
  }

  /**
   * @description Semantic state key of a run status.
   * @param {EvalRunView['status'] | undefined} value - the run lifecycle status.
   * @return {string} `pass`, `fail` or `none` for other lifecycle states.
   */
  protected statusState(value: EvalRunView["status"] | undefined): string {
    if (value === "passed") return "pass";
    if (value === "failed") return "fail";
    return "none";
  }
}
