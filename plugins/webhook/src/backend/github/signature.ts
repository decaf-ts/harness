/**
 * @module harness-webhook/backend/github/signature
 * @description GitHub webhook signature and header rules.
 * @summary Pure helpers verifying `X-Hub-Signature-256` over the exact raw body
 * bytes with `timingSafeEqual`, checking the JSON content type and reading
 * unambiguous request headers.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** Signature header carrying the HMAC-SHA256 of the raw body. */
export const GITHUB_SIGNATURE_HEADER = "x-hub-signature-256";
/** Delivery identifier header. */
export const GITHUB_DELIVERY_HEADER = "x-github-delivery";
/** Provider event name header. */
export const GITHUB_EVENT_HEADER = "x-github-event";

/**
 * @description Whether a Content-Type names JSON with at most one UTF-8 charset parameter
 * @param {unknown} value - the raw Content-Type header value.
 * @return {boolean} true for `application/json` with no parameter or `charset=utf-8`.
 * @function isGitHubJsonContentType
 * @category Plugins
 */
export function isGitHubJsonContentType(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const parts = value.split(";").map((part) => part.trim());
  const [mediaType, parameter, ...extra] = parts;
  if ((mediaType ?? "").toLowerCase() !== "application/json") return false;
  if (parameter === undefined) return true;
  return extra.length === 0 && /^charset=(?:utf-8|"utf-8")$/i.test(parameter);
}

/**
 * @description Verify a GitHub `X-Hub-Signature-256` header against the raw body
 * @summary Computes HMAC-SHA256 over the exact bytes with the shared secret and
 * compares the digest with `timingSafeEqual`. A missing header, a non-SHA256
 * prefix, a malformed hex value or a wrong digest returns false.
 * @param {string} secret - the shared webhook secret.
 * @param {Buffer | string} rawBody - the exact request body bytes.
 * @param {unknown} signatureHeader - the `X-Hub-Signature-256` header value.
 * @return {boolean} true only for a valid signature.
 * @function verifyGithubSignature
 * @category Plugins
 */
export function verifyGithubSignature(
  secret: string,
  rawBody: Buffer | string,
  signatureHeader: unknown
): boolean {
  if (typeof secret !== "string" || secret.length === 0) return false;
  if (typeof signatureHeader !== "string") return false;
  const match = /^sha256=([0-9a-fA-F]{64})$/.exec(signatureHeader.trim());
  if (!match) return false;
  const expected = createHmac("sha256", secret)
    .update(typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody)
    .digest();
  const provided = Buffer.from(match[1], "hex");
  if (provided.length !== expected.length) return false;
  try {
    return timingSafeEqual(provided, expected);
  } catch {
    return false;
  }
}

/**
 * @description Outcome of reading one unambiguous request header
 * @interface GitHubHeaderResult
 * @category Plugins
 */
export interface GitHubHeaderResult {
  /** The trimmed header value when present exactly once. */
  readonly value?: string;
  /** Why the header is unusable: missing, blank or duplicate. */
  readonly problem?: "missing" | "duplicate";
}

/**
 * @description Read one request header required exactly once and non-blank
 * @summary Matches header names case-insensitively; a missing or blank header
 * reports `missing`, and an array or repeated header reports `duplicate`.
 * @param {Record<string, unknown> | undefined} headers - the request headers.
 * @param {string} name - the header name.
 * @return {GitHubHeaderResult} the value or the problem.
 * @function readSingleGitHubHeader
 * @category Plugins
 */
export function readSingleGitHubHeader(
  headers: Record<string, unknown> | undefined,
  name: string
): GitHubHeaderResult {
  const wanted = name.toLowerCase();
  const values: string[] = [];
  for (const [key, raw] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() !== wanted) continue;
    if (Array.isArray(raw)) {
      for (const entry of raw) values.push(String(entry));
    } else if (typeof raw === "string") {
      values.push(raw);
    }
  }
  if (values.length === 0) return { problem: "missing" };
  if (values.length > 1) return { problem: "duplicate" };
  const value = values[0].trim();
  if (value.length === 0) return { problem: "missing" };
  return { value };
}
