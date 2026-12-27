import { NgStyle } from "@angular/common";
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
} from "@decaf-ts/for-angular";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type { IHarnessEvalRunTheme } from "./theme";
import { harnessEvalRunTheme } from "./theme";
import type { EvalCaseResultView, EvalRunView, EvalSuiteView } from "@decaf-ts/harness-core/ui/common";

function pct(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

/**
 * @description Eval-run execution page (`ngx-decaf-harness-eval-run-page`).
 * @summary Left case list (pass / fail / running / queued) and a right-hand
 * per-case trace: the frozen input, the model output versus ground truth, each
 * grader's score and the judge note, plus a run-trace event table. Renders
 * through an external template and the {@link harnessEvalRunTheme} slots; the
 * case rows and actions use the library button component and the trace table
 * stays native with scoped headers. Purely presentational; the host streams the
 * results and reacts to the intents. When the host sets `loading` it renders a
 * status line, and when it sets `error` an alert, above the header.
 * @class HarnessEvalRunPage
 * @category HarnessEvals
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-eval-run-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    NgStyle,
  ],
  templateUrl: "./harness-eval-run.page.html",
  styleUrl: "./harness-eval-run.page.scss",
})
export class HarnessEvalRunPage {
  /** Theme slots of the eval-run page. */
  readonly theme: IHarnessEvalRunTheme = harnessEvalRunTheme;
  readonly suite = input<EvalSuiteView | null>(null);
  readonly run = input<EvalRunView | null>(null);
  readonly results = input<readonly EvalCaseResultView[]>([]);
  readonly activeId = model<string | null>(null);
  readonly loading = input(false);
  readonly error = input<string | null>(null);

  readonly selectCase = output<string>();
  readonly stop = output<void>();
  readonly rerunFailed = output<void>();
  readonly openResults = output<void>();

  protected readonly active = computed(() => {
    const id = this.activeId();
    const list = this.results();
    if (!list.length) return undefined;
    return (
      list.find((result) => result.id === id || result.caseId === id) ?? list[0]
    );
  });

  protected isActive(result: EvalCaseResultView): boolean {
    const id = this.activeId();
    if (!id) return false;
    return result.id === id || result.caseId === id;
  }

  protected pct(value: number | undefined): string {
    return pct(value);
  }

  protected pctNum(value: number | undefined): number {
    return value === undefined || !Number.isFinite(value)
      ? 0
      : Math.round(value * 100);
  }

  protected summary(value: string | undefined): string {
    if (!value) return "—";
    const line = value.split("\n")[0] ?? value;
    return line.length > 60 ? `${line.slice(0, 57)}…` : line;
  }
}
