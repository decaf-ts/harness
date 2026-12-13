import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { switchMap } from "rxjs/operators";
import {
  HarnessEvalRunPage,
  HarnessUiApi,
  harnessErrorMessage,
  type EvalCaseResultView,
  type EvalRunView,
  type EvalSuiteView,
} from "@decaf-ts/for-angular/harness-ui";

/**
 * @description Eval-run execution route composition
 * @summary Reads `:runId`, loads the run, its suite and per-case results, and
 * drives {@link HarnessEvalRunPage}. Selecting a case updates the trace pane;
 * re-running failed cases starts a fresh run and navigates to it.
 * @class EvalRunPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-eval-run-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessEvalRunPage],
  template: `
    <ngx-decaf-harness-eval-run-page
      [suite]="suite()"
      [run]="run()"
      [results]="results()"
      [activeId]="activeId()"
      [error]="error()"
      (selectCase)="activeId.set($event)"
      (openResults)="openResults()"
      (rerunFailed)="rerunFailed()"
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
export class EvalRunPage implements OnInit {
  private readonly api = inject(HarnessUiApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly run = signal<EvalRunView | null>(null);
  readonly suite = signal<EvalSuiteView | null>(null);
  readonly results = signal<readonly EvalCaseResultView[]>([]);
  readonly activeId = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        switchMap((params) => {
          const runId = params.get("runId") ?? "";
          return this.api.evalRun(runId);
        }),
      )
      .subscribe({
        next: (run) => {
          this.run.set(run);
          this.loadSuite(run.suiteId);
          this.loadResults(run.id);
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
      next: (results) => {
        this.results.set(results ?? []);
        this.activeId.set(results?.[0]?.id ?? null);
      },
      error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
    });
  }

  protected openResults(): void {
    const run = this.run();
    if (!run) return;
    void this.router.navigate(["/evals/runs", run.id, "results"]);
  }

  protected rerunFailed(): void {
    const current = this.run();
    if (!current) return;
    this.api.runEvalSuite(current.suiteId, {}).subscribe({
      next: (run) => void this.router.navigate(["/evals/runs", run.id]),
      error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
    });
  }
}
