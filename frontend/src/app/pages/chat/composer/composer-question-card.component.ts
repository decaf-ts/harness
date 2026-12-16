import { Component, computed, input, output } from "@angular/core";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { TerminalQuestionComponent } from "@decaf-ts/for-angular/terminal";
import type { TerminalQuestionResult } from "@decaf-ts/for-angular/terminal";
import {
  composerQuestionExpired,
  formatComposerQuestionCountdown,
  isComposerQuestionActionable,
  type ComposerQuestionCard,
} from "./composer-question-card";

let composerQuestionCardSequence = 0;

/**
 * @description Inline card for a pending agent question in the composer
 * @summary Renders the projected question card chrome (title, plan-review
 * marker, expiry countdown) around the shared `ngx-decaf-terminal-question`
 * form, which owns the single/multi-select and free-text controls, required
 * validation, and keyboard handling. Emits the structured answer or a
 * cancellation tagged with the interaction id.
 * @class ComposerQuestionCardComponent
 * @category Composer
 */
@Component({
  selector: "ngx-harness-composer-question-card",
  templateUrl: "./composer-question-card.component.html",
  styleUrls: ["./composer-question-card.component.scss"],
  imports: [AgentTranslateFallbackPipe, TerminalQuestionComponent],
  standalone: true,
})
export class ComposerQuestionCardComponent {
  /** Projected question card, or `null` when nothing is pending. */
  readonly card = input<ComposerQuestionCard | null>(null);
  /** Disables the form while a submission is in flight. */
  readonly disabled = input<boolean>(false);
  /** Optional clock override (epoch ms) used to derive expiry. */
  readonly now = input<number | null>(null);

  /** Emits a submitted structured answer. */
  readonly answered = output<TerminalQuestionResult>();
  /** Emits the id of a cancelled question. */
  readonly cancelled = output<string>();

  private readonly instance = ++composerQuestionCardSequence;
  /** Title id referenced by the card's accessible name. */
  readonly titleId = `composer-question-card-${this.instance}-title`;

  /** Current clock for expiry math. */
  readonly effectiveNow = computed(() => this.now() ?? Date.now());
  /** Whether the card is still awaiting an answer. */
  readonly actionable = computed(() => {
    const card = this.card();
    return card
      ? isComposerQuestionActionable(card, this.effectiveNow())
      : false;
  });
  /** Whether the card has expired. */
  readonly expired = computed(() => {
    const card = this.card();
    return card ? composerQuestionExpired(card, this.effectiveNow()) : false;
  });
  /** Human-readable countdown, or `null` when the card has no expiry. */
  readonly remainingLabel = computed(() => {
    const card = this.card();
    if (!card || typeof card.expiresAt !== "number") return null;
    if (composerQuestionExpired(card, this.effectiveNow())) return "Expired";
    return formatComposerQuestionCountdown(
      card.expiresAt - this.effectiveNow()
    );
  });

  /** Title text derived from the card shape. */
  titleText(card: ComposerQuestionCard): string {
    if (card.planReview) return "Review the plan";
    if (card.questions.length === 1) {
      return card.questions[0]?.header || "Agent question";
    }
    return "The agent has questions";
  }

  /** Forward a submitted answer. */
  onAnswered(result: TerminalQuestionResult): void {
    if (this.disabled() || !this.actionable()) return;
    this.answered.emit(result);
  }

  /** Forward a cancellation, tagged with the interaction id. */
  onCancel(): void {
    const card = this.card();
    if (!card || this.disabled() || !this.actionable()) return;
    this.cancelled.emit(card.id);
  }
}
