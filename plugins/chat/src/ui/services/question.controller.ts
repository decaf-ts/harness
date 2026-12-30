/**
 * @module harness-chat/ui/services/question.controller
 * @description The question of the agent that waits for an answer in the dock above the composer.
 */
import { computed, signal } from "@angular/core";
import type { TerminalQuestionItem, TerminalQuestionResult } from "@decaf-ts/for-angular/terminal";
import type { HarnessChatHost } from "../components/chat/host";
import type { DcfHarnessChatComposerComponent } from "../components/composer/composer.component";
import { errorMessageOf } from "../helpers/error-message";

/** The parts of the chat the question reads and calls. */
export interface QuestionView {
  host(): HarnessChatHost;
  composer(): DcfHarnessChatComposerComponent | undefined;
  showCommandError(text: string): void;
}

/**
 * @description State and actions of the question shown by one chat
 * @class DcfHarnessChatQuestionController
 */
export class DcfHarnessChatQuestionController {
  /**
   * Question shown, or `null`; compared by interaction id, so a poll that brings the same one keeps what was
   * chosen. One request is shown at a time: the oldest, and the approval when both came together.
   */
  readonly shown = computed<{ id: string; items: TerminalQuestionItem[] } | null>(
    () => {
      const interaction = this.view.host().pendingQuestion();
      const items = interaction?.payload?.["questions"];
      if (!interaction || !Array.isArray(items) || !items.length) return null;
      const approval = this.view.host().pendingApproval();
      if (approval && approval.createdAt <= interaction.createdAt) return null;
      return { id: interaction.id, items: items as TerminalQuestionItem[] };
    },
    { equal: (a, b) => a?.id === b?.id }
  );
  /** Whether an answer is on its way; a second click must not answer twice. */
  readonly answering = signal(false);
  /** Whether the last press was the second one of a double click. */
  private repeatedPress = false;

  constructor(private readonly view: QuestionView) {}

  /** Remembers a double click: its second click could answer the next question. */
  handlePress(event: Event): void {
    this.repeatedPress = event instanceof MouseEvent && event.detail > 1;
  }

  /**
   * @description Send the answers of the question shown, or cancel it, and refocus the composer on success
   * @summary On a refusal the card keeps what was chosen and a toast says why.
   * @param {TerminalQuestionResult | null} answer - one answer per question, or `null` to cancel.
   * @return {Promise<void>}
   */
  async handleAnswer(answer: TerminalQuestionResult | null): Promise<void> {
    const question = this.shown();
    if (!question || this.answering() || this.repeatedPress) return;
    this.answering.set(true);
    try {
      await this.view.host().answerQuestion(question.id, answer);
      this.view.composer()?.focus();
    } catch (error) {
      this.view.showCommandError(errorMessageOf(error));
    } finally {
      this.answering.set(false);
    }
  }
}
