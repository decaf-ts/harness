/**
 * Pure projection and validation core for composer question cards.
 *
 * A pending agent question (ask-user) is projected into a card the composer can
 * render inline. The module normalizes the wire payload defensively, derives
 * expiry, and validates/submits structured answers without touching the DOM.
 */
import type {
  TerminalQuestionAnswer,
  TerminalQuestionItem,
  TerminalQuestionOption,
  TerminalQuestionResult,
} from "@decaf-ts/for-angular/terminal";

/** Wire snapshot shape for a terminal interaction (subset the composer needs). */
export interface ComposerQuestionSnapshotLike {
  id: string;
  sessionId: string;
  kind: string;
  status: string;
  payload: Record<string, unknown>;
  answer?: Record<string, unknown>;
  reason?: string;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number;
}

/** Projected question card rendered by the composer. */
export interface ComposerQuestionCard {
  /** Interaction id. */
  id: string;
  /** Session the question belongs to. */
  sessionId: string;
  /** Interaction status copied from the wire snapshot. */
  status: string;
  /** Normalized questions (always at least one). */
  questions: TerminalQuestionItem[];
  /** Creation timestamp (epoch ms). */
  createdAt: number;
  /** Last update timestamp (epoch ms). */
  updatedAt: number;
  /** Expiry timestamp (epoch ms), when the question times out. */
  expiresAt?: number;
  /** Whether the question is a plan-review prompt. */
  planReview: boolean;
  /** Whether the card is past its expiry. */
  expired: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function normalizeOption(value: unknown): TerminalQuestionOption | null {
  if (typeof value === "string" && value.trim().length > 0) {
    return { label: value.trim() };
  }
  const record = asRecord(value);
  if (!record) return null;
  const label =
    typeof record["label"] === "string" ? record["label"].trim() : "";
  if (!label) return null;
  const description =
    typeof record["description"] === "string"
      ? record["description"]
      : undefined;
  return description ? { label, description } : { label };
}

function normalizeQuestion(value: unknown): TerminalQuestionItem | null {
  const record = asRecord(value);
  if (!record) return null;
  const question =
    typeof record["question"] === "string" ? record["question"].trim() : "";
  if (!question) return null;
  const header =
    typeof record["header"] === "string" ? record["header"] : undefined;
  const rawOptions = Array.isArray(record["options"]) ? record["options"] : [];
  const options = rawOptions
    .map((option) => normalizeOption(option))
    .filter((option): option is TerminalQuestionOption => option !== null);
  return {
    question,
    ...(header ? { header } : {}),
    ...(options.length > 0 ? { options } : {}),
    ...(record["multiSelect"] === true ? { multiSelect: true } : {}),
    ...(record["secret"] === true ? { secret: true } : {}),
  };
}

/**
 * Normalize the `questions` array inside a question payload.
 *
 * Accepts option objects or bare label strings, and drops malformed entries.
 *
 * @param payload - Raw interaction payload.
 * @returns Normalized questions (possibly empty).
 */
export function composerQuestionsOfPayload(
  payload: Record<string, unknown> | undefined
): TerminalQuestionItem[] {
  if (!payload) return [];
  const raw = Array.isArray(payload["questions"]) ? payload["questions"] : [];
  return raw
    .map((question) => normalizeQuestion(question))
    .filter((question): question is TerminalQuestionItem => question !== null);
}

/** Whether a card is still awaiting an answer. */
export function isComposerQuestionActionable(
  card: ComposerQuestionCard,
  now: number = Date.now()
): boolean {
  return card.status === "pending" && !composerQuestionExpired(card, now);
}

/** Whether a card has passed its expiry. */
export function composerQuestionExpired(
  card: Pick<ComposerQuestionCard, "expiresAt">,
  now: number = Date.now()
): boolean {
  return typeof card.expiresAt === "number" && card.expiresAt <= now;
}

/** Remaining milliseconds before expiry, or `null` when the card never expires. */
export function composerQuestionRemainingMs(
  card: Pick<ComposerQuestionCard, "expiresAt">,
  now: number = Date.now()
): number | null {
  if (typeof card.expiresAt !== "number") return null;
  return Math.max(0, card.expiresAt - now);
}

/** Human-readable countdown (`1m 05s`, `42s`, `0s`). */
export function formatComposerQuestionCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
}

