/**
 * @module harness-prompt-studio/ui/components/completion-card
 * @description One completion of a prompt: output (Text, Markdown or JSON code block), model,
 * rating control, sent parameters, duration, rate, tokens, cost and relative time, with the
 * fragments trail and the archive, restore, delete, copy and completion-prompt controls.
 * @summary Three list modes: Minimal draws one line; Details the card without the trail; Details +
 * Fragments adds the frozen fragments trail. Collapsing hides the body and leaves the footer
 * line. The grade marks the card edge. The rating control owns the `PATCH` and the card forwards
 * the stored completion with `ratedEvent`; archive, restore and delete only emit their events,
 * so the owner confirms and deletes.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessChatCodeBlockComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMarkdownComponent } from "@decaf-ts/harness-core/ui/markdown";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioCompletionView,
  PromptStudioEvaluationState,
  PromptStudioRating,
} from "../../../shared/contracts";
import {
  formatPromptStudioMoney,
  promptStudioAgo,
  promptStudioDuration,
  promptStudioTokensPerSecond,
} from "../../helpers/format";
import { promptStudioErrorMessage } from "../../helpers/error";
import { promptStudioLanguage } from "../../helpers/language";
import {
  promptStudioEvaluationStatusIcon,
  promptStudioEvaluationTooltip,
} from "../../helpers/evaluators";
import { DcfHarnessPromptStudioFragmentsComponent } from "../fragments/fragments.component";
import { DcfHarnessPromptStudioPromptDialogComponent } from "../prompt-dialog/prompt-dialog.component";
import { DcfHarnessPromptStudioRatingComponent } from "../rating/rating.component";
import { PROMPT_STUDIO_RATING_GRADES } from "../rating/theme";
import {
  harnessPromptStudioCompletionCardTheme,
  type IHarnessPromptStudioCompletionCardTheme,
  type PromptStudioCompletionFormat,
  type PromptStudioCompletionMode,
} from "./theme";

/** Whether the text is a JSON object or array. */
function isJsonText(text: string | undefined): boolean {
  const trimmed = (text ?? "").trim();
  if (!trimmed.length) return false;
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return typeof parsed === "object" && parsed !== null;
  } catch {
    return false;
  }
}

