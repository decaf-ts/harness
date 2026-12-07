/**
 * Pure trigger-detection core for the harness composer.
 *
 * Recognises the `/` command trigger and the `@` reference trigger from the
 * draft text and caret offset, with the same word-boundary and URL carve-outs
 * the upstream web client uses. No Angular, DOM, or framework imports so the
 * rules are directly unit-testable.
 */

/** Trigger character a composer source binds to. */
export type ComposerTriggerChar = "/" | "@";

/** Where the trigger token sits in the draft. */
export type ComposerTriggerPosition = "leading" | "inline";

/** Availability tier derived from the input phase. */
export type ComposerTriggerTier = "plain" | "claimed" | "frozen";

/** Trigger availability guard. `claimed` suppresses `/`; `frozen` suppresses both. */
export interface ComposerTriggerGuard {
  tier: ComposerTriggerTier;
}

/** A live trigger token under the caret. */
export interface ComposerTriggerHit {
  /** Trigger character. */
  trigger: ComposerTriggerChar;
  /** Text between the trigger character and the caret (query, not including the char). */
  query: string;
  /** True only for an open quoted `@` token. */
  quoted: boolean;
  /** `leading` when the trimmed draft starts at the trigger, otherwise `inline`. */
  position: ComposerTriggerPosition;
  /** Inclusive index of the trigger character. */
  start: number;
  /** Exclusive caret offset (end of the query). */
  end: number;
}

/** Result of rewriting a draft after a trigger token is consumed. */
export interface ComposerTriggerReplacement {
  /** New draft text. */
  value: string;
  /** Caret offset to restore after the replacement. */
  caret: number;
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;
const WHITESPACE = /\s/u;
const UNQUOTED_BODY = /[\s@]/u;

const DEFAULT_GUARD: ComposerTriggerGuard = { tier: "plain" };

function isWordChar(char: string): boolean {
  return WORD_CHAR.test(char);
}

function isWhitespace(char: string): boolean {
  return WHITESPACE.test(char);
}

/**
 * Word-boundary rule shared by both triggers: a trigger opens at the start of
 * the draft, after whitespace, or after punctuation, but never directly after
 * a word character (`user@host` stays a plain email).
 */
function boundaryOk(draft: string, index: number): boolean {
  if (index <= 0) return true;
  const prev = draft.charAt(index - 1);
  if (isWhitespace(prev)) return true;
  return !isWordChar(prev);
}

/** Slash-specific carve-outs that keep `/` dead inside URLs. */
function slashBoundaryOk(draft: string, index: number): boolean {
  if (!boundaryOk(draft, index)) return false;
  const prev = draft.charAt(index - 1);
  if (prev === "/") return false;
  if (prev === ":" && index >= 2 && !isWhitespace(draft.charAt(index - 2))) {
    return false;
  }
  return true;
}

function positionAt(draft: string, start: number): ComposerTriggerPosition {
  return draft.search(/\S/) === start ? "leading" : "inline";
}

function quotedAtHit(
  draft: string,
  start: number,
  caret: number,
  quote: string
): ComposerTriggerHit | null {
  const bodyStart = start + 2;
  if (caret < bodyStart) return null;
  const body = draft.slice(bodyStart, caret);
  if (body.includes(quote)) return null;
  return {
    trigger: "@",
    query: body,
    quoted: true,
    position: positionAt(draft, start),
    start,
    end: caret,
  };
}

function detectAtToken(
  draft: string,
  caret: number
): ComposerTriggerHit | null {
  for (let index = caret - 1; index >= 0; index -= 1) {
    const char = draft.charAt(index);
    if (char === "@") {
      if (!boundaryOk(draft, index)) return null;
      const after = draft.charAt(index + 1);
      if (after === '"' || after === "'") {
        return quotedAtHit(draft, index, caret, after);
      }
      const body = draft.slice(index + 1, caret);
      if (UNQUOTED_BODY.test(body)) return null;
      return {
        trigger: "@",
        query: body,
        quoted: false,
        position: positionAt(draft, index),
        start: index,
        end: caret,
      };
    }
    if (isWhitespace(char)) break;
  }
  for (let index = caret - 1; index >= 1; index -= 1) {
    const char = draft.charAt(index);
    if ((char === '"' || char === "'") && draft.charAt(index - 1) === "@") {
      if (!boundaryOk(draft, index - 1)) return null;
      return quotedAtHit(draft, index - 1, caret, char);
    }
  }
  return null;
}

function detectSlashToken(
  draft: string,
  caret: number
): ComposerTriggerHit | null {
  for (let index = caret - 1; index >= 0; index -= 1) {
    const char = draft.charAt(index);
    if (isWhitespace(char)) return null;
    if (char !== "/") continue;
    if (!slashBoundaryOk(draft, index)) continue;
    return {
      trigger: "/",
      query: draft.slice(index + 1, caret),
      quoted: false,
      position: positionAt(draft, index),
      start: index,
      end: caret,
    };
  }
  return null;
}

/**
 * Detect a live trigger token ending at the caret.
 *
 * `@` is checked first (it may be quoted); `/` is then checked unless the guard
 * tier is `claimed`. `frozen` disables both. The query is the exact text
 * between the trigger character and the caret.
 *
 * @param draft - Full composer draft text.
 * @param caret - Caret offset into `draft`.
 * @param guard - Availability tier; defaults to `plain`.
 * @returns The detected hit, or `null` when no live trigger is under the caret.
 */
export function detectComposerTrigger(
  draft: string,
  caret: number,
  guard: ComposerTriggerGuard = DEFAULT_GUARD
): ComposerTriggerHit | null {
  if (guard.tier === "frozen") return null;
  if (caret < 0 || caret > draft.length) return null;
  const at = detectAtToken(draft, caret);
  if (at) return at;
  if (guard.tier === "claimed") return null;
  return detectSlashToken(draft, caret);
}

/**
 * Replace a detected trigger token span with new text.
 *
 * @param draft - Current draft.
 * @param hit - Trigger hit whose `start`/`end` delineate the token.
 * @param replacement - Text written in place of the token (e.g. `@src/index.ts `).
 * @returns The new draft and the caret offset after the replacement.
 */
export function applyComposerTrigger(
  draft: string,
  hit: Pick<ComposerTriggerHit, "start" | "end">,
  replacement: string
): ComposerTriggerReplacement {
  const start = Math.max(0, Math.min(hit.start, draft.length));
  const end = Math.max(start, Math.min(hit.end, draft.length));
  const value = draft.slice(0, start) + replacement + draft.slice(end);
  return { value, caret: start + replacement.length };
}

/**
 * Whether the trigger hit contains the given candidate name exactly.
 *
 * @param hit - Trigger hit.
 * @param name - Candidate name (without the trigger character).
 * @returns True when the query equals the name.
 */
export function isExactComposerTrigger(
  hit: ComposerTriggerHit,
  name: string
): boolean {
  return hit.query === name;
}
