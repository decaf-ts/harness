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
import {
  HarnessPromptEvalPage,
  HarnessUiApi,
  harnessErrorMessage,
  type EvalCaseView,
  type EvalVariantInput,
  type EvalVariantResult,
  type PromptEvalCaseDetail,
} from "@decaf-ts/for-angular/harness-ui";

const DEFAULT_MODELS = ["haiku-4.5", "gpt-5-mini", "gemini-flash"];

function variantLabel(index: number): string {
  return String.fromCharCode(65 + index);
}

/**
 * @description Prompt-evaluation playground route composition
 * @summary Reads `?prompt=` and `?suiteId=`, seeds the base prompt and variants,
 * loads the suite's frozen cases, runs the variant × model comparison through
 * `POST /evals/prompt/compare`, and drives {@link HarnessPromptEvalPage}.
 * Promotion writes the winning prompt back to the suite and re-runs its gate.
 * @class PromptEvalPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-prompt-eval-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessPromptEvalPage],
  template: `
    <ngx-decaf-harness-prompt-eval-page
      [title]="title()"
      [basePrompt]="basePrompt()"
      [variants]="variants()"
      [modelIds]="modelIds()"
      [(selectedModels)]="selectedModels"
      [datasetLabel]="datasetLabel()"
      [gradersLabel]="gradersLabel()"
      [entryLabel]="entryLabel()"
      [results]="results()"
      [caseDetail]="caseDetail()"
      [running]="running()"
      [error]="error()"
      (runComparison)="runComparison()"
      (addVariant)="addVariant()"
      (variantChange)="onVariantChange($event)"
      (promote)="promote($event)"
      (saveAsSuite)="saveAsSuite()"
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
export class PromptEvalPage implements OnInit {
  private readonly api = inject(HarnessUiApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly title = signal("ticket-classify");
  readonly basePrompt = signal("");
  readonly variants = signal<readonly EvalVariantInput[]>([]);
  readonly modelIds = signal<readonly string[]>(DEFAULT_MODELS);
  readonly selectedModels = signal<string[]>([DEFAULT_MODELS[0]]);
  readonly datasetLabel = signal("—");
  readonly gradersLabel = signal("—");
  readonly entryLabel = signal<string | null>(null);
  readonly results = signal<readonly EvalVariantResult[]>([]);
  readonly caseDetail = signal<PromptEvalCaseDetail | null>(null);
  readonly running = signal(false);
  readonly error = signal<string | null>(null);

  private suiteId: string | undefined;
  private cases: EvalCaseView[] = [];

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const prompt = params.get("prompt") ?? "";
        const suiteId = params.get("suiteId") ?? undefined;
        this.entryLabel.set(
          params.get("from") === "workflow"
            ? "Opened from the workflow LLM-node inspector"
            : "Opened from the chat prompt input · “Evaluate this prompt”",
        );
        this.suiteId = suiteId;
        this.basePrompt.set(prompt);
        this.variants.set([
          { id: "A", label: "A · baseline", prompt },
          { id: "B", label: "B · few-shot + rules", prompt: prompt },
        ]);
        if (suiteId) this.loadSuite(suiteId);
      });
  }

  private loadSuite(suiteId: string): void {
    this.api.evalSuite(suiteId).subscribe({
      next: (suite) => {
        this.title.set(suite.title);
        this.datasetLabel.set(
          `${suite.datasetId} · ${suite.datasetRevision}`,
        );
        this.gradersLabel.set(
          suite.graders.map((grader) => grader.kind).join(" · ") || "—",
        );
        if (!this.basePrompt() && suite.prompt) {
          this.basePrompt.set(suite.prompt);
          this.variants.set([
            { id: "A", label: "A · baseline", prompt: suite.prompt },
            { id: "B", label: "B · few-shot + rules", prompt: suite.prompt },
          ]);
        }
      },
      error: () => this.datasetLabel.set("—"),
    });
    this.api.evalCases(suiteId).subscribe({
      next: (cases) => (this.cases = cases ?? []),
      error: () => (this.cases = []),
    });
  }

  protected runComparison(): void {
    if (!this.suiteId) {
      this.error.set(
        "Open prompt evaluation from an eval suite (or a workflow LLM node bound to one) to run a comparison.",
      );
      return;
    }
    this.running.set(true);
    this.error.set(null);
    this.api
      .comparePromptVariants({
        suiteId: this.suiteId,
        cases: this.cases.length ? this.cases : undefined,
        variants: this.variants() as EvalVariantInput[],
        modelIds: this.selectedModels(),
      })
      .subscribe({
        next: (results) => {
          this.running.set(false);
          this.results.set(results ?? []);
          this.deriveCaseDetail(results ?? []);
        },
        error: (error: unknown) => {
          this.running.set(false);
          this.error.set(harnessErrorMessage(error));
        },
      });
  }

  private deriveCaseDetail(results: readonly EvalVariantResult[]): void {
    const leader = [...results].sort((left, right) => right.pass - left.pass)[0];
    const regressions = leader?.regressions ?? [];
    if (!regressions.length) {
      this.caseDetail.set(null);
      return;
    }
    this.caseDetail.set({
      caseId: regressions[0].caseId,
      expected: undefined,
      baselineOutput: undefined,
      variantOutput: undefined,
      fixed: false,
      regressions,
    });
  }

  protected addVariant(): void {
    const current = this.variants();
    const index = current.length;
    const base = this.basePrompt();
    this.variants.set([
      ...current,
      {
        id: variantLabel(index),
        label: `${variantLabel(index)} · variant`,
        prompt: base,
      },
    ]);
  }

  protected onVariantChange(change: { id: string; prompt: string }): void {
    this.variants.set(
      this.variants().map((variant) =>
        variant.id === change.id ? { ...variant, prompt: change.prompt } : variant,
      ),
    );
  }

  protected promote(variantId: string): void {
    const variant = this.variants().find((entry) => entry.id === variantId);
    if (!variant || !this.suiteId) return;
    this.api.updateEvalSuite(this.suiteId, { prompt: variant.prompt }).subscribe({
      next: () => {
        this.api.runEvalSuite(this.suiteId!, {}).subscribe({
          next: (run) =>
            void this.router.navigate(["/evals/runs", run.id, "results"]),
          error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
        });
      },
      error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
    });
  }

  protected saveAsSuite(): void {
    this.api
      .createEvalSuite({
        title: this.title(),
        targetKind: "prompt",
        prompt: this.basePrompt(),
      })
      .subscribe({
        next: (suite) => void this.router.navigate(["/evals", suite.id]),
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }
}
