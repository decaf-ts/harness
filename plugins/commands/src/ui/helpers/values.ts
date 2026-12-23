/**
 * @module harness-commands/ui/helpers/values
 * @description Text read out of what the screen receives.
 */

/** The value of a library field event, or a bare value, as text. */
export function textOf(event: unknown): string {
  const value = event && typeof event === "object" && "value" in event ? event.value : event;
  return value === null || value === undefined ? "" : String(value);
}
