/** Normalize an unknown rejection into an Error suitable for the logger. */
export function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
