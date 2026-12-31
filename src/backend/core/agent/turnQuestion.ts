/**
 * @module core/agent/turnQuestion
 * @description The one owner of the end-of-turn question decision
 * @summary Decides, from the answer of a model, whether the harness must take one
 * more step with the tool choice forced to {@link ASK_USER_TOOL_NAME} instead of
 * ending the turn, and extracts the question sentence for the fallback card when
 * the forced step delivers no valid call.
 */
import type { LlmFinishReason } from "../llm/LlmService";
import { ASK_USER_TOOL_NAME } from "../interaction/tools";

const FENCE = /^\s*(```|~~~)/;
const QUOTE = /^\s*>/;
const INDENTED_CODE = /^(?: {4}|\t)/;
const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s+/;
const TRAILING_CLOSERS = /[*_~"'”’)\]}]+$/u;
const QUESTION_MARK = /[?？]/u;
const URL =
  /(?:https?:\/\/|www\.)[^\s<>()]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>()]*)?/giu;
const INLINE_CODE = /`[^`]*`/gu;
const SENTENCE_BOUNDARY = /[.!?。！？]["'”’)*_~]*\s+/gu;

interface Block {
  kind: "text" | "code" | "quote";
  lines: string[];
}

/**
 * @description What the loop knows when a model answered with no tool call
 * @summary Every reason the harness must not open the question card is one
 * boolean here, so the pure decision can be tested without the loop.
 */
export interface TurnQuestionInput {
  /** Text the model wrote in the answer. */
  text: string;
  /** Normalized finish reason of the answer. */
  finishReason: LlmFinishReason;
  /** Number of tool calls of the answer. */
  toolCalls: number;
  /** Whether the turn was cancelled or aborted. */
  aborted: boolean;
  cancelled: boolean;
  /** Steps already taken in the turn, the answer included. */
  steps: number;
  /** Step limit of the turn. */
  maxSteps: number;
  /** Canonical names of the tools offered to the turn. */
  offeredTools: readonly string[];
  /** Whether the provider runs its own tools (a CLI). */
  providerOwnTools: boolean;
  /** Whether a person can answer a question of this session. */
  askable: boolean;
  /** Whether a card of this turn was cancelled or left unanswered. */
  suppressed: boolean;
  /** Whether the agents settings allow the card to open on a question (on by default). */
  questionCardOnQuestion: boolean;
}

/**
 * @description Whether the harness forces the question card for this answer
 * @summary `force` is true only for a stopped answer with text and no tool
 * call, whose last paragraph ends with a question, when a person can answer,
 * the tool is offered and the turn may take one more step.
 */
export interface TurnQuestionDecision {
  force: boolean;
  question?: string;
}

function trimTrailingClosers(value: string): string {
  let out = value.trim();
  for (;;) {
    const next = out.replace(TRAILING_CLOSERS, "").trimEnd();
    if (next === out) return out;
    out = next;
  }
}

function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let fence: string | undefined;
  let current: Block | undefined;
  const push = (kind: Block["kind"], line: string): void => {
    if (!current || current.kind !== kind) {
      current = { kind, lines: [] };
      blocks.push(current);
    }
    current.lines.push(line);
  };
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const open = FENCE.exec(line);
    if (fence) {
      if (open && open[1] === fence) {
        fence = undefined;
        current = undefined;
      }
      continue;
    }
    if (open) {
      fence = open[1]!;
      current = { kind: "code", lines: [line] };
      blocks.push(current);
      continue;
    }
    if (line.trim().length === 0) {
      current = undefined;
      continue;
    }
    if (QUOTE.test(line)) {
      push("quote", line);
      continue;
    }
    if (INDENTED_CODE.test(line) && !LIST_MARKER.test(line)) {
      push("code", line);
      continue;
    }
    push("text", line);
  }
  return blocks;
}

function plainForDetection(line: string): string {
  return line.replace(INLINE_CODE, " ").replace(URL, " ");
}

function lastSentence(text: string): string {
  let start = 0;
  let match: RegExpExecArray | null;
  SENTENCE_BOUNDARY.lastIndex = 0;
  while ((match = SENTENCE_BOUNDARY.exec(text)) !== null) {
    start = match.index + match[0].length;
  }
  return trimTrailingClosers(text.slice(start));
}

/**
 * @description The question sentence a model ended its answer with, if any
 * @summary Only the last non-empty paragraph counts, joined across soft-wrapped
 * lines, or only its last list item when the paragraph ends with one. A `?` or
 * `？` ends a question unless it is inside a fenced or indented code block,
 * inline code, a quotation line or a URL (with or without scheme). The last
 * sentence after a statement ("Done? Only if you say so.") is not a question.
 * @param {string} text - the answer text of the model.
 * @return {string | undefined} the question sentence, trimmed of list markers,
 * emphasis and closing marks, or `undefined` when the answer asks nothing.
 * @function questionOf
 * @category Agent
 */
export function questionOf(text: string): string | undefined {
  if (typeof text !== "string" || text.length === 0) return undefined;
  const block = blocksOf(text).at(-1);
  if (!block || block.kind !== "text") return undefined;
  const lines = block.lines.filter((line) => line.trim().length > 0);
  if (lines.length === 0) return undefined;
  let lastItem = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (LIST_MARKER.test(lines[index])) lastItem = index;
  }
  const segment = lastItem >= 0 ? lines.slice(lastItem) : lines;
  const joined = segment.map((line) => line.trim()).join(" ");
  const detected = trimTrailingClosers(plainForDetection(joined).trim());
  if (detected.length === 0) return undefined;
  if (!QUESTION_MARK.test(detected.at(-1)!)) return undefined;
  const cleaned = joined
    .replace(LIST_MARKER, "")
    .replace(/^[*_~]+/, "")
    .trim();
  return lastSentence(cleaned) || cleaned;
}

/**
 * @description Decide whether the end of an answer forces the question card
 * @summary One place owns the rule: the switch of the agents settings is on,
 * the model answered with text and no tool call, the turn is not cancelled,
 * failed or capped, a person can answer, the provider does not run its own
 * tools, the tool is offered and no card of this turn was cancelled.
 * @param {TurnQuestionInput} input - what the loop knows about the answer.
 * @return {TurnQuestionDecision} whether to force the next step, and its question.
 * @function decideTurnQuestion
 * @category Agent
 */
export function decideTurnQuestion(
  input: TurnQuestionInput
): TurnQuestionDecision {
  if (
    input.questionCardOnQuestion === false ||
    input.aborted ||
    input.cancelled ||
    input.suppressed
  ) {
    return { force: false };
  }
  if (input.finishReason !== "stop") return { force: false };
  if (input.toolCalls > 0) return { force: false };
  if (input.steps >= input.maxSteps) return { force: false };
  if (input.providerOwnTools) return { force: false };
  if (!input.askable) return { force: false };
  const offersAskUser = input.offeredTools.some(
    (name) => name === ASK_USER_TOOL_NAME || name === "ask_user_question"
  );
  if (!offersAskUser) return { force: false };
  const question = questionOf(input.text);
  return question ? { force: true, question } : { force: false };
}