/**
 * Project a wire snapshot into a question card.
 *
 * @param snapshot - Wire interaction snapshot.
 * @param now - Clock used to derive expiry.
 * @returns The card, or `null` when the snapshot is not a question with questions.
 */
export function composerQuestionCard(
  snapshot: ComposerQuestionSnapshotLike,
  now: number = Date.now()
): ComposerQuestionCard | null {
  if (snapshot.kind !== "question") return null;
  const questions = composerQuestionsOfPayload(snapshot.payload);
  if (questions.length === 0) return null;
  const planReview =
    snapshot.payload["planReview"] === true ||
    snapshot.payload["kind"] === "plan-review";
  const card: ComposerQuestionCard = {
    id: snapshot.id,
    sessionId: snapshot.sessionId,
    status: snapshot.status,
    questions,
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
    ...(typeof snapshot.expiresAt === "number"
      ? { expiresAt: snapshot.expiresAt }
      : {}),
    planReview,
    expired: false,
  };
  card.expired = composerQuestionExpired(card, now);
  return card;
}

/**
 * Project many snapshots, dropping non-questions and malformed payloads.
 * Actionable pending questions are returned first, then the rest by creation.
 *
 * @param snapshots - Wire snapshots.
 * @param now - Clock used to derive expiry.
 * @returns Projected cards.
 */
export function composerQuestionCards(
  snapshots: readonly ComposerQuestionSnapshotLike[],
  now: number = Date.now()
): ComposerQuestionCard[] {
  return snapshots
    .map((snapshot) => composerQuestionCard(snapshot, now))
    .filter((card): card is ComposerQuestionCard => card !== null)
    .sort((a, b) => {
      const actionable =
        Number(isComposerQuestionActionable(b, now)) -
        Number(isComposerQuestionActionable(a, now));
      if (actionable !== 0) return actionable;
      return a.createdAt - b.createdAt;
    });
}

/**
 * The next actionable question to surface, or `null`.
 *
 * @param cards - Projected cards.
 * @param now - Clock used to derive expiry.
 * @returns The first actionable card or `null`.
 */
export function nextComposerQuestion(
  cards: readonly ComposerQuestionCard[],
  now: number = Date.now()
): ComposerQuestionCard | null {
  return cards.find((card) => isComposerQuestionActionable(card, now)) ?? null;
}

/**
 * Whether every question has either a selection or custom text.
 *
 * @param card - Card to validate.
 * @param selections - Selected labels per question.
 * @param customs - Custom text per question.
 * @returns True when the answer is complete.
 */
export function validateComposerQuestionAnswers(
  card: ComposerQuestionCard,
  selections: readonly (readonly string[])[],
  customs: readonly string[]
): boolean {
  return card.questions.every((_question, index) => {
    const selected = selections[index] ?? [];
    const custom = (customs[index] ?? "").trim();
    return selected.length > 0 || custom.length > 0;
  });
}

/**
 * Build a structured answer for a card.
 *
 * @param card - Card being answered.
 * @param selections - Selected labels per question.
 * @param customs - Custom text per question.
 * @returns The answer payload, or `null` when incomplete.
 */
export function buildComposerQuestionAnswer(
  card: ComposerQuestionCard,
  selections: readonly (readonly string[])[],
  customs: readonly string[]
): TerminalQuestionResult | null {
  if (!validateComposerQuestionAnswers(card, selections, customs)) return null;
  const answers: TerminalQuestionAnswer[] = card.questions.map(
    (_question, index) => {
      const selected = [...(selections[index] ?? [])];
      const custom = (customs[index] ?? "").trim();
      return custom ? { selected, custom } : { selected };
    }
  );
  return { answers };
}
