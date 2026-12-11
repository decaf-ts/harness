import "reflect-metadata";
import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import {
  JiraService,
  type JiraServiceConfig,
} from "@decaf-ts/integrations/io/jira";
import {
  CredentialResolver,
  type SecretPayload,
} from "@decaf-ts/integrations/secrets";
import type {
  BoardIntakeScope,
  BoardIntakeSecretResolver,
  BoardSourceProvider,
  ExternalTaskInput,
  TaskPriority,
  TaskStatus,
} from "./contracts";

/**
 * @description Minimal Jira search surface used by the provider.
 * @summary Kept structurally small so tests can inject a double without
 * standing up HTTP.
 * @interface JiraSearchClient
 */
export interface JiraSearchClient {
  search(input: {
    jql: string;
    maxResults?: number;
    fields?: string[];
  }): Promise<unknown>;
}

/**
 * @description Injection seams and hardening knobs for the Jira provider.
 * @summary `secretResolver` decouples the provider from the concrete secret
 * store, and `createClient` lets tests observe the resolved client
 * configuration without standing up HTTP. The remaining fields widen the
 * default security posture and are meant only for trusted deployments.
 * @interface JiraBoardSourceProviderOptions
 */
export interface JiraBoardSourceProviderOptions {
  /** Replace the default environment-backed secret resolver. */
  secretResolver?: BoardIntakeSecretResolver;
  /** Build the search client from the resolved config (test seam). */
  createClient?: (config: JiraServiceConfig | undefined) => JiraSearchClient;
  /**
   * Secret-name prefixes the default resolver accepts. Defaults to
   * `JIRA_`, `ATLASSIAN_`, and `HARNESS_JIRA_`; a reference outside the set is
   * rejected before the environment is read.
   */
  allowedSecretPrefixes?: ReadonlyArray<string>;
  /**
   * Allow a plain `http:` scoped `baseUrl`. Defaults to `false`, so scoped
   * pulls require `https:`.
   */
  allowHttpBaseUrl?: boolean;
  /**
   * Allow a scoped `baseUrl` that targets a loopback, private, link-local, or
   * cloud-metadata host. Defaults to `false`, so those hosts are rejected.
   */
  allowPrivateBaseUrl?: boolean;
}

const DEFAULT_JQL = "order by created DESC";
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const JIRA_SECRET_PREFIXES = ["JIRA_", "ATLASSIAN_", "HARNESS_JIRA_"] as const;
const JIRA_PROJECT_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;
const JIRA_FIELDS = [
  "summary",
  "description",
  "status",
  "priority",
  "assignee",
];

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

/**
 * @description Flattens a Jira v3 Atlassian Document Format (ADF) value into
 * plain text.
 * @summary Returns a trimmed string unchanged when the value is already text;
 * otherwise walks the ADF `content` tree and joins every `text` node with
 * spaces. Jira's `api/3` search returns rich-text `description` fields as ADF
 * documents, so this keeps {@link ExternalTaskInput} descriptions plain for
 * downstream consumers. Returns `undefined` for non-object values or documents
 * that carry no text.
 * @param {unknown} value - a plain string or an ADF document node.
 * @returns {string|undefined} the flattened plain text, or `undefined` when
 * there is none.
 * @function adfText
 * @memberOf module:harness-board-jira
 */
function adfText(value: unknown): string | undefined {
  const direct = asText(value);
  if (direct) return direct;
  if (!value || typeof value !== "object") return undefined;
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (record.type === "text" && typeof record.text === "string") {
      parts.push(record.text);
    }
    if (Array.isArray(record.content)) record.content.forEach(walk);
  };
  walk(value);
  const joined = parts.join(" ").trim();
  return joined.length ? joined : undefined;
}

/**
 * @description Coerces a positive, finite number from scoped config.
 * @summary Accepts numbers and numeric strings; anything non-numeric, zero,
 * negative, or non-finite yields `undefined` so the caller can fall back to a
 * default.
 * @param {unknown} value - numeric value or numeric string.
 * @returns {number|undefined} the positive finite number, otherwise
 * `undefined`.
 * @function asNumber
 * @memberOf module:harness-board-jira
 */
