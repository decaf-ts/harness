/**
 * @module harness-plugin-sdk/shared/webhook-path
 * @description Shared path rule for the GitHub webhook ingress.
 * @summary One contract used by the webhook plugin settings and the harness
 * public-ingress predicate: the exact lowercase `/webhooks/github/` prefix
 * plus one segment of letters, digits, `.`, `_` or `-`, excluding `.` and
 * `..`.
 */

/** Exact lowercase public webhook path prefix. */
export const WEBHOOK_PATH_PREFIX = "/webhooks/github/";

/** Allowed characters for the single webhook path segment. */
export const WEBHOOK_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

/** Full configured webhook path pattern (matches the manifest schema). */
export const WEBHOOK_PATH_PATTERN =
  /^\/webhooks\/github\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/;

/**
 * @description Extract the webhook path segment when the path follows the shared rule
 * @param {unknown} path - candidate configured or request webhook path.
 * @return {string | undefined} the segment, or `undefined` when invalid.
 * @function webhookPathSegment
 * @category Plugins
 */
export function webhookPathSegment(path: unknown): string | undefined {
  if (typeof path !== "string" || !path.startsWith(WEBHOOK_PATH_PREFIX)) {
    return undefined;
  }
  const segment = path.slice(WEBHOOK_PATH_PREFIX.length);
  if (segment === "." || segment === "..") return undefined;
  return WEBHOOK_PATH_SEGMENT_PATTERN.test(segment) ? segment : undefined;
}

/**
 * @description Whether a value is a valid configured webhook path
 * @param {unknown} path - candidate configured webhook path.
 * @return {boolean} true when the path follows the shared rule.
 * @function isWebhookPath
 * @category Plugins
 */
export function isWebhookPath(path: unknown): path is string {
  return webhookPathSegment(path) !== undefined;
}

/**
 * @description Parse a raw public ingress request URL with the shared path rule
 * @summary Rejects query strings, fragments, percent escapes, trailing slashes,
 * dot segments and any prefix spelling other than the exact lowercase one.
 * @param {unknown} rawUrl - raw request URL.
 * @return {string | undefined} the configured segment, or `undefined` when invalid.
 * @function parseWebhookIngressPath
 * @category Plugins
 */
export function parseWebhookIngressPath(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== "string") return undefined;
  if (rawUrl.includes("?") || rawUrl.includes("#") || rawUrl.includes("%")) {
    return undefined;
  }
  return webhookPathSegment(rawUrl);
}
