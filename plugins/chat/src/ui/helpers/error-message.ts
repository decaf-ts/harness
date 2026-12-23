/**
 * @module harness-chat/ui/helpers/error-message
 * @description Text of an unknown rejection.
 */
/** Extracts a readable message from an unknown rejection. */
export function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim().length > 0)
      return message;
  }
  return String(error);
}