function asNumber(value: unknown): number | undefined {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

/**
 * @description Extracts the secret name from a supported reference token.
 * @summary Accepts a bare `NAME`, a `secretRef:NAME` token, or a
 * `${credential:NAME}` token and returns the inner name. The extracted name
 * is still validated against the permitted namespace by the resolver.
 * @param {string} reference - secret reference token.
 * @returns {string} the extracted secret name, possibly empty.
 * @function secretName
 * @memberOf module:harness-board-jira
 */
function secretName(reference: string): string {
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
 * @memberOf module:harness-board-jira
 */
function canonicalHost(hostname: string): string {
  return hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .split("%")[0]
    .replace(/\.+$/, "");
}

/**
 * @description Classifies a dotted IPv4 address as loopback, private,
 * link-local, CGNAT, or otherwise unsafe to target by default.
 * @param {string} host - dotted IPv4 address.
 * @returns {boolean} `true` when the address is not a public unicast address.
 * @function unsafeIpv4
 * @memberOf module:harness-board-jira
 */
function unsafeIpv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return true;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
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
 * @memberOf module:harness-board-jira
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
 * @memberOf module:harness-board-jira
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
 * @memberOf module:harness-board-jira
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
 * @description Classifies an IPv6 address as loopback, unspecified,
 * unique-local, link-local, multicast, or as embedding an unsafe IPv4 address.
 * @param {string} address - IPv6 address supplied to `isIP`.
 * @returns {boolean} `true` when the address is not public unicast.
 * @function unsafeIpv6
 * @memberOf module:harness-board-jira
 */
function unsafeIpv6(address: string): boolean {
  const groups = expandIpv6(address);
  if (!groups) return true;
  if (groups.every((group) => group === 0)) return true;
  if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) {
    return true;
  }
  const embedded = embeddedIpv4(groups);
  if (embedded !== null) return unsafeIpv4(embedded);
  if ((groups[0] & 0xfe00) === 0xfc00) return true;
  if ((groups[0] & 0xffc0) === 0xfe80) return true;
  if ((groups[0] & 0xff00) === 0xff00) return true;
  return false;
}

/**
 * @description Classifies an already-canonical literal address.
 * @param {string} host - canonical hostname.
 * @returns {boolean} `true` when the host is an unsafe literal IPv4/IPv6
 * address.
 * @function unsafeLiteralHost
 * @memberOf module:harness-board-jira
 */
function unsafeLiteralHost(host: string): boolean {
  const family = isIP(host);
  if (family === 4) return unsafeIpv4(host);
  if (family === 6) return unsafeIpv6(host);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return unsafeIpv4(host);
  return false;
}

/**
 * @description Detects a hostname that a scoped pull must not target by
 * default.
 * @summary Canonicalizes the hostname and returns `true` for loopback,
 * link-local, private (RFC 1918 and CGNAT), unique-local/link-local IPv6,
 * cloud-metadata hostnames, decoded IPv4-mapped/translated/NAT64 forms, and an
 * empty host. This is a literal-address guard; {@link resolvesToUnsafeHost}
 * closes the DNS-alias gap.
 * @param {string} hostname - hostname taken from the parsed base URL.
 * @returns {boolean} `true` when the host is unsafe to target by default.
 * @function isUnsafeHost
 * @memberOf module:harness-board-jira
 */
function isUnsafeHost(hostname: string): boolean {
  const host = canonicalHost(hostname);
  if (!host) return true;
  if (UNSAFE_METADATA_HOSTS.includes(host) || host.endsWith(".localhost")) {
    return true;
  }
  return unsafeLiteralHost(host);
}

/**
 * @description Resolves a hostname and reports whether any resolved address is
 * unsafe.
 * @summary Best-effort DNS guard for a non-literal host: names that front a
 * loopback/private/link-local address (for example `127.0.0.1.nip.io`) are
 * rejected before a request is made. A name that cannot be resolved, or a slow
 * lookup, is treated as safe so ordinary public hosts are unaffected; literal
 * addresses are handled synchronously by {@link isUnsafeHost}.
 * @param {string} hostname - hostname taken from the parsed base URL.
 * @returns {Promise<boolean>} `true` when a resolved address is unsafe.
 * @function resolvesToUnsafeHost
 * @memberOf module:harness-board-jira
 */
async function resolvesToUnsafeHost(hostname: string): Promise<boolean> {
  const host = canonicalHost(hostname);
  if (!host || isIP(host) !== 0) return false;
  if (UNSAFE_METADATA_HOSTS.includes(host) || host.endsWith(".localhost")) {
    return true;
  }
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
      unsafeLiteralHost(canonicalHost(record.address))
    );
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * @description Validates and returns a scoped Jira integration base URL.
 * @summary Returns `undefined` for a blank value. Otherwise parses the value
 * and throws when it is not a valid URL, when it is not `https:` (unless
 * `allowHttp` is set and the scheme is `http:`), when it embeds a username or
 * password, or when `allowPrivate` is unset and the host is unsafe per
 * {@link isUnsafeHost} or resolves to an unsafe address per
 * {@link resolvesToUnsafeHost}. The DNS step issues a `node:dns/promises`
 * `lookup({ all: true })` bounded by a 1.5s timeout and allows the host when
 * the lookup fails or times out, so ordinary public hosts are unaffected. The
 * original trimmed string is returned unchanged so the caller sees exactly what
 * it configured.
 * @param {unknown} value - candidate `baseUrl`/`siteUrl` from the integration
 * config.
 * @param {boolean} allowHttp - permit explicit plain `http:`.
 * @param {boolean} allowPrivate - permit loopback/private/metadata hosts.
 * @returns {Promise<string|undefined>} the validated base URL, or `undefined`
 * when the value is blank.
 * @throws {Error} when the URL is malformed, insecure, credentialed, or
 * targets an unsafe host.
 * @function safeBaseUrl
 * @memberOf module:harness-board-jira
 */
async function safeBaseUrl(
  value: unknown,
  allowHttp: boolean,
  allowPrivate: boolean
): Promise<string | undefined> {
  const raw = asText(value);
  if (!raw) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("The Jira integration baseUrl must be a valid URL");
  }
  if (url.protocol !== "https:" && !(allowHttp && url.protocol === "http:")) {
    throw new Error("The Jira integration baseUrl must use https");
  }
  if (url.username || url.password) {
    throw new Error("The Jira integration baseUrl must not embed credentials");
  }
  if (
    !allowPrivate &&
    (isUnsafeHost(url.hostname) || (await resolvesToUnsafeHost(url.hostname)))
  ) {
    throw new Error(
      "The Jira integration baseUrl must not target a loopback, private, or link-local host"
    );
  }
  return raw;
}

