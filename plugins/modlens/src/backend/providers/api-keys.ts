import { ModlensProviderError } from "../../shared/errors.js";

/**
 * @description Split a configured key setting into individual keys
 * @summary Trims a comma-separated list and drops empty entries, so the service
 * can try each key in order.
 * @param {string | undefined | null} value - raw key setting.
 * @returns {string[]} non-empty keys.
 * @function splitApiKeys
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function splitApiKeys(value: string | undefined | null): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
}

/**
 * @description Classified cooldown for an API-key failure
 * @summary `none` for auth failures without quota evidence, `default` for a
 * rate/quota reset, and `monthly` for monthly quota exhaustion.
 * @typedef QuotaCooldownKind
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export type QuotaCooldownKind = "none" | "default" | "monthly";

/**
 * @description Provider failure attributed to the API key or its quota
 * @summary Extends {@link ModlensProviderError}; carries the classified
 * `quotaCooldown` and the parsed `resetAfterMs` so the caller can decide to
 * retry another key or wait.
 * @param {string} message - the failure message.
 * @param {Object} [options] - quota classification.
 * @class ApiKeyFailureError
 * @extends ModlensProviderError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export class ApiKeyFailureError extends ModlensProviderError {
  readonly quotaCooldown: QuotaCooldownKind;
  readonly resetAfterMs: number | null;

  constructor(
    message: string,
    options?: { quotaCooldown?: QuotaCooldownKind; resetAfterMs?: number | null }
  ) {
    super(message, "ApiKeyFailureError");
    this.quotaCooldown = options?.quotaCooldown ?? "none";
    this.resetAfterMs = options?.resetAfterMs ?? null;
  }
}

/**
 * @description Test whether an error is an API-key failure
 * @param {unknown} error - candidate failure.
 * @returns {boolean} `true` when it is an {@link ApiKeyFailureError}.
 * @function isApiKeyFailure
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function isApiKeyFailure(error: unknown): error is ApiKeyFailureError {
  return error instanceof ApiKeyFailureError;
}

const QUOTA_FAILURE_PATTERNS = [
  /\bquota\b/i,
  /\bpayment required\b/i,
  /\b(?:out of|insufficient|not enough)\s+(?:account\s+)?(?:balance|credits?)\b/i,
  /\b(?:balance|credits?)\s+(?:is\s+)?(?:insufficient|exhausted|depleted|empty|too low|used up)\b/i,
  /\b(?:credit|usage)\s+(?:limit|cap)\s+(?:reached|exceeded)\b/i,
];

/**
 * @description Detect quota or balance exhaustion in provider text
 * @param {string} message - provider error text.
 * @returns {boolean} `true` when the text describes a quota/credit failure.
 * @function isQuotaFailureMessage
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function isQuotaFailureMessage(message: string): boolean {
  return QUOTA_FAILURE_PATTERNS.some((pattern) => pattern.test(message));
}

/**
 * @description Parse a provider "Resets in ..." duration
 * @summary Supports hour, minute and second components and returns
 * milliseconds, or `null` when no duration is present.
 * @param {string} message - provider error text.
 * @returns {number | null} reset delay in milliseconds, or `null`.
 * @function parseResetDuration
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function parseResetDuration(message: string): number | null {
  const match = /Resets? in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i.exec(message);
  if (!match || (!match[1] && !match[2] && !match[3])) {
    return null;
  }
  const hours = Number.parseInt(match[1] ?? "0", 10);
  const minutes = Number.parseInt(match[2] ?? "0", 10);
  const seconds = Number.parseInt(match[3] ?? "0", 10);
  return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

/**
 * @description Map an HTTP status and detail into a provider error
 * @summary `5xx` becomes a generic provider failure; `432`/`433` become
 * monthly-quota key failures; `401`, `403`, `429` and quota text become key
 * failures with the matching cooldown. Other statuses become generic
 * provider errors.
 * @param {number} status - HTTP status code.
 * @param {string} message - error message to attach.
 * @param {string} [detail=""] - provider response detail used for classification.
 * @returns {Error} a {@link ModlensProviderError} or {@link ApiKeyFailureError}.
 * @function errorFromApiStatus
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function errorFromApiStatus(
  status: number,
  message: string,
  detail = ""
): Error {
  const resetAfterMs = parseResetDuration(detail);
  if (status >= 500) {
    return new ModlensProviderError(message);
  }
  if (status === 432 || status === 433) {
    return new ApiKeyFailureError(message, {
      quotaCooldown: "monthly",
      resetAfterMs,
    });
  }
  if (
    status === 401 ||
    status === 403 ||
    status === 429 ||
    isQuotaFailureMessage(detail)
  ) {
    const quotaClass = isQuotaFailureMessage(detail) || resetAfterMs !== null;
    return new ApiKeyFailureError(message, {
      quotaCooldown: quotaClass ? "default" : "none",
      resetAfterMs,
    });
  }
  return new ModlensProviderError(message);
}
