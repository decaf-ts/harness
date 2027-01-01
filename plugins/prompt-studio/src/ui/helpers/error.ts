/**
 * @module harness-prompt-studio/ui/helpers/error
 * @description Turns a refusal of the Prompt Studio client or the server into text for the screen.
 */

/**
 * Removes the internal class and status prefixes every harness error message carries
 * (`[PromptStudioConflictError][409] ...`, `[PromptStudioConflictError] 409 | ...`).
 */
function withoutPrefix(value: string): string {
  return value.replace(/^(?:\s*\[[^\]]*\]\s*(?:\d+\s*\|\s*)?)+/, "").trim();
}

/**
 * @description Message of a refusal, without internal prefixes
 * @param {unknown} error - the refusal caught.
 * @param {string} fallback - text shown when the refusal carries no message (already translated).
 * @return {string} the detail of the refusal, else its cleaned message, else `fallback`.
 * @function promptStudioErrorMessage
 */
export function promptStudioErrorMessage(error: unknown, fallback: string): string {
  const candidates: unknown[] = [
    (error as { detail?: unknown } | null)?.detail,
    error instanceof Error ? error.message : typeof error === "string" ? error : undefined,
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const text = withoutPrefix(candidate);
    if (text.length) return text;
  }
  return fallback;
}