/**
 * @description Builds the default environment-backed secret resolver for a
 * scoped pull.
 * @summary Only secret names inside the supplied namespace `prefixes` are
 * accepted: the resolved name is upper-cased and must start with one of the
 * prefixes, otherwise the reference is rejected before the environment is
 * read. Accepted reference forms are a bare `NAME`, `secretRef:NAME`, or
 * `${credential:NAME}`. Values are read through the decaf `CredentialResolver`,
 * and a missing value throws without echoing the requested name, so an unknown
 * or out-of-namespace reference cannot be probed for its existence.
 * @param {string[]} prefixes - permitted secret-name prefixes; the
 * provider default is `JIRA_`, `ATLASSIAN_`, and `HARNESS_JIRA_`.
 * @returns {BoardIntakeSecretResolver} resolver that returns the secret value
 * for a permitted reference.
 * @function environmentSecretResolver
 * @memberOf module:harness-board-jira
 */
function environmentSecretResolver(
  prefixes: readonly string[]
): BoardIntakeSecretResolver {
  const allowed = prefixes.map((prefix) => prefix.toUpperCase());
  const resolver = new CredentialResolver({
    retrieve: async <T extends SecretPayload = SecretPayload>(
      name: unknown
    ): Promise<T> => {
      const key = String(name ?? "").trim();
      const value = key ? process.env[key] : undefined;
      if (typeof value !== "string" || value.length === 0) {
        throw new Error(
          "The Jira credential secret was not found in the environment"
        );
      }
      return value as T;
    },
  });
  return {
    async resolve(reference: string): Promise<string> {
      const name = secretName(reference);
      if (!name.length) {
        throw new Error("A Jira credential secret reference is required");
      }
      const upper = name.toUpperCase();
      if (!allowed.some((prefix) => upper.startsWith(prefix))) {
        throw new Error(
          "The Jira credential secret reference is outside the permitted secret namespace"
        );
      }
      const resolved = await resolver.resolveReference(name);
      return resolved.value;
    },
  };
}

/**
 * @description Collects and validates the scoped Jira project keys.
 * @summary Merges the single `projectKey` and the `projectKeys` list, drops
 * blanks, and rejects any key that is not a letter followed by letters,
 * digits, or underscores. The result is de-duplicated. Validation runs before
 * a key is interpolated into JQL, so a malformed key never reaches the query.
 * @param {Record<string, unknown>} config - scoped integration config.
 * @returns {string[]} validated, de-duplicated project keys.
 * @throws {Error} when a key contains characters outside the permitted set.
 * @function projectKeys
 * @memberOf module:harness-board-jira
 */
