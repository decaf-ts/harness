/**
 * @module harness-plugin-sdk/source
 * @description The one guard of addresses and secrets shared by the board source plugins.
 * @summary Validates the address of a source of the person and resolves the key
 * of the vault or the environment, so every source keeps the same rules and a
 * server inside the network of the person is accepted only when the person says
 * it is there.
 */
import "reflect-metadata";
import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import { Service } from "@decaf-ts/core";
import {
  CredentialResolver,
  type SecretPayload,
} from "@decaf-ts/integrations/secrets";

/** The parcel of the secret vault this resolver reads. */
interface SecretVault {
  exists(name: string): Promise<boolean>;
  retrieve(name: string): Promise<string>;
}

/**
 * @description Resolves a stored secret reference to its value.
 * @interface SecretResolver
 */
export interface SecretResolver {
  /** Resolves one `NAME`, `secretRef:NAME` or `${credential:NAME}` reference. */
  resolve(reference: string): Promise<string>;
}

/**
 * @description Options of {@link safeBaseUrl}.
 * @interface SafeBaseUrlOptions
 */
export interface SafeBaseUrlOptions {
  /** Name of the service, used in the refusal messages (`GitHub`, `Jira`, `GitLab`). */
  service: string;
  /** Permit an explicit plain `http:` address. Defaults to `false`: `https` is the rule. */
  allowHttp?: boolean;
  /** The person said this server is inside their own network; defaults to `false`. */
  network?: boolean;
}

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

/**
 * @description Extracts the secret name from a supported reference token.
 * @summary Accepts a bare `NAME`, a `secretRef:NAME` token, or a
 * `${credential:NAME}` token and returns the inner name. The extracted name
 * is still validated against the permitted namespace by the resolver.
 * @param {string} reference - secret reference token.
 * @returns {string} the extracted secret name, possibly empty.
 * @function secretName
 * @memberOf module:harness-plugin-sdk/source
 */
export function secretName(reference: string): string {
  const trimmed = reference.trim();
  const token = /^\$\{credential:([^}]*)\}$/.exec(trimmed);
  if (token) return token[1].trim();
  if (/^secretRef:/i.test(trimmed)) {
    return trimmed.slice("secretRef:".length).trim();
  }
  return trimmed;
}

const UNSAFE_METADATA_HOSTS = [
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.amazonaws.com",
  "metadata.azure.internal",
];

const DNS_LOOKUP_TIMEOUT_MS = 1500;

/**
 * @description Canonicalizes a hostname before safety classification.
 * @summary Lowercases, strips surrounding IPv6 brackets and any zone id, and
 * removes trailing dots so `localhost.` and `metadata.google.internal.` match
 * their dotless forms.
 * @param {string} hostname - raw hostname from the parsed base URL or a
 * resolved address.
 * @returns {string} the canonical hostname.
 * @function canonicalHost
 * @memberOf module:harness-plugin-sdk/source
 */
export function canonicalHost(hostname: string): string {
  return hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .split("%")[0]
    .replace(/\.+$/, "");
}

/**
 * @description Classifies a dotted IPv4 address as unsafe to target.
 * @summary Without `network`, loopback, private, link-local, CGNAT and
 * unspecified addresses are unsafe. With `network`, the network and loopback
 * addresses of the person pass, while the unspecified (`0.0.0.0/8`) and
 * link-local (`169.254.0.0/16`) ranges never do.
 * @param {string} host - dotted IPv4 address.
 * @param {boolean} network - the person said the server is inside their network.
 * @returns {boolean} `true` when the address must be refused.
 * @function unsafeIpv4
 * @memberOf module:harness-plugin-sdk/source
 */
