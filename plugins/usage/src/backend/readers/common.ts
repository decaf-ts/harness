/**
 * @module harness-usage/backend/readers/common
 * @description The shape of a reader and how it takes values from a body it does not trust.
 */
import type { UsageAccount } from "../../shared/accounts";

/**
 * @description What a reader took from the body of a provider
 * @typeDef Reading
 * @memberOf module:harness-usage/backend/readers/common
 */
export type Reading = Pick<UsageAccount, "balance" | "windows" | "plan">;

/**
 * @description How to ask one provider about its account and read what it answers
 * @interface AccountReader
 * @memberOf module:harness-usage/backend/readers/common
 */
export interface AccountReader {
  /** Hosts it serves, compared whole. */
  hosts: readonly string[];
  /** Path asked in the origin of the registered address. */
  path: string;
  /** `raw` sends the key alone in `Authorization`, without `Bearer`. */
  auth?: "raw";
  /** `undefined` when a number it needs is missing. */
  read(body: unknown): Reading | undefined;
}

/** A finite number, also written as text; anything else is missing, never zero. */
export function number(value: unknown): number | undefined {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

export function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** The moment as an ISO date; `null` when it is absent or not a date. */
export function moment(value: unknown): string | null {
  if ((typeof value !== "string" && typeof value !== "number") || !value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Inside 0 and 100, with one decimal. */
export function percent(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}
