/**
 * @module harness-browser/ui/helpers/client-url-policy
 * @description Client-side address-bar URL gate mirrored from dsh `client/browser.ts`.
 */
import { BROWSER_FORBIDDEN_SCHEMES } from "../../shared/constants.js";
import {
  effectiveLoopbackAllowlist,
  effectivePortOf,
  ipVersion,
  isLoopbackLiteralHost,
  isLoopbackShapedHost,
  parseLoopbackAllowlist,
} from "../../shared/url-policy.js";

/** Why a navigation attempt was refused. */
export type BrowserBlockReason = "scheme" | "loopback" | "harness";

/** Result of normalizing one address-bar input. */
export type BrowserNavigateResult =
  | { kind: "ok"; url: string }
  | { kind: "blocked"; reason: BrowserBlockReason }
  | { kind: "invalid" };

const FORBIDDEN_SCHEMES = new Set<string>(BROWSER_FORBIDDEN_SCHEMES);

/**
 * @description Effective port of a URL (written port, else scheme default).
 * @param {URL} url - parsed URL.
 * @returns {number} effective port.
 * @function effectivePortOf
 */
export { effectivePortOf };

/**
 * @description Harness server port as reached from the GUI origin.
 * @param {string} origin - GUI origin (`window.location.origin`).
 * @returns {number | undefined} port, or undefined when unparsable.
 * @function harnessPortOf
 */
export function harnessPortOf(origin: string): number | undefined {
  try {
    return effectivePortOf(new URL(origin));
  } catch {
    return undefined;
  }
}

/** Whether the URL names the harness server through a loopback spelling. */
function isHarnessLoopback(url: URL, harnessPort: number | undefined): boolean {
  return harnessPort !== undefined && isLoopbackShapedHost(url.hostname) && effectivePortOf(url) === harnessPort;
}

/**
 * @description Whether a loopback URL is allowed to run with a real origin.
 * @param {string} url - candidate URL.
 * @param {string} allowlist - configured comma-separated loopback allowlist.
 * @param {number} [harnessPort] - harness server port.
 * @returns {boolean} true when allowed.
 * @function isAllowedLoopbackUrl
 */
export function isAllowedLoopbackUrl(url: string, allowlist: string, harnessPort?: number): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (isHarnessLoopback(parsed, harnessPort)) return false;
  if (!isLoopbackShapedHost(parsed.hostname)) return false;
  if (isLoopbackLiteralHost(parsed.hostname)) return true;
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.+$/g, "");
  return parseLoopbackAllowlist(effectiveLoopbackAllowlist(allowlist))(host, parsed.port);
}

/**
 * @description Normalize one address-bar input against the navigation policy.
 * @param {string} input - raw user text.
 * @param {string} selfOrigin - GUI origin (`window.location.origin`).
 * @param {string} [allowedLoopback] - comma-separated loopback allowlist.
 * @returns {BrowserNavigateResult} normalized URL or refusal reason.
 * @function normalizeBrowserUrl
 */
export function normalizeBrowserUrl(
  input: string,
  selfOrigin: string,
  allowedLoopback = ""
): BrowserNavigateResult {
  const trimmed = input.trim();
  if (trimmed === "") return { kind: "invalid" };
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  let withScheme: string;
  if (schemeMatch === null) {
    withScheme = `https://${trimmed}`;
  } else {
    const scheme = (schemeMatch[1] as string).toLowerCase();
    if (scheme === "http" || scheme === "https") withScheme = trimmed;
    else if (FORBIDDEN_SCHEMES.has(scheme)) return { kind: "blocked", reason: "scheme" };
    else withScheme = `https://${trimmed}`;
  }
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { kind: "invalid" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { kind: "blocked", reason: "scheme" };
  if (isHarnessLoopback(url, harnessPortOf(selfOrigin))) return { kind: "blocked", reason: "harness" };
  try {
    if (url.origin === new URL(selfOrigin).origin) return { kind: "ok", url: url.href };
  } catch {
    // Unparsable selfOrigin falls through to the loopback gate.
  }
  if (isLoopbackShapedHost(url.hostname)) {
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.+$/g, "");
    if (
      ipVersion(host) !== 0 && isLoopbackLiteralHost(host)
        ? true
        : parseLoopbackAllowlist(effectiveLoopbackAllowlist(allowedLoopback))(host, url.port)
    ) {
      return { kind: "ok", url: url.href };
    }
    return { kind: "blocked", reason: "loopback" };
  }
  return { kind: "ok", url: url.href };
}
