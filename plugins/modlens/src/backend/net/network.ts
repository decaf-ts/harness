import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import { isBlockedAddress } from "@decaf-ts/integrations/web";
import {
  ModlensBlockedTargetError,
  ModlensImageError,
} from "../../shared/errors";

/**
 * @description A validated remote target and the address to connect to
 * @summary `hostname` preserves the original name for the `Host`/SNI headers
 * while `address` and `family` are the validated IP used for the connection.
 * @interface PinnedTarget
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface PinnedTarget {
  hostname: string;
  address: string;
  family: number;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.amazonaws.com",
  "metadata.azure.internal",
]);

/**
 * @description Validate and normalize a remote image URL
 * @summary Requires an `http` or `https` URL and rejects URLs with embedded
 * credentials, which would otherwise be forwarded or logged.
 * @param {string} input - candidate URL.
 * @returns {URL} the parsed URL.
 * @throws {ModlensImageError} when the URL is empty, invalid, not http(s) or carries credentials.
 * @function normalizeRemoteImageUrl
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function normalizeRemoteImageUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ModlensImageError("Image URL is required.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ModlensImageError("Invalid image URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ModlensImageError("Only http/https image URLs are supported.");
  }

  if (parsed.username || parsed.password) {
    throw new ModlensImageError(
      "URL with embedded credentials is not allowed."
    );
  }

  return parsed;
}

/**
 * @description Test a hostname against the blocked-name list
 * @summary Blocks `localhost`, `.localhost` names and the common cloud
 * metadata hosts, case-insensitively.
 * @param {string} hostname - hostname to test.
 * @returns {boolean} `true` when the hostname is blocked.
 * @function isBlockedHostname
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  if (BLOCKED_HOSTNAMES.has(normalized)) return true;
  if (normalized.endsWith(".localhost")) return true;
  return false;
}

/**
 * @description Test whether an IP literal is private or reserved
 * @summary Delegates to the shared egress policy (`isBlockedAddress` of
 * `@decaf-ts/integrations/web`), which covers IPv4 private/reserved ranges,
 * IPv6 loopback, unique-local, link-local, multicast, documentation,
 * site-local, v4-mapped and IPv4 addresses embedded in transition formats
 * (NAT64, IPv4-compatible, 6to4, Teredo, ISATAP). Unparseable values are
 * treated as private so they cannot bypass the guard.
 * @param {string} ipAddress - IP literal to test.
 * @returns {boolean} `true` when the address must not be contacted.
 * @function isPrivateIpAddress
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function isPrivateIpAddress(ipAddress: string): boolean {
  return isBlockedAddress(ipAddress);
}

/**
 * @description Validate a remote image target and pin its address
 * @summary Rejects blocked hostnames, checks IP literals directly, and
 * resolves DNS names before rejecting any private or reserved answer. Every
 * resolved address is checked, and the first safe address is returned for
 * connection pinning so the later connection cannot be rebound to another IP.
 * @param {URL} url - normalized remote URL.
 * @returns {Promise<PinnedTarget>} validated hostname, address and family.
 * @throws {ModlensBlockedTargetError} when the hostname, any resolved address, DNS or the literal is blocked.
 * @function assertSafeRemoteTarget
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function assertSafeRemoteTarget(
  url: URL
): Promise<PinnedTarget> {
  if (isBlockedHostname(url.hostname)) {
    throw new ModlensBlockedTargetError(blockedMessage(url.hostname));
  }

  const hostname = stripIpv6Brackets(url.hostname);
  const ipFamily = isIP(hostname);
  if (ipFamily > 0) {
    if (isPrivateIpAddress(hostname)) {
      throw new ModlensBlockedTargetError(blockedMessage(hostname));
    }
    return { hostname, address: hostname, family: ipFamily };
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new ModlensBlockedTargetError(
      `DNS lookup failed for host ${hostname}.`
    );
  }

  if (resolved.length === 0) {
    throw new ModlensBlockedTargetError(
      `Host ${hostname} did not resolve to any IP address.`
    );
  }

  const blocked = resolved.find((record) =>
    isPrivateIpAddress(record.address)
  );
  if (blocked) {
    throw new ModlensBlockedTargetError(
      blockedMessage(`${hostname} -> ${blocked.address}`)
    );
  }

  const [chosen] = resolved;
  return { hostname, address: chosen.address, family: chosen.family };
}

function blockedMessage(target: string): string {
  return `Blocked private or reserved image target: ${target}. modlens does not download from private addresses and upload the result to a vision provider. For a local or internal image, save it to a file and pass the path instead.`;
}

function stripIpv6Brackets(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}
