/**
 * @module harness-prompt-studio/ui/components/completion-card
 * @description One completion of a prompt: output, model, sent parameters, duration, rate,
 * tokens, cost and relative time.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
} from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { PromptStudioCompletionView } from "../../../shared/contracts";
import {
  formatPromptStudioMoney,
  promptStudioAgo,
  promptStudioDuration,
  promptStudioTokensPerSecond,
} from "../../helpers/format";
import {
  harnessPromptStudioCompletionCardTheme,
  type IHarnessPromptStudioCompletionCardTheme,
} from "./theme";

/**
 * @description Completion card (`ngx-decaf-harness-prompt-studio-completion-card`)
 * @class DcfHarnessPromptStudioCompletionCardComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-completion-card",
  standalone: true,
  imports: [CommonModule, DcfBadgeComponent, DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./completion-card.component.html",
  styleUrl: "./completion-card.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioCompletionCardComponent
  implements IDecafComponent
{
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioCompletionCardTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioCompletionCardTheme>(
    () =>
      mergeTheme<IHarnessPromptStudioCompletionCardTheme>(
        harnessPromptStudioCompletionCardTheme,
        this.theme()
      )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(
    `dcf-harness-prompt-studio-completion-card-${generateRandomValue()}`
  );
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The completion shown. */
  readonly completion = input.required<PromptStudioCompletionView>();
  /** Reference moment for the relative time, in epoch milliseconds; `0` uses the current time. */
  readonly now = input(0);

  /** Emitted with the completion id when Cancel is pressed on a queued or running completion. */
  readonly cancelEvent = output<string>();

  private readonly translate = inject(TranslateService);

  /** Whether the completion can still be cancelled. */
  protected readonly cancellable = computed<boolean>(() => {
    const status = this.completion().status;
    return status === "queued" || status === "running";
  });

  private get language(): string {
    const service = this.translate as unknown as {
      currentLang?: string;
      getCurrentLang?: () => string;
    };
    return service.currentLang || service.getCurrentLang?.() || "en";
  }

  /** Translation key of the status. */
  protected readonly statusKey = computed<string>(
    () => `harness.promptStudio.completion.status.${this.completion().status}`
  );

  /** Provider and model of the completion. */
  protected readonly modelText = computed<string>(() => {
    const completion = this.completion();
    const model = completion.answeredModel || completion.model;
    return completion.provider ? `${completion.provider} / ${model}` : model;
  });

  /** Parameters sent, as `key=value` entries. */
  protected readonly paramsText = computed<string>(() => {
    const params = this.completion().params ?? {};
    const entries = Object.entries(params).filter(([, value]) => value !== undefined);
    if (!entries.length) {
      return this.translate.instant("harness.promptStudio.completion.none");
    }
    return entries
      .map(([key, value]) => {
        const text = Array.isArray(value)
          ? value.join(" | ")
          : typeof value === "object" && value !== null
            ? JSON.stringify(value)
            : String(value);
        return `${key}=${text}`;
      })
      .join(", ");
  });

  /** Duration text. */
  protected readonly durationText = computed<string>(() => {
    const duration = this.completion().durationMs;
    return typeof duration === "number"
      ? promptStudioDuration(duration)
      : this.translate.instant("harness.promptStudio.completion.none");
  });

  /** Output tokens per second, when both usage and duration are known. */
  protected readonly tokensPerSecond = computed<string>(() => {
    const completion = this.completion();
    const outputTokens = completion.usage?.outputTokens;
    if (typeof outputTokens !== "number" || typeof completion.durationMs !== "number") {
      return this.translate.instant("harness.promptStudio.completion.none");
    }
    return (
      promptStudioTokensPerSecond(outputTokens, completion.durationMs) ??
      this.translate.instant("harness.promptStudio.completion.none")
    );
  });

  /** Input and output tokens. */
  protected readonly tokensText = computed<string>(() => {
    const usage = this.completion().usage;
    if (!usage) return this.translate.instant("harness.promptStudio.completion.none");
    return `${usage.inputTokens} / ${usage.outputTokens}`;
  });

  /** Cost text, or the reason it cannot be told. */
  protected readonly costText = computed<string>(() => {
    const completion = this.completion();
    if (completion.priceKnown === false) {
      return this.translate.instant("harness.promptStudio.completion.priceUnknown");
    }
    if (typeof completion.cost !== "number" || !completion.currency) {
      return this.translate.instant("harness.promptStudio.completion.none");
    }
    return formatPromptStudioMoney(completion.cost, completion.currency, this.language);
  });

  /** Relative time of the completion. */
  protected readonly agoText = computed<string>(() => {
    const reference = this.now() || Date.now();
    return promptStudioAgo(this.completion().createdAt, reference, this.language);
  });
}