/**
 * @description Completion card (`ngx-decaf-harness-prompt-studio-completion-card`)
 * @class DcfHarnessPromptStudioCompletionCardComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-completion-card",
  standalone: true,
  imports: [
    CommonModule,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessChatCodeBlockComponent,
    DcfHarnessMarkdownComponent,
    DcfHarnessPromptStudioFragmentsComponent,
    DcfHarnessPromptStudioPromptDialogComponent,
    DcfHarnessPromptStudioRatingComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
  ],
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
  /** How much of the completion is drawn. */
  readonly mode = input<PromptStudioCompletionMode>("details");
  /** How the output text is drawn. */
  readonly format = input<PromptStudioCompletionFormat>("text");

  /** Emitted with the completion id when Cancel is pressed on a queued or running completion. */
  readonly cancelEvent = output<string>();
  /** Emitted with the completion the server stored after a rating or a clear. */
  readonly ratedEvent = output<PromptStudioCompletionView>();
  /** Emitted with the completion id when Archive is pressed. */
  readonly archiveEvent = output<string>();
  /** Emitted with the completion id when Restore is pressed on an archived completion. */
  readonly restoreEvent = output<string>();
  /** Emitted with the completion id when Delete is pressed. */
  readonly deleteEvent = output<string>();
  /** Emitted with the completion id when Export is pressed on the card or in its prompt dialog. */
  readonly exportEvent = output<string>();

  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = promptStudioLanguage(this.translate, this.destroyRef);

  /** Whether the body is collapsed to the footer line. */
  protected readonly collapsed = signal(false);
  /** Whether the Completion prompt dialog is open. */
  protected readonly promptOpen = model(false);
  /** Last completion the rating control stored; cleared when the input changes. */
  private readonly override = signal<PromptStudioCompletionView | null>(null);

  constructor() {
    effect(() => {
      this.completion();
      untracked(() => this.override.set(null));
    });
  }

  /** Completion as the card shows it: the stored rating answer overrides the input until it changes. */
  protected readonly current = computed<PromptStudioCompletionView>(() => {
    const stored = this.override();
    const input = this.completion();
    return stored && stored.id === input.id ? stored : input;
  });

  /** Current grade of the completion, when any. */
  protected readonly rating = computed<PromptStudioRating | null>(() => {
    const rating = this.current().rating;
    return rating && PROMPT_STUDIO_RATING_GRADES.includes(rating) ? rating : null;
  });

  /** Whether the completion is archived. */
  protected readonly archived = computed<boolean>(() => {
    const archivedAt = this.current().archivedAt;
    return archivedAt !== undefined && archivedAt !== null;
  });

  /** Whether the completion can still be cancelled. */
  protected readonly cancellable = computed<boolean>(() => {
    const status = this.current().status;
    return status === "queued" || status === "running";
  });

  /** Translation key of the status. */
  protected readonly statusKey = computed<string>(
    () => `harness.promptStudio.completion.status.${this.current().status}`
  );

  /** Provider and model of the completion. */
  protected readonly modelText = computed<string>(() => {
    const completion = this.current();
    const model = completion.answeredModel || completion.model;
    return completion.provider ? `${completion.provider} / ${model}` : model;
  });

  /** Frozen evaluator results of the completion. */
  protected readonly evaluations = computed<readonly PromptStudioEvaluationState[]>(
    () => this.current().evaluations ?? []
  );

  /** Output text of the completion. */
  protected readonly output = computed<string>(() => this.current().output ?? "");

  /** Whether the output is a JSON object or array drawn as a code block. */
  protected readonly outputIsJson = computed<boolean>(() => isJsonText(this.output()));

  /** Single-line preview of the output for the Minimal mode. */
  protected readonly outputLine = computed<string>(() => {
    const flat = this.output().replace(/\s+/g, " ").trim();
    return flat.length ? flat : this.translate.instant("harness.promptStudio.completion.none");
  });

  /** Parameters sent, as `key=value` entries. */
  protected readonly paramsText = computed<string>(() => {
    this.language();
    const params = this.current().params ?? {};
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
    this.language();
    const duration = this.current().durationMs;
    return typeof duration === "number"
      ? promptStudioDuration(duration)
      : this.translate.instant("harness.promptStudio.completion.none");
  });

  /** Output tokens per second, when both usage and duration are known. */
  protected readonly tokensPerSecond = computed<string>(() => {
    this.language();
    const completion = this.current();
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
    this.language();
    const usage = this.current().usage;
    if (!usage) return this.translate.instant("harness.promptStudio.completion.none");
    return `${usage.inputTokens} / ${usage.outputTokens}`;
  });

  /**
   * Cost text, or the reason it cannot be told. "Price unknown" shows only for a finished
   * completion whose price is unknown; a queued, running, failed, cancelled or interrupted
   * completion without a cost shows "None".
   */
  protected readonly costText = computed<string>(() => {
    this.language();
    const completion = this.current();
    if (
      typeof completion.cost === "number" &&
      Number.isFinite(completion.cost) &&
      completion.currency
    ) {
      return formatPromptStudioMoney(completion.cost, completion.currency, this.language());
    }
    if (completion.status === "done" && completion.priceKnown !== true) {
      return this.translate.instant("harness.promptStudio.completion.priceUnknown");
    }
    return this.translate.instant("harness.promptStudio.completion.none");
  });

  /** Error text without the internal class and status prefixes (`[ConnectionError][503] ...`). */
  protected readonly errorText = computed<string>(() => {
    const error = this.current().error;
    return typeof error === "string" ? promptStudioErrorMessage(error, "") : "";
  });

  /** Relative time of the completion. */
  protected readonly agoText = computed<string>(() => {
    this.language();
    const reference = this.now() || Date.now();
    return promptStudioAgo(this.current().createdAt, reference, this.language());
  });

  /** Collapse/Expand label and tooltip of the collapse control. */
  protected readonly collapseLabel = computed<string>(() =>
    this.translate.instant(
      this.collapsed()
        ? "harness.promptStudio.completion.expand"
        : "harness.promptStudio.completion.collapse"
    )
  );

  /** Status icon name of one evaluation result. */
  protected evaluationIcon(status: string): string {
    return promptStudioEvaluationStatusIcon(status);
  }

  /** Status colour class of one evaluation result. */
  protected evaluationClass(entry: PromptStudioEvaluationState): string {
    const theme = this.resolvedTheme();
    switch (entry.status) {
      case "passed":
        return theme.evaluationPassed;
      case "failed":
        return theme.evaluationFailed;
      case "error":
        return theme.evaluationError;
      default:
        return theme.evaluationRunning;
    }
  }

  /** Tooltip text of one evaluation result: type, name, rule, status and reason. */
  protected evaluationTooltip(entry: PromptStudioEvaluationState): string {
    return promptStudioEvaluationTooltip(entry, (key, params) =>
      this.translate.instant(key, params)
    );
  }

  /** Root classes: the card surface plus the grade edge colour (or the neutral border). */
  protected rootClass(): string {
    const theme = this.resolvedTheme();
    const rating = this.rating();
    const edge = rating
      ? `${theme.edgeRatedDefault} ${theme.edge[rating]}`
      : theme.edgeDefault;
    return `${theme.root} ${edge}${this.className() ? " " + this.className() : ""}`;
  }

  /** Forwards the completion the rating control stored. */
  protected handleRated(updated: PromptStudioCompletionView): void {
    this.override.set(updated);
    this.ratedEvent.emit(updated);
  }

  /** Opens the export dialog for this completion from the prompt dialog. */
  protected handleDialogExport(id: string): void {
    this.promptOpen.set(false);
    this.exportEvent.emit(id);
  }

  /** Copies the output on the clipboard. */
  protected copyOutput(): void {
    try {
      void navigator.clipboard?.writeText(this.output()).catch(() => undefined);
    } catch {
      // A browser without the clipboard API still leaves the text on screen.
    }
  }
}
