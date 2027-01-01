/**
 * @module harness-prompt-studio/ui/components/cost-estimate
 * @description Cost estimate per completion of a Prompt Studio prompt.
 * @summary Shows the estimated cost range of one completion from the input estimate
 * (`estimateContent`, 4 characters per token) plus 1 output token up to the input estimate plus the
 * token limit. With no known price it shows nothing; with no token limit it shows only the lower
 * bound. Opening it shows the context cost, the minimum and the maximum total with their numbers
 * and the notes on the estimate and the prices.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfCardComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { estimateContent } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import type { PromptStudioModelInfo } from "../../../shared/contracts";
import { formatPromptStudioEstimate, formatPromptStudioMoney } from "../../helpers/format";
import { promptStudioLanguage } from "../../helpers/language";
import {
  harnessPromptStudioCostEstimateTheme,
  type IHarnessPromptStudioCostEstimateTheme,
} from "./theme";

/** Numbers of one estimate. */
interface IPromptStudioCostEstimate {
  readonly inputTokens: number;
  readonly inputPerMillion: number;
  readonly outputPerMillion: number;
  readonly currency: string;
  readonly contextCost: number;
  readonly minTotal: number;
  readonly maxTotal: number | null;
  readonly maxTokens: number | null;
}

/**
 * @description Cost estimate (`ngx-decaf-harness-prompt-studio-cost-estimate`)
 * @class DcfHarnessPromptStudioCostEstimateComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-cost-estimate",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfCardComponent,
    DcfHarnessModalComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./cost-estimate.component.html",
  styleUrl: "./cost-estimate.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioCostEstimateComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioCostEstimateTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioCostEstimateTheme>(() =>
    mergeTheme<IHarnessPromptStudioCostEstimateTheme>(
      harnessPromptStudioCostEstimateTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-cost-estimate-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Model info that carries the price of the chosen model. */
  readonly info = input<PromptStudioModelInfo | null>(null);
  /** Text of the prompt sent to the model; the input estimate reads its characters. */
  readonly text = input("");
  /** Token limit of the completion, when one was set. */
  readonly maxTokens = input<number | undefined>(undefined);

  /** Whether the breakdown window is open. */
  protected readonly open = signal(false);

  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  /** Active UI language; read by every amount so the text follows a language change. */
  private readonly language = promptStudioLanguage(this.translate, this.destroyRef);

  /** Estimated input tokens, 4 characters per token. */
  readonly inputTokens = computed(() => estimateContent(this.text()));

  /** Numbers of the estimate, or `null` when the price is unknown. */
  readonly estimate = computed<IPromptStudioCostEstimate | null>(() => {
    const info = this.info();
    if (!info || info.priceKnown !== true) return null;
    const inputPerMillion = info.inputPerMillion;
    const outputPerMillion = info.outputPerMillion;
    if (
      typeof inputPerMillion !== "number" ||
      !Number.isFinite(inputPerMillion) ||
      inputPerMillion < 0 ||
      typeof outputPerMillion !== "number" ||
      !Number.isFinite(outputPerMillion) ||
      outputPerMillion < 0
    ) {
      return null;
    }
    const currency = info.currency || "USD";
    const inputTokens = this.inputTokens();
    const contextCost = (inputTokens * inputPerMillion) / 1_000_000;
    const minTotal = contextCost + outputPerMillion / 1_000_000;
    const limit = this.maxTokens();
    const maxTokens =
      typeof limit === "number" && Number.isFinite(limit) && limit > 0 ? limit : null;
    const maxTotal =
      maxTokens === null ? null : contextCost + (maxTokens * outputPerMillion) / 1_000_000;
    return {
      inputTokens,
      inputPerMillion,
      outputPerMillion,
      currency,
      contextCost,
      minTotal,
      maxTotal,
      maxTokens,
    };
  });

  /** Text of the range on the trigger: lower bound only, or lower to upper bound. */
  protected readonly rangeText = computed<string>(() => {
    const estimate = this.estimate();
    if (!estimate) return "";
    const language = this.language();
    const min = formatPromptStudioEstimate(estimate.minTotal, estimate.currency, language);
    if (estimate.maxTotal === null) return min;
    const max = formatPromptStudioEstimate(estimate.maxTotal, estimate.currency, language);
    return `${min} – ${max}`;
  });

  /** Opens the breakdown window. */
  protected openBreakdown(): void {
    this.open.set(true);
  }

  /** Writes an amount with estimate precision. */
  protected money(amount: number, currency: string): string {
    return formatPromptStudioEstimate(amount, currency, this.language());
  }

  /** Writes a price per 1M tokens. */
  protected pricePerMillion(price: number, currency: string): string {
    return formatPromptStudioMoney(price, currency, this.language());
  }
}
