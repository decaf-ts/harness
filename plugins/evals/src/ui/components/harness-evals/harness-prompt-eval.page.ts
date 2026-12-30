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
  DcfLabelComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import type { IHarnessPromptEvalTheme } from "./theme";
import { harnessPromptEvalTheme } from "./theme";
import type { EvalVariantInput, EvalVariantResult, PromptEvalCaseDetail } from "@decaf-ts/harness-core/ui/common";

let nextPromptEvalId = 0;

function pct(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

/**
 * @description Prompt-evaluation playground (`ngx-decaf-harness-prompt-eval-page`).
 * @summary Promptmetheus-style surface opened from a chat prompt or a workflow
 * LLM node: a left rail with the base prompt, editable variants, the model set,
 * dataset and graders, and a right pane comparing variants × models on a frozen
 * dataset (pass, score, cost, latency, verdict), a "case fixed" panel and a
 * "where the variant regressed" panel, with promote/save actions. Renders
 * through an external template and the {@link harnessPromptEvalTheme} slots;
 * variant editors, model chips and actions use the library components and the
 * comparison table stays native with scoped headers. Purely presentational; the
 * host runs the comparison and reacts to the intents.
 * @class HarnessPromptEvalPage
 * @category HarnessEvals
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-eval-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfLabelComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./harness-prompt-eval.page.html",
  styleUrl: "./harness-prompt-eval.page.scss",
})
export class HarnessPromptEvalPage {
  /** Theme slots of the prompt-evaluation page. */
  readonly theme: IHarnessPromptEvalTheme = harnessPromptEvalTheme;
  private readonly uid = `harness-prompt-eval-${nextPromptEvalId++}`;
  readonly title = input("ticket-classify");
  readonly basePrompt = input("");
  readonly variants = input<readonly EvalVariantInput[]>([]);
  readonly modelIds = input<readonly string[]>([]);
  readonly selectedModels = model<string[]>([]);
  readonly datasetLabel = input("—");
  readonly gradersLabel = input("—");
  readonly entryLabel = input<string | null>(null);
  readonly results = input<readonly EvalVariantResult[]>([]);
  readonly caseDetail = input<PromptEvalCaseDetail | null>(null);
  readonly running = input(false);
  readonly error = input<string | null>(null);

  readonly runComparison = output<void>();
  readonly addVariant = output<void>();
  readonly promote = output<string>();
  readonly saveAsSuite = output<void>();
  readonly variantChange = output<{ id: string; prompt: string }>();

  protected readonly leader = computed(() => {
    const results = this.results();
    if (!results.length) return undefined;
    return [...results].sort((left, right) => right.pass - left.pass)[0];
  });

  protected readonly baseline = computed<EvalVariantResult | undefined>(
    () => this.results()[0]
  );

  protected readonly deltaLabel = computed(() => {
    const leader = this.leader();
    const baseline = this.baseline();
    if (!leader || !baseline || leader === baseline) return "—";
    const delta = leader.pass - baseline.pass;
    return `${delta > 0 ? "+" : ""}${Math.round(delta * 100)}%`;
  });

  protected pct(value: number | undefined): string {
    return pct(value);
  }

  protected labelOf(variantId: string): string {
    return (
      this.variants().find((variant) => variant.id === variantId)?.label ??
      variantId
    );
  }

  protected isLeader(result: EvalVariantResult): boolean {
    return this.leader() === result;
  }

  /**
   * @description Build a unique id for one variant prompt editor.
   * @param {string} id - the variant identifier.
   * @return {string} the uid-derived field id linking the editor and its label.
   */
  variantFieldId(id: string): string {
    return `${this.uid}-variant-${id}`;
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

  protected toggleModel(id: string): void {
    const current = this.selectedModels();
    this.selectedModels.set(
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id]
    );
  }

  /**
   * @description Emit a variant prompt edit.
   * @param {string} id - the edited variant identifier.
   * @param {unknown} value - the library input event detail or raw prompt text.
   * @return {void}
   */
  protected onVariantInput(id: string, value: unknown): void {
    this.variantChange.emit({ id, prompt: this.valueOf(value) });
  }
}