function unsafeIpv4(host: string, network: boolean): boolean {
  const parts = host.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (network) return false;
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * @description Extracts an embedded IPv4 address from an IPv6 group set.
 * @summary Handles IPv4-mapped (`::ffff:0:0/96`), IPv4-translated
 * (`::ffff:0:0/96` with a zero fifth group), IPv4-compatible (`::/96`), and
 * NAT64 (`64:ff9b::/96`) encodings so `[::ffff:127.0.0.1]` and
 * `[64:ff9b::127.0.0.1]` are classified by the IPv4 address they carry.
 * @param {number[]} groups - eight 16-bit IPv6 groups.
 * @returns {string|null} the embedded dotted IPv4 address, or `null` when the
 * groups carry no IPv4 address.
 * @function embeddedIpv4
 * @memberOf module:harness-plugin-sdk/source
 */
function embeddedIpv4(groups: number[]): string | null {
  const mapped =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  const translated =
    groups.slice(0, 4).every((group) => group === 0) &&
    groups[4] === 0xffff &&
    groups[5] === 0;
  const compatible = groups.slice(0, 6).every((group) => group === 0);
  const nat64 =
    groups[0] === 0x64 &&
    groups[1] === 0xff9b &&
    groups.slice(2, 6).every((group) => group === 0);
  if (!mapped && !translated && !compatible && !nat64) return null;
  return [
    groups[6] >> 8,
    groups[6] & 0xff,
    groups[7] >> 8,
    groups[7] & 0xff,
  ].join(".");
}

/**
 * @description Rewrites a trailing dotted IPv4 tail as two hex groups.
 * @param {string} value - lowercase IPv6 address possibly ending in a dotted
 * IPv4 tail.
 * @returns {string} the address with any embedded IPv4 tail encoded as hex.
 * @function normalizeEmbeddedIpv4
 * @memberOf module:harness-plugin-sdk/source
 */
function normalizeEmbeddedIpv4(value: string): string {
  const dot = value.lastIndexOf(":");
  if (dot < 0) return value;
  const tail = value.slice(dot + 1);
  if (isIP(tail) !== 4) return value;
  const octets = tail.split(".").map(Number);
  const high = ((octets[0] << 8) | octets[1]).toString(16);
  const low = ((octets[2] << 8) | octets[3]).toString(16);
  return `${value.slice(0, dot + 1)}${high}:${low}`;
}

/**
 * @description Expands a compressed IPv6 address into eight 16-bit groups.
 * @param {string} address - IPv6 address, optionally compressed with `::`.
 * @returns {number[]|null} the eight groups, or `null` when malformed.
 * @function expandIpv6
 * @memberOf module:harness-plugin-sdk/source
 */
function expandIpv6(address: string): number[] | null {
  const value = normalizeEmbeddedIpv4(address.toLowerCase());
  let groups: string[];
  if (value.includes("::")) {
    const [left, right] = value.split("::");
    const leftGroups = left ? left.split(":").filter(Boolean) : [];
    const rightGroups = right ? right.split(":").filter(Boolean) : [];
    if (leftGroups.length + rightGroups.length > 8) return null;
    groups = [
      ...leftGroups,
      ...new Array(8 - leftGroups.length - rightGroups.length).fill("0"),
      ...rightGroups,
    ];
  } else {
    groups = value.split(":");
  }
  if (groups.length !== 8) return null;
  const parsed: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    parsed.push(parseInt(group, 16));
  }
  return parsed;
}

/**
 * @description Classifies an IPv6 address as unsafe to target.
 * @summary Unspecified, link-local (`fe80::/10`) and multicast (`ff00::/8`)
 * always fail. Unique-local (`fc00::/7`) and loopback pass only with
 * `network`; an embedded IPv4 address is classified by its own rules.
 * @param {string} address - IPv6 address supplied to `isIP`.
 * @param {boolean} network - the person said the server is inside their network.
 * @returns {boolean} `true` when the address must be refused.
 * @function unsafeIpv6
 * @memberOf module:harness-plugin-sdk/source
 */
function unsafeIpv6(address: string, network: boolean): boolean {
  const groups = expandIpv6(address);
  if (!groups) return true;
  if (groups.every((group) => group === 0)) return true;
  const loopback =
    groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1;
  if (loopback) return !network;
  const embedded = embeddedIpv4(groups);
  if (embedded !== null) return unsafeIpv4(embedded, network);
  if ((groups[0] & 0xfe00) === 0xfc00) return !network;
  if ((groups[0] & 0xffc0) === 0xfe80) return true;
  if ((groups[0] & 0xff00) === 0xff00) return true;
  return false;
}

