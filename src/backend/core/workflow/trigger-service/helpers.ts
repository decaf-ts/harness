import { createHash } from "node:crypto";
import { normalizeTiming } from "../../schedule/recurrence";
import type { ScheduleTiming } from "../../schedule/types";
import { HarnessError } from "../../../../shared/errors";
import type { WorkflowTriggerEvent } from "../models";
import { DATA_KEY, EVENT_DATA_MAX, FORBIDDEN_KEYS, INPUT_HEADER, NESTED_KEYS } from "./constants";

/** The name of the row of an event, unique for what happened. */
export function triggerEventId(workflowId: string, eventId: string): string {
  const digest = createHash("sha256")
    .update(`${workflowId}:${eventId}`)
    .digest("hex");
  return `trg-${digest.slice(0, 32)}`;
}

/** The id of the schedule row a workflow trigger by time owns. */
export function scheduleRowId(workflowId: string): string {
  return `workflow-${workflowId}`;
}

/** Whether the timing of the document differs from the one the schedule row holds. */
export function timingDiffers(
  timing: ScheduleTiming,
  current: ScheduleTiming,
  now: number
): boolean {
  let next: ScheduleTiming;
  try {
    next = normalizeTiming(timing, now);
  } catch {
    return true;
  }
  if (next.kind !== current.kind) return true;
  switch (next.kind) {
    case "at":
      return current.kind !== "at" || next.at !== current.at;
    case "every":
      return (
        current.kind !== "every" ||
        next.everySeconds !== current.everySeconds ||
        ((timing as { startAt?: unknown }).startAt !== undefined &&
          next.startAt !== current.startAt)
      );
    case "daily":
      return (
        current.kind !== "daily" ||
        next.time !== current.time ||
        next.timeZone !== current.timeZone
      );
    case "weekly":
      return (
        current.kind !== "weekly" ||
        next.time !== current.time ||
        next.timeZone !== current.timeZone ||
        next.weekdays.length !== current.weekdays.length ||
        next.weekdays.some((day, index) => day !== current.weekdays[index])
      );
    case "cron":
      return (
        current.kind !== "cron" ||
        next.expression !== current.expression ||
        next.timeZone !== current.timeZone
      );
    default:
      return true;
  }
}

/** A text value kept as it is; anything else that is allowed left out. */
function cleanValue(value: unknown): string | number | boolean | string[] | undefined {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  return undefined;
}

/** Own keys with an allowed name and value, made again key by key. */
function cleanRecord(input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!DATA_KEY.test(key) || FORBIDDEN_KEYS.has(key)) continue;
    const clean = cleanValue(value);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

/** Event data cleaned: allowed values, and one cleaned object under card, ticket or github. */
export function cleanData(input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!DATA_KEY.test(key) || FORBIDDEN_KEYS.has(key)) continue;
    if (NESTED_KEYS.has(key)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        out[key] = cleanRecord(value);
      }
      continue;
    }
    const clean = cleanValue(value);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

/** The variables an event gives a run: `{ id, kind, text, ...data }`, made key by key. */
export function eventVariables(row: WorkflowTriggerEvent): Record<string, unknown> {
  const variables: Record<string, unknown> = {};
  variables.id = row.eventId;
  variables.kind = row.kind;
  variables.text = row.text;
  for (const [key, value] of Object.entries(cleanData(row.data))) {
    variables[key] = value;
  }
  return variables;
}

/** The input of the run: that it is data, the text, and the data as JSON, cut to 8,000 characters. */
export function eventInput(row: WorkflowTriggerEvent): string {
  const json = JSON.stringify(cleanData(row.data), null, 2).slice(0, EVENT_DATA_MAX);
  return `${INPUT_HEADER}\n${row.text}\n${json}`;
}

/** A whole number from a query value, between 1 and `max`. */
export function pageNumber(
  value: unknown,
  name: string,
  max: number,
  absent: number
): number {
  if (value === undefined || value === "") return absent;
  const text = String(value);
  if (!/^\d+$/.test(text)) {
    throw new HarnessError(
      `"${name}" must be a whole number from 1 to ${max}`,
      "ValidationError",
      400
    );
  }
  const number = Number(text);
  if (Number.isInteger(number) && number >= 1 && number <= max) return number;
  throw new HarnessError(
    `"${name}" must be a whole number from 1 to ${max}`,
    "ValidationError",
    400
  );
}
