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

/**
 * @description Readable reason of a refused request
 * @param {unknown} error - what the request rejected with.
 * @return {string} the text the screen shows.
 * @function reasonOf
 */
export function reasonOf(error: unknown): string {
  return harnessErrorMessage(error).replace(/^(?:\[[^\]]*\]\s*)+/, "");
}