/**
 * @description Classifies an already-canonical literal address.
 * @param {string} host - canonical hostname.
 * @param {boolean} network - the person said the server is inside their network.
 * @returns {boolean} `true` when the host is an unsafe literal IPv4/IPv6
 * address.
 * @function unsafeLiteralHost
 * @memberOf module:harness-plugin-sdk/source
 */
function unsafeLiteralHost(host: string, network: boolean): boolean {
  const family = isIP(host);
  if (family === 4) return unsafeIpv4(host, network);
  if (family === 6) return unsafeIpv6(host, network);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return unsafeIpv4(host, network);
  return false;
}

/**
 * @description Detects a hostname that must not be targeted.
 * @summary Canonicalizes the hostname and returns `true` for metadata
 * hostnames and loopback aliases (`localhost.localdomain`, `*.localhost`;
 * always, and exact `localhost` unless `network` is set), loopback,
 * link-local, private (RFC 1918 and CGNAT), unique-local/link-local IPv6,
 * decoded IPv4-mapped/translated/NAT64 forms, and an empty host. Without
 * `network` every loopback and private address fails. This is a
 * literal-address guard; {@link resolvesToUnsafeHost} closes the DNS-alias gap.
 * @param {string} hostname - hostname taken from the parsed base URL.
 * @param {boolean} network - the person said the server is inside their network.
 * @returns {boolean} `true` when the host must be refused.
 * @function isUnsafeHost
 * @memberOf module:harness-plugin-sdk/source
 */
function isUnsafeHost(hostname: string, network: boolean): boolean {
  const host = canonicalHost(hostname);
  if (!host) return true;
  const localhost = host === "localhost";
  const loopbackName =
    localhost || host === "localhost.localdomain" || host.endsWith(".localhost");
  if (UNSAFE_METADATA_HOSTS.includes(host) && !(network && localhost)) {
    return true;
  }
  if (loopbackName && !(network && localhost)) return true;
  return unsafeLiteralHost(host, network);
}

/**
 * @description Resolves a hostname and reports whether any resolved address is
 * unsafe.
 * @summary Best-effort DNS guard for a non-literal host: names that front a
 * refused address (for example `127.0.0.1.nip.io`, or without `network` any
 * private address) are rejected before a request is made. A name that cannot
 * be resolved, or a slow lookup, is treated as safe so ordinary public hosts
 * are unaffected; literal addresses are handled synchronously by
 * {@link isUnsafeHost}.
 * @param {string} hostname - hostname taken from the parsed base URL.
 * @param {boolean} network - the person said the server is inside their network.
 * @returns {Promise<boolean>} `true` when a resolved address is unsafe.
 * @function resolvesToUnsafeHost
 * @memberOf module:harness-plugin-sdk/source
 */
async function resolvesToUnsafeHost(
  hostname: string,
  network: boolean
): Promise<boolean> {
  const host = canonicalHost(hostname);
  if (!host || isIP(host) !== 0) return false;
  const localhost = host === "localhost";
  const loopbackName =
    localhost || host === "localhost.localdomain" || host.endsWith(".localhost");
  if (UNSAFE_METADATA_HOSTS.includes(host) && !(network && localhost)) {
    return true;
  }
  if (loopbackName && !(network && localhost)) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const records = await Promise.race([
      dns.lookup(host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("dns-timeout")),
          DNS_LOOKUP_TIMEOUT_MS
        );
      }),
    ]);
    return records.some((record) =>
      unsafeLiteralHost(canonicalHost(record.address), network)
    );
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * @description Validates and returns the base URL of a source integration.
 * @summary Returns `undefined` for a blank value. Otherwise parses the value
 * and throws when it is not a valid URL, when it is not `https:` (unless
 * `allowHttp` is set and the scheme is `http:`), when it embeds a username or
 * password, or when the host is unsafe. Without `network`, loopback, private,
 * link-local, CGNAT and metadata hosts are refused; with `network`, the
 * network and loopback addresses of the person pass, while `0.0.0.0`,
 * `169.254.0.0/16`, `fe80::/10`, `ff00::/8`, the metadata host names and the
 * loopback aliases (`localhost.localdomain`, `*.localhost`) never do; only the
 * exact `localhost` passes with `network`. The DNS step issues a `node:dns/promises`
 * `lookup({ all: true })` bounded by a 1.5s timeout and allows the host when
 * the lookup fails or times out, so ordinary public hosts are unaffected. The
 * original trimmed string is returned unchanged so the caller sees exactly what
 * it configured.
 * @param {unknown} value - candidate address from the integration config.
 * @param {SafeBaseUrlOptions} options - service name, whether plain `http:` is
 * allowed and whether the person said the server is inside their network.
 * @returns {Promise<string|undefined>} the validated base URL, or `undefined`
 * when the value is blank.
 * @throws {Error} when the URL is malformed, insecure, credentialed, or
 * targets an unsafe host.
 * @function safeBaseUrl
 * @memberOf module:harness-plugin-sdk/source
 */
