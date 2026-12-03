import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import {
  ModlensBlockedTargetError,
  ModlensImageError,
} from "../../shared/errors.js";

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
 * @summary Handles IPv4 private/reserved ranges and IPv6 loopback, unique-local,
 * link-local, multicast, documentation and v4-mapped ranges. Unparseable values
 * are treated as private so they cannot bypass the guard.
 * @param {string} ipAddress - IP literal to test.
 * @returns {boolean} `true` when the address must not be contacted.
 * @function isPrivateIpAddress
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function isPrivateIpAddress(ipAddress: string): boolean {
  const normalized = ipAddress.trim().toLowerCase();
  const family = isIP(normalized);
  if (family === 4) return isPrivateIPv4(normalized);
  if (family === 6) return isPrivateIPv6(normalized);
  return true;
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

function isPrivateIPv4(ipAddress: string): boolean {
  const octets = ipAddress
    .split(".")
    .map((part) => Number.parseInt(part, 10));
  if (
    octets.length !== 4 ||
    octets.some(
      (value) => !Number.isFinite(value) || value < 0 || value > 255
    )
  ) {
    return true;
  }

  const value =
    octets[0] * 256 ** 3 +
    octets[1] * 256 ** 2 +
    octets[2] * 256 +
    octets[3];

  return (
    inRange(value, "0.0.0.0", "0.255.255.255") ||
    inRange(value, "10.0.0.0", "10.255.255.255") ||
    inRange(value, "100.64.0.0", "100.127.255.255") ||
    inRange(value, "127.0.0.0", "127.255.255.255") ||
    inRange(value, "169.254.0.0", "169.254.255.255") ||
    inRange(value, "172.16.0.0", "172.31.255.255") ||
    inRange(value, "192.0.0.0", "192.0.0.255") ||
    inRange(value, "192.168.0.0", "192.168.255.255") ||
    inRange(value, "198.18.0.0", "198.19.255.255") ||
    inRange(value, "224.0.0.0", "255.255.255.255")
  );
}

function inRange(value: number, start: string, end: string): boolean {
  return value >= ipv4ToNumber(start) && value <= ipv4ToNumber(end);
}

function ipv4ToNumber(ipAddress: string): number {
  const octets = ipAddress
    .split(".")
    .map((part) => Number.parseInt(part, 10));
  return octets[0] * 256 ** 3 + octets[1] * 256 ** 2 + octets[2] * 256 + octets[3];
}

function isPrivateIPv6(ipAddress: string): boolean {
  const groups = expandIpv6(ipAddress);
  if (groups !== null && hasMappedV4Prefix(groups)) {
    const mapped = [
      groups[6] >> 8,
      groups[6] & 0xff,
      groups[7] >> 8,
      groups[7] & 0xff,
    ].join(".");
    return isPrivateIPv4(mapped);
  }

  const normalized = ipAddress.split("%")[0];
  const mapped = extractMappedIpv4(normalized);
  if (mapped && isPrivateIPv4(mapped)) {
    return true;
  }

  const value = ipv6ToBigInt(normalized);
  if (value === null) {
    return true;
  }

  return (
    inIpv6Range(value, "::", 128) ||
    inIpv6Range(value, "::1", 128) ||
    inIpv6Range(value, "fc00::", 7) ||
    inIpv6Range(value, "fe80::", 10) ||
    inIpv6Range(value, "ff00::", 8) ||
    inIpv6Range(value, "2001:db8::", 32)
  );
}

function hasMappedV4Prefix(groups: number[]): boolean {
  return (
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff
  );
}

function extractMappedIpv4(ipAddress: string): string | null {
  const lower = ipAddress.toLowerCase();
  const marker = "::ffff:";
  if (!lower.startsWith(marker)) return null;
  const candidate = lower.slice(marker.length);
  return isIP(candidate) === 4 ? candidate : null;
}

function inIpv6Range(
  value: bigint,
  start: string,
  prefixLength: number
): boolean {
  const startValue = ipv6ToBigInt(start);
  if (startValue === null) return false;

  const mask =
    prefixLength === 0
      ? 0n
      : ((1n << BigInt(prefixLength)) - 1n) << BigInt(128 - prefixLength);
  return (value & mask) === (startValue & mask);
}

function ipv6ToBigInt(ipAddress: string): bigint | null {
  const expanded = expandIpv6(ipAddress);
  if (!expanded) return null;
  return expanded.reduce((acc, group) => (acc << 16n) + BigInt(group), 0n);
}

function expandIpv6(ipAddress: string): number[] | null {
  const value = ipAddress.toLowerCase();
  if (value.includes("::")) {
    const [left, right] = value.split("::");
    const leftGroups = left ? left.split(":").filter(Boolean) : [];
    const rightGroups = right ? right.split(":").filter(Boolean) : [];

    if (leftGroups.length + rightGroups.length > 8) return null;

    const middle = new Array(
      8 - leftGroups.length - rightGroups.length
    ).fill("0");
    return parseIpv6Groups([...leftGroups, ...middle, ...rightGroups]);
  }

  return parseIpv6Groups(value.split(":"));
}

function parseIpv6Groups(groups: string[]): number[] | null {
  if (groups.length !== 8) return null;
  const parsed = groups.map((group) =>
    Number.parseInt(group || "0", 16)
  );
  if (
    parsed.some(
      (value) => !Number.isFinite(value) || value < 0 || value > 0xffff
    )
  ) {
    return null;
  }
  return parsed;
}