function projectKeys(config: Record<string, unknown>): string[] {
  const single = asText(config.projectKey);
  const many = Array.isArray(config.projectKeys) ? config.projectKeys : [];
  const keys = [single, ...many.map((key) => asText(key))].filter(
    (key): key is string => Boolean(key)
  );
  for (const key of keys) {
    if (!JIRA_PROJECT_KEY.test(key)) {
      throw new Error(
        "A Jira integration project key may contain only letters, digits, and underscores"
      );
    }
  }
  return [...new Set(keys)];
}

/**
 * @description Renders a validated project key as an escaped JQL literal.
 * @summary Wraps the key in double quotes after escaping backslashes and
 * double quotes, so a derived `project = ...` or `project in (...)` clause
 * cannot be broken out of.
 * @param {string} key - a project key already accepted by {@link projectKeys}.
 * @returns {string} the quoted, escaped JQL literal.
 * @function jqlProject
 * @memberOf module:harness-board-jira
 */
function jqlProject(key: string): string {
  return `"${key.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function mapJiraStatus(name: unknown): TaskStatus | undefined {
  const value = asText(name)?.toLowerCase();
  if (!value) return undefined;
  if (/(done|closed|resolved|complete)/.test(value)) return "done";
  if (/review/.test(value)) return "in_review";
  if (/(progress|doing|active)/.test(value)) return "in_progress";
  if (/(block|imped)/.test(value)) return "blocked";
  if (/(backlog)/.test(value)) return "backlog";
  if (/(open|to ?do|new|ready)/.test(value)) return "todo";
  return undefined;
}

function mapPriority(name: unknown): TaskPriority | undefined {
  const value = asText(name)?.toLowerCase();
  if (!value) return undefined;
  if (/(highest|critical|blocker)/.test(value)) return "critical";
  if (/high/.test(value)) return "high";
  if (/(lowest|low|minor|trivial)/.test(value)) return "low";
  if (/(medium|normal|major)/.test(value)) return "medium";
  return undefined;
}

/**
 * @description Jira-backed board-source provider.
 * @summary Pulls issues through {@link JiraService.search} and normalizes them
 * into {@link ExternalTaskInput} rows. Jira's `api/3` search returns issue
 * `description` values as Atlassian Document Format (ADF) rich text, so each
 * description is flattened to plain text via {@link adfText} before it is
 * emitted.
 *
 * An unscoped `intake()` leaves `scope` undefined and uses the `io.jira`
 * environment slice exactly as before. A scoped `intake(scope)` builds the
 * client from `scope.integration.binding.config`, mapping `baseUrl` (or
 * `siteUrl`), `username`, `jql`, `projectKey`/`projectKeys`, `maxResults`
 * (capped at 100), and `timeout`. It then resolves
 * `scope.credential.binding.secretRef` (`secretRef:NAME` or
 * `${credential:NAME}`) through the env-backed secret resolver and uses the
 * value as the Jira token; the secret is never returned or logged.
 *
 * Scoped configuration is hardened by default: `baseUrl` (or its `siteUrl`
 * fallback) must be `https:`, must not embed a username or password, and must
 * not target a loopback, private, link-local, or cloud-metadata host. Host
 * checks are encoding-aware: they canonicalize trailing dots, IPv6 brackets,
 * and zone ids, and decode IPv4-mapped/translated/compatible and NAT64 IPv6
 * forms before classifying the carried address. A best-effort DNS lookup
 * additionally rejects a public name that resolves to an unsafe address.
 * `allowHttpBaseUrl` and `allowPrivateBaseUrl` widen those rules explicitly.
 * Project keys from `projectKey`/`projectKeys` are validated as
 * letter-then-alphanumeric/underscore identifiers and escaped before they are
 * interpolated into the derived JQL. The default resolver only accepts
 * provider-namespaced secret names (`JIRA_`, `ATLASSIAN_`, `HARNESS_JIRA_`, or
 * the constructor `allowedSecretPrefixes`) and fails without echoing the
 * requested name, so an unknown reference cannot be probed for existence.
 *
 * A scoped call throws when the integration binding is missing or when its
 * `enabled` flag is `false`, so a scoped intake never silently falls through
 * to global settings. Constructor injection of `client`, `secretResolver`, or
 * `createClient` lets tests observe the resolved configuration without HTTP.
 * @class JiraBoardSourceProvider
 * @implements {BoardSourceProvider}
 * @memberOf module:harness-board-jira
 * @example
 * ```typescript
 * import { JiraBoardSourceProvider } from "@decaf-ts/harness-board-jira";
 *
 * const provider = new JiraBoardSourceProvider();
 * console.log((await provider.intake()).length);
 * ```
 */
export class JiraBoardSourceProvider implements BoardSourceProvider {
  readonly id = "jira";
  readonly title = "Jira";
  readonly provider = "jira";
  readonly source = "jira" as const;
  readonly pluginId = "board.jira";

  constructor(
    private readonly client?: JiraSearchClient,
    private readonly options: JiraBoardSourceProviderOptions = {}
  ) {}

  private integrationConfig(scope?: BoardIntakeScope): Record<string, unknown> {
    return (scope?.integration?.binding?.config ?? {}) as Record<
      string,
      unknown
    >;
  }

  private jql(scope?: BoardIntakeScope): string {
    const config = this.integrationConfig(scope);
    const explicit = asText(config.jql);
    if (explicit) return explicit;
    const keys = projectKeys(config);
    if (keys.length === 1) {
      return `project = ${jqlProject(keys[0])} order by created DESC`;
    }
    if (keys.length > 1) {
      return `project in (${keys.map(jqlProject).join(", ")}) order by created DESC`;
    }
    return DEFAULT_JQL;
  }

  private maxResults(scope?: BoardIntakeScope): number {
    const limit = asNumber(this.integrationConfig(scope).maxResults);
    return limit
      ? Math.min(Math.max(1, Math.floor(limit)), MAX_LIMIT)
      : DEFAULT_LIMIT;
  }

  private async resolveToken(
    scope: BoardIntakeScope
  ): Promise<string | undefined> {
    const secretRef = scope.credential?.binding?.secretRef;
    if (!secretRef) return undefined;
    const prefixes = this.options.allowedSecretPrefixes ?? JIRA_SECRET_PREFIXES;
    const resolver =
      this.options.secretResolver ?? environmentSecretResolver(prefixes);
    return resolver.resolve(secretRef);
  }

  private async serviceConfig(
    scope?: BoardIntakeScope
  ): Promise<JiraServiceConfig | undefined> {
    if (!scope) return undefined;
    if (!scope.integration) {
      throw new Error(
        "A scoped Jira intake requires an effective integration binding"
      );
    }
    if (scope.integration.binding?.enabled === false) {
      throw new Error(
        "A scoped Jira intake requires an enabled integration binding"
      );
    }
    const config = this.integrationConfig(scope);
    const token = await this.resolveToken(scope);
    return {
      baseUrl: await safeBaseUrl(
        config.baseUrl ?? config.siteUrl,
        this.options.allowHttpBaseUrl === true,
        this.options.allowPrivateBaseUrl === true
      ),
      username: asText(config.username),
      token,
      timeout: asNumber(config.timeout),
    };
  }

  private async jira(scope?: BoardIntakeScope): Promise<JiraSearchClient> {
    const config = await this.serviceConfig(scope);
    if (this.client) return this.client;
    if (this.options.createClient) return this.options.createClient(config);
    const service = new JiraService();
    await service.initialize(config ?? {});
    return service;
  }

  /**
   * @description Pull and normalize recent Jira issues.
   * @summary Builds the client from the effective integration config for a
   * scoped pull (resolving the credential secret internally), or from the
   * global `io.jira` environment settings when `scope` is omitted. Rich-text
   * `description` values returned by Jira's `api/3` search as Atlassian
   * Document Format (ADF) are flattened to plain text via {@link adfText}.
   * @param {BoardIntakeScope} [scope] - resolved project/workspace bindings
   * for a scoped pull; omitted for an unscoped pull.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   * @throws {Error} when a scoped `scope` has no integration binding, when the
   * binding is `enabled: false`, or when the credential secret is missing.
   */
  async intake(scope?: BoardIntakeScope): Promise<ExternalTaskInput[]> {
    const client = await this.jira(scope);
    const raw = (await client.search({
      jql: this.jql(scope),
      maxResults: this.maxResults(scope),
      fields: JIRA_FIELDS,
    })) as { issues?: Array<Record<string, any>> } | undefined;
    const issues = Array.isArray(raw?.issues) ? raw!.issues : [];
    const tasks: ExternalTaskInput[] = [];
    for (const issue of issues) {
      const key = asText(issue?.key) ?? asText(issue?.id);
      if (!key) continue;
      const fields = (issue?.fields ?? {}) as Record<string, any>;
      tasks.push({
        externalId: key,
        title: asText(fields.summary) ?? key,
        description: adfText(fields.description),
        status: mapJiraStatus(fields.status?.name),
        priority: mapPriority(fields.priority?.name),
        assignee: asText(fields.assignee?.displayName),
      });
    }
    return tasks;
  }
}