export async function safeBaseUrl(
  value: unknown,
  options: SafeBaseUrlOptions
): Promise<string | undefined> {
  const raw = asText(value);
  if (!raw) return undefined;
  const service = options.service;
  const allowHttp = options.allowHttp === true;
  const network = options.network === true;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`The ${service} integration baseUrl must be a valid URL`);
  }
  if (url.protocol !== "https:" && !(allowHttp && url.protocol === "http:")) {
    throw new Error(`The ${service} integration baseUrl must use https`);
  }
  if (url.username || url.password) {
    throw new Error(
      `The ${service} integration baseUrl must not embed credentials`
    );
  }
  if (
    isUnsafeHost(url.hostname, network) ||
    (await resolvesToUnsafeHost(url.hostname, network))
  ) {
    throw new Error(
      `The ${service} integration baseUrl must not target a loopback, private, or link-local host`
    );
  }
  return raw;
}

function vaultOf(): SecretVault | undefined {
  try {
    const store = Service.get("harness-secret-store") as unknown as
      | SecretVault
      | undefined;
    if (
      store &&
      typeof store.exists === "function" &&
      typeof store.retrieve === "function"
    ) {
      return store;
    }
  } catch {
    // No vault in this process; the environment is used as before.
  }
  return undefined;
}

/**
 * @description Builds the default environment-backed secret resolver.
 * @summary Only secret names inside the supplied namespace `prefixes` are
 * accepted: the resolved name is upper-cased and must start with one of the
 * prefixes, otherwise the reference is rejected before the environment is
 * read. Accepted reference forms are a bare `NAME`, `secretRef:NAME`, or
 * `${credential:NAME}`. Values are read through the decaf `CredentialResolver`
 * (the vault first when one is in the process), and a missing value throws
 * without echoing the requested name, so an unknown or out-of-namespace
 * reference cannot be probed for its existence.
 * @param {readonly string[]} prefixes - permitted secret-name prefixes.
 * @param {string} service - name of the service used in the refusal messages.
 * @returns {SecretResolver} resolver that returns the secret value for a
 * permitted reference.
 * @function environmentSecretResolver
 * @memberOf module:harness-plugin-sdk/source
 */
export function environmentSecretResolver(
  prefixes: readonly string[],
  service: string
): SecretResolver {
  const allowed = prefixes.map((prefix) => prefix.toUpperCase());
  const resolver = new CredentialResolver({
    retrieve: async <T extends SecretPayload = SecretPayload>(
      name: unknown
    ): Promise<T> => {
      const key = String(name ?? "").trim();
      const value = key ? process.env[key] : undefined;
      if (typeof value !== "string" || value.length === 0) {
        throw new Error(
          `The ${service} credential secret was not found in the environment`
        );
      }
      return value as T;
    },
  });
  return {
    async resolve(reference: string): Promise<string> {
      const name = secretName(reference);
      if (!name.length) {
        throw new Error(
          `A ${service} credential secret reference is required`
        );
      }
      const upper = name.toUpperCase();
      if (!allowed.some((prefix) => upper.startsWith(prefix))) {
        throw new Error(
          `The ${service} credential secret reference is outside the permitted secret namespace`
        );
      }
      const vault = vaultOf();
      if (vault) {
        const saved = await vault.exists(name).catch(() => false);
        if (saved) return vault.retrieve(name);
      }
      const resolved = await resolver.resolveReference(name);
      return resolved.value;
    },
  };
}
