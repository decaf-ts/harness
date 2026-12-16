import { HarnessError } from "@decaf-ts/harness/shared";

/** Normalize an unknown rejection into an Error suitable for the logger. */
export function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Detect the "surface disabled" 404 the API client reports.
 * `HarnessApiClient.request()` re-wraps every HTTP failure (including a 404)
 * as a mapped {@link HarnessError}, so a component must test the mapped error
 * and not a raw `HttpErrorResponse`.
 */
export function isNotFound(error: unknown): boolean {
  return error instanceof HarnessError && error.code === 404;
}
