/**
 * @module harness-agents/ui/helpers/values
 * @description Text, initials and failure reasons read out of what the screen receives.
 */
import { harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";

/**
 * @description Read the value of a library field event, or a bare value, as text
 * @param {unknown} event - the event detail (`{ value }`) or a bare value.
 * @return {string} the normalized text; empty for `null` and `undefined`.
 * @function textOf
 */
export function textOf(event: unknown): string {
  const value = event && typeof event === "object" && "value" in event ? (event as { value?: unknown }).value : event;
  return value === null || value === undefined ? "" : String(value);
}

/**
 * @description Initials of an agent name, for its avatar
 * @summary The first letters of the first two words (`"Code Reviewer"` → `"CR"`), or the first two
 * letters of a single word (`"Reviewer"` → `"RE"`). An empty name gives `"–"`.
 * @param {string} name - the agent name.
 * @return {string} the initials, in capitals.
 * @function initialsOf
 */
export function initialsOf(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "–";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Anything that turns a translation key into text. */
export interface Translator {
  instant(key: string, params?: Record<string, unknown>): string;
}

/** What the browsers and the time limit say when the server did not answer. */
const NO_ANSWER = /failed to fetch|networkerror|load failed|fetch failed|did not answer in \d+ seconds/i;

/**
 * @description Readable reason of a refused request, as one sentence
 * @summary The browser text of no answer becomes the translated sentence of the settings; every
 * other reason keeps the server text and ends with one full stop.
 * @param {unknown} error - what the request rejected with.
 * @param {Translator} [translate] - translator of the page, for the no-answer sentence.
 * @return {string} the text the screen shows.
 * @function reasonOf
 */
export function reasonOf(error: unknown, translate?: Translator): string {
  const raw = harnessErrorMessage(error).replace(/^(?:\[[^\]]*\]\s*)+/, "").trim();
  if (!raw) return "";
  if (NO_ANSWER.test(raw)) return translate ? translate.instant("settings.failure.offline") : raw;
  return raw;
}

/**
 * @description A reason as one sentence ending with one full stop
 * @param {string} text - readable reason.
 * @return {string} the text with one full stop at its end; empty stays empty.
 * @function sentence
 */
export function sentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * @description Read a number of a library field event, at least a minimum, or the fallback
 * @param {unknown} value - field event or bare value.
 * @param {number} fallback - value when the number is absent or too small.
 * @param {number} [min] - smallest accepted number; 1 by default.
 * @return {number} the whole number.
 * @function numberOf
 */
export function numberOf(value: unknown, fallback: number, min = 1): number {
  const parsed = Number(textOf(value));
  return Number.isFinite(parsed) && parsed >= min ? Math.trunc(parsed) : fallback;
}
