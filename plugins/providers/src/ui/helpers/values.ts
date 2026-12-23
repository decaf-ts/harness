/**
 * @module harness-providers/ui/helpers/values
 * @description Text read out of what the screen receives: a failed request and a field event.
 */

/** The text of a failed request. */
export function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The value of a library field event, or a bare value, as text. */
export function textOf(event: unknown): string {
  const value =
    event && typeof event === "object" && "value" in event
      ? (event as { value: unknown }).value
      : event;
  return value === null || value === undefined ? "" : String(value);
}
