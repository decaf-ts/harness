/**
 * @module harness-agents/ui/helpers/values
 * @description Text, initials and failure reasons read out of what the screen receives.
 */
import { harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import { AGENT_PROFILE_LIMITS } from "@decaf-ts/harness/shared";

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

/** A field refused on screen before sending, with its sentence. */
export interface FieldRefusal {
  readonly field: string;
  readonly message: string;
}

/**
 * @description Refusals of the known limits of an agent change, in the language of the page
 * @summary Checks every limited field present in the change (name, role, department, description,
 * instructions, notes, handoff and output limit) and returns one sentence for each refused field.
 * @param {Record<string, unknown>} change - fields to validate, as the request would send them.
 * @param {Translator} translate - translator of the page.
 * @return {readonly FieldRefusal[]} refusals in field order; empty when all fit.
 * @function fieldRefusals
 */
export function fieldRefusals(change: Record<string, unknown>, translate: Translator): FieldRefusal[] {
  const refusals: FieldRefusal[] = [];
  const limits: ReadonlyArray<{
    readonly field: "name" | "role" | "department" | "description" | "persona" | "memory" | "handoff";
    readonly label: string;
    readonly max: number;
    readonly required?: boolean;
  }> = [
    { field: "name", label: "agents.field.name", max: AGENT_PROFILE_LIMITS.name.max, required: true },
    { field: "role", label: "agents.field.role", max: AGENT_PROFILE_LIMITS.role.max },
    { field: "department", label: "agents.field.department", max: AGENT_PROFILE_LIMITS.department.max },
    { field: "description", label: "agents.field.description", max: AGENT_PROFILE_LIMITS.description.max },
    { field: "persona", label: "agents.field.persona", max: AGENT_PROFILE_LIMITS.persona.max },
    { field: "memory", label: "agents.field.memory", max: AGENT_PROFILE_LIMITS.memory.max },
    { field: "handoff", label: "agents.field.handoff", max: AGENT_PROFILE_LIMITS.handoff.max },
  ];
  for (const limit of limits) {
    if (!Object.prototype.hasOwnProperty.call(change, limit.field)) continue;
    const value = change[limit.field];
    if (value === null || value === undefined || typeof value !== "string") continue;
    const trimmed = value.trim();
    if (limit.required && !trimmed.length) {
      refusals.push({ field: limit.field, message: translate.instant("agents.field.nameRequired") });
      continue;
    }
    if (trimmed.length > limit.max) {
      refusals.push({
        field: limit.field,
        message: translate.instant("agents.field.tooLong", {
          field: translate.instant(limit.label),
          max: limit.max,
        }),
      });
    }
  }
  if (Object.prototype.hasOwnProperty.call(change, "maxTokens")) {
    const value = change["maxTokens"];
    if (value !== null && value !== undefined) {
      const min = AGENT_PROFILE_LIMITS.maxTokens.min;
      const max = AGENT_PROFILE_LIMITS.maxTokens.max;
      if (typeof value !== "number" || !Number.isSafeInteger(value)) {
        refusals.push({ field: "maxTokens", message: translate.instant("agents.field.maxTokensWhole") });
      } else if (value < min) {
        refusals.push({ field: "maxTokens", message: translate.instant("agents.field.maxTokensMin") });
      } else if (value > max) {
        refusals.push({ field: "maxTokens", message: translate.instant("agents.field.maxTokensMax", { max }) });
      }
    }
  }
  return refusals;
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
