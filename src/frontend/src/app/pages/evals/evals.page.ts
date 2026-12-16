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
  HarnessEvalsPage,
  HarnessUiApi,
  harnessErrorMessage,
  type EvalRunView,
  type EvalSuiteView,
} from "@decaf-ts/for-angular/harness-ui";

/**
 * @description Evals management route composition
 * @summary Loads suites from `GET /evals`, resolves the `:suiteId` selection
 * (deep-linkable), loads its runs, and drives {@link HarnessEvalsPage}. Intents
 * navigate to a suite or a run, start a new run, and duplicate a suite.
 * @class EvalsPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-evals-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessEvalsPage],
  template: `
    <ngx-decaf-harness-evals-page
      [suites]="suites()"
      [selected]="selected()"
      [runs]="runs()"
      [latest]="latest()"
      [loading]="loading()"
      [error]="error()"
      (selectSuite)="openSuite($event)"
      (newRun)="startRun($event)"
      (duplicateSuite)="duplicate($event)"
      (openRun)="openRun($event)"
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
export class EvalsPage implements OnInit {
  private readonly api = inject(HarnessUiApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly suites = signal<readonly EvalSuiteView[]>([]);
  readonly selected = signal<EvalSuiteView | null>(null);
  readonly runs = signal<readonly EvalRunView[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly latest = computed<EvalRunView | null>(() => {
    const runs = [...this.runs()];
    if (!runs.length) return null;
    return runs.sort((left, right) => right.startedAt - left.startedAt)[0];
  });

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const suiteId = params.get("suiteId");
        this.load(suiteId);
      });
  }

  private load(suiteId: string | null): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.evalSuites().subscribe({
      next: (suites) => {
        this.suites.set(suites ?? []);
        const selected =
          (suiteId && (suites ?? []).find((suite) => suite.id === suiteId)) ||
          (suites ?? [])[0] ||
          null;
        this.selected.set(selected);
        if (selected) {
          this.loadRuns(selected.id);
        } else {
          this.runs.set([]);
          this.loading.set(false);
        }
      },
      error: (error: unknown) => {
        this.error.set(harnessErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  private loadRuns(suiteId: string): void {
    this.api.evalRuns(suiteId).subscribe({
      next: (runs) => {
        this.runs.set(runs ?? []);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.error.set(harnessErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  protected openSuite(suiteId: string): void {
    void this.router.navigate(["/evals", suiteId]);
  }

  protected openRun(runId: string): void {
    void this.router.navigate(["/evals/runs", runId]);
  }

  protected startRun(suiteId: string): void {
    this.loading.set(true);
    this.api.runEvalSuite(suiteId, {}).subscribe({
      next: (run) => {
        this.loading.set(false);
        void this.router.navigate(["/evals/runs", run.id]);
      },
      error: (error: unknown) => {
        this.error.set(harnessErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  protected duplicate(suiteId: string): void {
    const suite = this.selected();
    if (!suite || suite.id !== suiteId) return;
    this.api
      .createEvalSuite({
        ...suite,
        title: `${suite.title} (copy)`,
      })
      .subscribe({
        next: (created) => this.load(created.id),
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }
}
