import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import {
  HarnessEvalResultsPage,
  HarnessUiApi,
  harnessErrorMessage,
  type EvalCaseResultView,
  type EvalComparisonRow,
  type EvalRunView,
  type EvalSuiteView,
} from "@decaf-ts/for-angular/harness-ui";

/**
 * @description Eval-results route composition
 * @summary Reads `:runId`, loads the run, its suite and results, and the
 * suite's recent runs, then derives the model/prompt comparison rows and drives
 * {@link HarnessEvalResultsPage}. The best pass-rate row is marked so the page
 * can recommend it.
 * @class EvalResultsPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-eval-results-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessEvalResultsPage],
  template: `
    <ngx-decaf-harness-eval-results-page
      [suite]="suite()"
      [run]="run()"
      [runs]="runs()"
      [results]="results()"
      [comparison]="comparison()"
      (exportReport)="exportReport()"
      (promote)="promote()"
      (openCase)="openCase($event)"
    />
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
      }
    `,
  ],
})
export class EvalResultsPage implements OnInit {
  private readonly api = inject(HarnessUiApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly run = signal<EvalRunView | null>(null);
  readonly suite = signal<EvalSuiteView | null>(null);
  readonly runs = signal<readonly EvalRunView[]>([]);
  readonly results = signal<readonly EvalCaseResultView[]>([]);
  readonly error = signal<string | null>(null);

  readonly comparison = computed<readonly EvalComparisonRow[]>(() => {
    const runs = [...this.runs()];
    if (!runs.length) return [];
    const best = runs.reduce((top, run) =>
      run.passRate > top.passRate ? run : top,
    );
    const baseline = runs[runs.length - 1];
    const latest = this.run();
    return runs
      .map((run) => ({
        id: run.id,
        label: `${run.model ?? "default"} · ${run.id}`,
        model: run.model,
        runner: run.provider,
        pass: run.passRate,
        score: run.weightedScore,
        delta:
          run.deltaVsBaseline ??
          (run.id === latest?.id && baseline
            ? run.passRate - baseline.passRate
            : 0),
        best: run.id === best.id,
      }))
      .sort((left, right) => right.pass - left.pass);
  });

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const runId = params.get("runId");
        if (runId) this.load(runId);
      });
  }

  private load(runId: string): void {
    this.api.evalRun(runId).subscribe({
      next: (run) => {
        this.run.set(run);
        this.loadSuite(run.suiteId);
        this.loadResults(run.id);
        this.loadRuns(run.suiteId);
      },
      error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
    });
  }

  private loadSuite(suiteId: string): void {
    this.api.evalSuite(suiteId).subscribe({
      next: (suite) => this.suite.set(suite),
      error: () => this.suite.set(null),
    });
  }

  private loadResults(runId: string): void {
    this.api.evalRunResults(runId).subscribe({
      next: (results) => this.results.set(results ?? []),
      error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
    });
  }

  private loadRuns(suiteId: string): void {
    this.api.evalRuns(suiteId).subscribe({
      next: (runs) => this.runs.set(runs ?? []),
      error: () => this.runs.set([]),
    });
  }

  protected openCase(caseId: string): void {
    const run = this.run();
    if (!run) return;
    void this.router.navigate(["/evals/runs", run.id], {
      queryParams: { case: caseId },
    });
  }

  protected exportReport(): void {
    const run = this.run();
    if (!run) return;
    const payload = JSON.stringify(
      { run: this.run(), suite: this.suite(), results: this.results() },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${run.id}-report.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  protected promote(): void {
    const best = this.comparison().find((row) => row.best);
    if (!best) return;
    void this.router.navigate(["/evals/prompt"], {
      queryParams: { suiteId: this.run()?.suiteId, variant: best.id },
    });
  }
}
