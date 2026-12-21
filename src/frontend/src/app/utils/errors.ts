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

/**
 * @description Extracts the numeric HTTP status from a mapped harness error
 * @param {unknown} error - rejection value to inspect.
 * @return {number | undefined} the status code, when present.
 * @function errorStatus
 */
export function errorStatus(error: unknown): number | undefined {
  return error instanceof HarnessError && typeof error.code === "number"
    ? error.code
    : undefined;
}

/**
 * @description Tests whether a rejection represents an HTTP 409 conflict
 * @param {unknown} error - rejection value to inspect.
 * @return {boolean} true for a mapped 409 error.
 * @function isConflict
 */
export function isConflict(error: unknown): boolean {
  return errorStatus(error) === 409;
}

/**
 * @description Tests whether a rejection represents a creator preview digest mismatch
 * @param {unknown} error - rejection value to inspect.
 * @return {boolean} true for a conflict or error naming `CreatorPreviewDigestMismatch`.
 * @function isDigestMismatch
 */
export function isDigestMismatch(error: unknown): boolean {
  const message = asError(error).message;
  return (
    isConflict(error) &&
    /digest/i.test(message)
  ) || /CreatorPreviewDigestMismatch/i.test(message);
}

/**
 * @description Tests whether a rejection reports an unavailable approval channel
 * @param {unknown} error - rejection value to inspect.
 * @return {boolean} true when the error names `APPROVAL_UNAVAILABLE` or equivalent.
 * @function isApprovalUnavailable
 */
export function isApprovalUnavailable(error: unknown): boolean {
  const message = asError(error).message;
  return (
    /APPROVAL_UNAVAILABLE/i.test(message) ||
    /approval (?:channel )?(?:is )?unavailable/i.test(message)
  );
}

/**
 * @description Tests whether a rejection represents an HTTP 401 unauthorized response
 * @param {unknown} error - rejection value to inspect.
 * @return {boolean} true for a mapped 401 error.
 * @function isUnauthorized
 */
export function isUnauthorized(error: unknown): boolean {
  return errorStatus(error) === 401;
}

/**
 * @description Tests whether a rejection represents an HTTP 403 forbidden response
 * @param {unknown} error - rejection value to inspect.
 * @return {boolean} true for a mapped 403 error.
 * @function isForbidden
 */
export function isForbidden(error: unknown): boolean {
  return errorStatus(error) === 403;
}

/**
 * @description Tests whether a rejection reports a missing, invalid, or replayed human approval credential
 * @param {unknown} error - rejection value to inspect.
 * @return {boolean} true for a 401/403 or an approval credential rejection message.
 * @function isApprovalUnauthorized
 */
export function isApprovalUnauthorized(error: unknown): boolean {
  const status = errorStatus(error);
  if (status === 401 || status === 403) return true;
  const message = asError(error).message;
  return (
    /ApprovalUnauthorizedError/i.test(message) ||
    /HarnessApprovalCredentialError/i.test(message) ||
    /valid human approval credential/i.test(message) ||
    /human approval (?:requires|credential)/i.test(message)
  );
}

/**
 * @description Tests whether a rejection reports an expired or already-consumed approval credential or nonce
 * @param {unknown} error - rejection value to inspect.
 * @return {boolean} true when the error indicates expiry, replay, or nonce reuse.
 * @function isApprovalCredentialExpired
 */
export function isApprovalCredentialExpired(error: unknown): boolean {
  const message = asError(error).message;
  return (
    /expired/i.test(message) ||
    /one-time approval nonce/i.test(message) ||
    /nonce (?:was )?(?:already )?(?:used|reused|consumed)/i.test(message) ||
    /replay/i.test(message)
  );
}

/**
 * @description Resolves the i18n error key for a human approval rejection
 * @param {unknown} error - rejection value to classify.
 * @return {string | null} the expired or unauthorized approval error key, or `null` for other rejections.
 * @function approvalErrorKey
 */
export function approvalErrorKey(error: unknown): string | null {
  if (!isApprovalUnauthorized(error)) return null;
  return isApprovalCredentialExpired(error)
    ? "harness.approvals.errors.expired"
    : "harness.approvals.errors.unauthorized";
}
