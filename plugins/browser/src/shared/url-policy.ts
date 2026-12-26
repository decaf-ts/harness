/**
 * @module harness-browser/shared/url-policy
 * @description Pure URL policy.
 */
import { BROWSER_ALWAYS_ALLOWED_LOOPBACK } from "./constants.js";

/** Class of an IP address for URL policy purposes. */
export type BrowserAddressClass = "link-local" | "loopback" | "other";

/** Result of classifying one IP literal. */
export interface IBrowserAddressClassification {
  readonly kind: BrowserAddressClass;
  readonly v4?: string;
}

/** Verdict of the server-side URL policy. */
export type BrowserUrlVerdict =
  | { ok: true; url: string }
  | { ok: false; reason: "scheme" | "invalid" | "loopback" | "harness" | "link-local" | "dns" };

/** Host resolver used by {@link urlPolicy}. */
export type BrowserHostResolver = (hostname: string) => Promise<string[]>;

/** Expand an IPv6 literal to eight hextets, or undefined when malformed. */
function expandV6(address: string): number[] | undefined {
  let text = address;
  const dotted = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (dotted !== null) {
    const [a, b, c, d] = dotted.slice(1).map(Number) as [number, number, number, number];
    text = `${text.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return undefined;
  const head = halves[0] === "" ? [] : (halves[0] as string).split(":");
  const tail = halves.length === 2 ? (halves[1] === "" ? [] : (halves[1] as string).split(":")) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 0) return undefined;
  const fill = halves.length === 2 ? Array<string>(missing).fill("0") : [];
  const groups = [...head, ...fill, ...tail].map((group) => parseInt(group, 16));
  return groups.length === 8 && groups.every((group) => Number.isInteger(group) && group >= 0 && group <= 0xffff)
    ? groups
    : undefined;
}

/** Whether the address is an IPv4 literal. */
function isIPv4(address: string): boolean {
  const parts = address.split(".");
  return (
    parts.length === 4 &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
  );
}

/** Version of an IP literal (4 or 6), or 0 when not a literal. */
export function ipVersion(address: string): 0 | 4 | 6 {
  if (isIPv4(address)) return 4;
  if (address.includes(":") && expandV6(address) !== undefined) return 6;
  return 0;
}

/**
 * @description Classify one IP literal (v4, v6, v4-mapped v6), already stripped of brackets.
 * @param {string} address - IP literal.
 * @returns {IBrowserAddressClassification} classification.
 * @function classifyAddress
 */
export function classifyAddress(address: string): IBrowserAddressClassification {
  const version = ipVersion(address);
  if (version === 4) {
    const [a, b] = address.split(".").map(Number) as [number, number];
    if (a === 169 && b === 254) return { kind: "link-local", v4: address };
    if (a === 127 || a === 0) return { kind: "loopback", v4: address };
    return { kind: "other", v4: address };
  }
  const groups = version === 6 ? expandV6(address) : undefined;
  if (groups === undefined) return { kind: "link-local" };
  const mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (mapped) {
    const v4 = `${groups[6]! >> 8}.${groups[6]! & 255}.${groups[7]! >> 8}.${groups[7]! & 255}`;
    return classifyAddress(v4);
  }
  if ((groups[0]! & 0xffc0) === 0xfe80) return { kind: "link-local" };
  if (groups.slice(0, 7).every((group) => group === 0) && (groups[7] === 0 || groups[7] === 1)) {
    return { kind: "loopback" };
  }
  return { kind: "other" };
}

/**
 * @description Parse the loopback allowlist into a matcher over host:port.
 * @param {string} allowlist - comma-separated allowlist.
 * @returns {Function} matcher over host and port.
 * @function parseLoopbackAllowlist
 */
export function parseLoopbackAllowlist(allowlist: string): (host: string, port: string) => boolean {
  const entries = allowlist
    .split(",")
    .map((entry) => entry.trim().toLowerCase().replace(/^\[([^\]]+)\](?=:|$)/, "$1"))
    .filter((entry) => entry !== "");
  const exact = new Set(entries);
  const hosts = new Set<string>();
  for (const entry of entries) {
    if (!entry.includes(":")) hosts.add(entry);
  }
  return (host, port) => {
    const key = `${host}:${port}`;
    if (exact.has(key) || exact.has(host)) return true;
    return port !== "" && hosts.has(host);
  };
}

/**
 * @description Fold the always-allowed loopback set into the allowlist.
 * @param {string} allowlist - configured allowlist.
 * @returns {string} effective allowlist.
 * @function effectiveLoopbackAllowlist
 */
export function effectiveLoopbackAllowlist(allowlist: string): string {
  const entries = allowlist
    .split(",")
    .map((entry) => entry.trim().toLowerCase().replace(/^\[|\]$/g, ""))
    .filter((entry) => entry !== "");
  const missing = BROWSER_ALWAYS_ALLOWED_LOOPBACK.filter((entry) => !entries.includes(entry));
  if (missing.length === 0) return allowlist;
  return allowlist.trim() === "" ? missing.join(",") : `${allowlist.trimEnd()},${missing.join(",")}`;
}

/**
 * @description Effective port of a URL (written port, else scheme default).
 * @param {URL} url - parsed URL.
 * @returns {number} effective port.
 * @function effectivePortOf
 */
export function effectivePortOf(url: URL): number {
  return url.port !== "" ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
}

/** Canonical host form: brackets, trailing dots and case stripped. */
export function normalizedHost(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.+$/, "");
}

/**
 * @description Whether the host is a loopback IP literal in any supported spelling.
 * @param {string} hostname - host to test.
 * @returns {boolean} true for loopback literals.
 * @function isLoopbackLiteralHost
 */
export function isLoopbackLiteralHost(hostname: string): boolean {
  const host = normalizedHost(hostname);
  return ipVersion(host) !== 0 && classifyAddress(host).kind === "loopback";
}

/**
 * @description Whether a hostname is loopback-shaped without resolving DNS.
 * @param {string} hostname - host to test.
 * @returns {boolean} true for localhost names and loopback literals.
 * @function isLoopbackShapedHost
 */
export function isLoopbackShapedHost(hostname: string): boolean {
  const host = normalizedHost(hostname);
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  return isLoopbackLiteralHost(host);
}

/** Default resolver fails closed: without a resolver names cannot be classified. */
const unresolvedResolver: BrowserHostResolver = async () => {
  throw new Error("DNS resolver unavailable");
};

/**
 * @description Server-side URL policy.
 * @param {string} raw - candidate URL.
 * @param {string} allowedLoopback - comma-separated loopback allowlist.
 * @param {BrowserHostResolver} [resolve] - DNS resolver (fail-closed when absent).
 * @param {number|null} [harnessPort] - running harness server port; `null` when it is not known,
 * so every loopback address counts as the harness.
 * @returns {Promise<BrowserUrlVerdict>} verdict.
 * @function urlPolicy
 */
export async function urlPolicy(
  raw: string,
  allowedLoopback: string,
  resolve: BrowserHostResolver = unresolvedResolver,
  harnessPort?: number | null
): Promise<BrowserUrlVerdict> {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "scheme" };
  }
  const host = normalizedHost(parsed.hostname);
  let classes: IBrowserAddressClassification[];
  if (ipVersion(host) !== 0) {
    classes = [classifyAddress(host)];
  } else if (host === "localhost" || host.endsWith(".localhost")) {
    classes = [{ kind: "loopback" }];
  } else {
    let addresses: string[];
    try {
      addresses = await resolve(host);
    } catch {
      return { ok: false, reason: "dns" };
    }
    if (addresses.length === 0) return { ok: false, reason: "dns" };
    classes = addresses.map(classifyAddress);
  }
  if (classes.some((entry) => entry.kind === "link-local")) return { ok: false, reason: "link-local" };
  if (classes.some((entry) => entry.kind === "loopback")) {
    if (harnessPort === null || (harnessPort !== undefined && effectivePortOf(parsed) === harnessPort)) {
      return { ok: false, reason: "harness" };
    }
    if (ipVersion(host) !== 0) return { ok: true, url: parsed.toString() };
    const effective = effectiveLoopbackAllowlist(allowedLoopback);
    const explicit = parseLoopbackAllowlist(allowedLoopback);
    const nameAllowed =
      parseLoopbackAllowlist(effective)(host, parsed.port) ||
      classes.some((entry) => entry.v4 !== undefined && explicit(entry.v4, parsed.port));
    if (!nameAllowed) return { ok: false, reason: "loopback" };
  }
  return { ok: true, url: parsed.toString() };
}
