import "reflect-metadata";
import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import { Service } from "@decaf-ts/core";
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
  BoardSourceFieldMap,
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
    nextPageToken?: string;
  }): Promise<unknown>;
  /** Reads one issue with the fields asked. */
  getIssue?(issueKey: string, fields?: string[]): Promise<unknown>;
  /** Lists the workflow transitions available from the present status. */
  getTransitions?(issueKey: string): Promise<unknown>;
  /** Moves the issue through one workflow transition. */
  transitionIssue?(input: {
    issueKey: string;
    transitionId: string;
  }): Promise<unknown>;
  /** Adds a comment to the issue. */
  addComment?(input: { issueKey: string; body: string }): Promise<unknown>;
}

/** The parcel of the secret vault this provider reads. */
interface SecretVault {
  exists(name: string): Promise<boolean>;
  retrieve(name: string): Promise<string>;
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
const DERIVED_JQL_ORDER = "order by updated DESC";
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const SINCE_SLACK_MS = 5 * 60_000;
const JIRA_SECRET_PREFIXES = ["JIRA_", "ATLASSIAN_", "HARNESS_JIRA_"] as const;
const JIRA_PROJECT_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;
const FIELD_PATH = /^[A-Za-z0-9_.]{1,100}$/;
const FIELD_ID = /^[A-Za-z][A-Za-z0-9_]*$/;
const JIRA_FIELDS = [
  "summary",
  "description",
  "status",
  "priority",
  "assignee",
  "comment",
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

const JIRA_COMMENT_MAX = 30_000;
const DETAILS_BLOCK =
  /<details><summary>([^<]*)<\/summary>\n\n(`{3,})([A-Za-z]*)\n([\s\S]*?)\n\2\n<\/details>/g;

/**
 * @description Renders a comment body in the Jira wiki markup
 * @summary Turns each `<details><summary>title</summary>` block with a fenced
 * code block into `title` followed by `{code:diff}` (for `diff`) or `{code}`
 * around its body, with no `<details>` left. The whole body is cut at 30,000
 * characters, under the 32,767 limit of Jira.
 * @param {string} text - comment text, in English and already masked.
 * @returns {string} the body for the Jira issue comment.
 * @function jiraComment
 * @memberOf module:harness-board-jira
 */
function jiraComment(text: string): string {
  const converted = text.replace(
    DETAILS_BLOCK,
    (
      _match: string,
      title: string,
      _fence: string,
      language: string,
      body: string
    ) => `${title}\n${language === "diff" ? "{code:diff}" : "{code}"}\n${body}\n{code}`
  );
  return converted.slice(0, JIRA_COMMENT_MAX);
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
function mergedConfig(scope?: BoardIntakeScope): Record<string, unknown> {
  return {
    ...((scope?.integration?.binding?.config ?? {}) as Record<string, unknown>),
    ...((scope?.config ?? {}) as unknown as Record<string, unknown>),
  };
}

function fieldMapOf(config: Record<string, unknown>): BoardSourceFieldMap {
  const raw = config.fieldMap;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: BoardSourceFieldMap = {};
  for (const key of ["title", "description", "priority", "labels", "sprint"] as const) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value !== "string" || !value.trim().length) continue;
    const trimmed = value.trim();
    const pattern = key === "labels" || key === "sprint" ? FIELD_ID : FIELD_PATH;
    if (pattern.test(trimmed)) out[key] = trimmed;
  }
  return out;
}

function fieldIdOf(path: string): string | undefined {
  const normalized = path.startsWith("fields.")
    ? path.slice("fields.".length)
    : path;
  const first = normalized.split(".")[0];
  return first && /^[A-Za-z0-9_]+$/.test(first) ? first : undefined;
}

function readField(fields: Record<string, unknown>, path?: string): unknown {
  if (!path || !FIELD_PATH.test(path)) return undefined;
  const normalized = path.startsWith("fields.")
    ? path.slice("fields.".length)
    : path;
  if (!normalized.length) return undefined;
  let current: unknown = fields;
  for (const part of normalized.split(".")) {
    if (!part.length) return undefined;
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function priorityNameOf(value: unknown): string | undefined {
  if (typeof value === "string") return asText(value);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return asText((value as Record<string, unknown>).name);
  }
  return undefined;
}

function labelsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const labels: string[] = [];
  for (const entry of value) {
    const text =
      typeof entry === "string"
        ? asText(entry)
        : entry && typeof entry === "object"
          ? asText((entry as Record<string, unknown>).name)
          : undefined;
    if (text && !labels.includes(text)) labels.push(text);
  }
  return labels;
}

function sprintOf(value: unknown): string | undefined {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? [value]
      : [];
  const objects = list.filter(
    (entry): entry is Record<string, unknown> =>
      Boolean(entry) && typeof entry === "object" && !Array.isArray(entry)
  );
  if (!objects.length) return undefined;
  const active = objects.find(
    (entry) => asText(entry.state)?.toLowerCase() === "active"
  );
  const chosen = active ?? objects[objects.length - 1];
  return asText(chosen?.name);
}

function commentsOf(value: unknown): number | undefined {
  const total =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>).total
      : value;
  return typeof total === "number" && Number.isFinite(total) && total >= 0
    ? Math.floor(total)
    : undefined;
}

function timestampOf(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim().length) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function browseLink(
  link: string
): { key: string; host: string } | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  const match = /^\/browse\/([A-Za-z][A-Za-z0-9_]*-\d+)\/?$/.exec(
    url.pathname
  );
  if (!match) return undefined;
  return { key: match[1], host: canonicalHost(url.hostname) };
}

function hostOfBase(baseUrl?: string): string | undefined {
  if (!baseUrl) return undefined;
  try {
    return canonicalHost(new URL(baseUrl).hostname);
  } catch {
    return undefined;
  }
}

export class JiraBoardSourceProvider implements BoardSourceProvider {
  readonly id = "jira";
  readonly title = "Jira";
  readonly provider = "jira";
  readonly source = "jira" as const;
  readonly pluginId = "board.jira";
  private lastBaseUrl?: string;

  constructor(
    private readonly client?: JiraSearchClient,
    private readonly options: JiraBoardSourceProviderOptions = {}
  ) {}

  private integrationConfig(scope?: BoardIntakeScope): Record<string, unknown> {
    return mergedConfig(scope);
  }

  private jql(scope?: BoardIntakeScope): string {
    const config = this.integrationConfig(scope);
    const explicit = asText(config.jql);
    if (explicit) return explicit;
    const keys = projectKeys(config);
    if (keys.length === 1) {
      return `project = ${jqlProject(keys[0])} ${DERIVED_JQL_ORDER}`;
    }
    if (keys.length > 1) {
      return `project in (${keys.map(jqlProject).join(", ")}) ${DERIVED_JQL_ORDER}`;
    }
    return DEFAULT_JQL;
  }

  private fields(scope?: BoardIntakeScope): string[] {
    const config = this.integrationConfig(scope);
    const fields = new Set<string>([...JIRA_FIELDS, "updated", "labels"]);
    const map = fieldMapOf(config);
    for (const key of ["title", "description", "priority", "labels", "sprint"] as const) {
      const path = map[key];
      if (!path) continue;
      const id = key === "labels" || key === "sprint" ? path : fieldIdOf(path);
      if (id) fields.add(id);
    }
    return [...fields];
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
    if (!scope) {
      this.lastBaseUrl = undefined;
      return undefined;
    }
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
    const baseUrl = await safeBaseUrl(
      config.baseUrl ?? config.siteUrl,
      this.options.allowHttpBaseUrl === true,
      this.options.allowPrivateBaseUrl === true
    );
    this.lastBaseUrl = baseUrl;
    return {
      baseUrl,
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

  private normalizeIssue(
    issue: Record<string, any>,
    scope: BoardIntakeScope | undefined,
    baseUrl?: string
  ): ExternalTaskInput | undefined {
    const key = asText(issue?.key) ?? asText(issue?.id);
    if (!key) return undefined;
    const fields = (issue?.fields ?? {}) as Record<string, unknown>;
    const map = fieldMapOf(this.integrationConfig(scope));
    const titlePath = readField(fields, map.title);
    const descriptionPath = readField(fields, map.description);
    const priorityPath = readField(fields, map.priority);
    const statusName = asText((fields.status as { name?: unknown } | undefined)?.name);
    const labels = map.labels
      ? labelsOf(fields[map.labels])
      : labelsOf(fields.labels);
    if (map.sprint && FIELD_ID.test(map.sprint)) {
      const sprint = sprintOf(fields[map.sprint]);
      if (sprint && !labels.includes(`sprint: ${sprint}`)) {
        labels.push(`sprint: ${sprint}`);
      }
    }
    const updated = timestampOf(fields.updated);
    const comments = commentsOf(fields.comment);
    const effectiveBase = baseUrl ?? this.lastBaseUrl;
    const url = effectiveBase
      ? `${effectiveBase.replace(/\/+$/, "")}/browse/${encodeURIComponent(key)}`
      : undefined;
    return {
      externalId: key,
      title: asText(titlePath) ?? asText(fields.summary) ?? key,
      description:
        adfText(descriptionPath) ?? adfText(fields.description),
      status: mapJiraStatus(statusName),
      priority: mapPriority(
        priorityNameOf(priorityPath) ??
          asText((fields.priority as { name?: unknown } | undefined)?.name)
      ),
      assignee: asText((fields.assignee as { displayName?: unknown } | undefined)?.displayName),
      ...(url ? { externalUrl: url } : {}),
      ...(statusName ? { externalStatus: statusName } : {}),
      ...(labels.length ? { labels } : {}),
      ...(comments !== undefined ? { comments } : {}),
      ...(updated !== undefined ? { updatedAt: updated } : {}),
    };
  }

  /**
   * @description Pull and normalize recent Jira issues.
   * @summary Builds the client from the effective integration config for a
   * scoped pull (resolving the credential secret internally, the vault
   * before the environment), or from the global `io.jira` environment settings
   * when `scope` is omitted. Reads pages of 100 by `nextPageToken`, up to 10
   * pages, stopping when a page has no `nextPageToken` or when the last ticket
   * of the page was updated before `since` less 5 minutes. Rich-text
   * `description` values returned by Jira's `api/3` search as Atlassian
   * Document Format (ADF) are flattened to plain text via {@link adfText}.
   * @param {BoardIntakeScope} [scope] - resolved project/workspace bindings
   * for a scoped pull; omitted for an unscoped pull.
   * @param {{ since?: number }} [options] - epoch ms of the last reading.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   * @throws {Error} when a scoped `scope` has no integration binding, when the
   * binding is `enabled: false`, or when the credential secret is missing.
   */
  async intake(
    scope?: BoardIntakeScope,
    options?: { since?: number }
  ): Promise<ExternalTaskInput[]> {
    const client = await this.jira(scope);
    const jql = this.jql(scope);
    const fields = this.fields(scope);
    const since = options?.since;
    const cutoff =
      typeof since === "number" && Number.isFinite(since)
        ? since - SINCE_SLACK_MS
        : undefined;
    const tasks: ExternalTaskInput[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const raw = (await client.search({
        jql,
        maxResults: PAGE_SIZE,
        fields,
        ...(pageToken ? { nextPageToken: pageToken } : {}),
      })) as
        | {
            issues?: Array<Record<string, any>>;
            nextPageToken?: unknown;
          }
        | undefined;
      const issues = Array.isArray(raw?.issues) ? raw!.issues : [];
      for (const issue of issues) {
        const task = this.normalizeIssue(issue, scope, this.lastBaseUrl);
        if (task) tasks.push(task);
      }
      const next = asText(raw?.nextPageToken);
      if (!next) break;
      if (cutoff !== undefined && issues.length) {
        const last = issues[issues.length - 1] as Record<string, any>;
        const updated = timestampOf(
          (last?.fields as Record<string, unknown> | undefined)?.updated
        );
        if (updated !== undefined && updated < cutoff) break;
      }
      pageToken = next;
    }
    return tasks;
  }

  /**
   * @description Test the connection of the source.
   * @summary Runs one search with `maxResults: 1`. Creates nothing.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope tested.
   * @returns {Promise<void>} resolves when Jira answers.
   */
  async check(scope?: BoardIntakeScope): Promise<void> {
    const client = await this.jira(scope);
    await client.search({ jql: this.jql(scope), maxResults: 1 });
  }

  /** Resolves the host of the scope binding, or of the last scope seen when omitted. */
  private bindingHost(scope?: BoardIntakeScope): string | undefined {
    return scope
      ? hostOfBase(
          asText(mergedConfig(scope).baseUrl) ??
            asText(mergedConfig(scope).siteUrl)
        )
      : hostOfBase(this.lastBaseUrl);
  }

  /**
   * @description Whether an address is an issue of the binding's Jira site.
   * @param {string} link - address of the ticket.
   * @param {BoardIntakeScope} [scope] - resolved bindings; the last scope seen is used when omitted.
   * @returns {boolean} `true` for an `https` address on the binding host with `/browse/<KEY-1>`.
   */
  knows(link: string, scope?: BoardIntakeScope): boolean {
    const parsed = browseLink(link);
    if (!parsed) return false;
    const host = this.bindingHost(scope);
    return Boolean(host) && parsed.host === host;
  }

  /**
   * @description Bring Jira issues named by addresses.
   * @summary Runs one search `key in (...)`. Missing keys answer with a reason.
   * @param {readonly string[]} links - addresses of tickets.
   * @param {BoardIntakeScope} [scope] - resolved bindings.
   * @returns {Promise<Array<{ link: string; item?: ExternalTaskInput; why?: string }>>} one answer per address.
   */
  async pick(
    links: readonly string[],
    scope?: BoardIntakeScope
  ): Promise<{ link: string; item?: ExternalTaskInput; why?: string }[]> {
    const host = this.bindingHost(scope);
    const parsed = links.map((link) => {
      const target = browseLink(link);
      return {
        link,
        key: target && host && target.host === host ? target.key : undefined,
      };
    });
    const keys = [
      ...new Set(
        parsed
          .map((entry) => entry.key)
          .filter((key): key is string => Boolean(key))
      ),
    ];
    if (!keys.length) {
      return links.map((link) => ({
        link,
        why: "Not a Jira issue address",
      }));
    }
    const client = await this.jira(scope);
    const raw = (await client.search({
      jql: `key in (${keys.map(jqlProject).join(", ")})`,
      maxResults: PAGE_SIZE,
      fields: this.fields(scope),
    })) as { issues?: Array<Record<string, any>> } | undefined;
    const found = new Map<string, ExternalTaskInput>();
    for (const issue of Array.isArray(raw?.issues) ? raw!.issues : []) {
      const item = this.normalizeIssue(issue, scope, this.lastBaseUrl);
      if (item) found.set(item.externalId.toUpperCase(), item);
    }
    return parsed.map((entry) => {
      if (!entry.key) return { link: entry.link, why: "Not a Jira issue address" };
      const item = found.get(entry.key.toUpperCase());
      return item
        ? { link: entry.link, item }
        : { link: entry.link, why: "Not found in Jira" };
    });
  }

  /**
   * @description Write a status to a Jira issue through its workflow
   * @summary Reads the issue with its `status` field; when it already holds
   * that name (trimmed, no difference of case) answers `done`. Otherwise
   * finds the transition of `getTransitions` whose `to.name` is that name and
   * applies it; with no such step answers `done: false` with
   * `Jira has no step to "<to>" from "<now>"`. Reading the status first makes
   * a repeated write safe.
   * @param {string} externalId - Jira issue key.
   * @param {string} to - name of the target status in Jira.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<{ done: boolean; why?: string }>} whether the issue holds the status.
   */
  async writeStatus(
    externalId: string,
    to: string,
    scope?: BoardIntakeScope
  ): Promise<{ done: boolean; why?: string }> {
    const key = asText(externalId);
    const target = asText(to);
    if (!key) throw new Error("A Jira issue key is required");
    if (!target) return { done: false, why: "A Jira status name is required" };
    const client = await this.jira(scope);
    if (
      typeof client.getIssue !== "function" ||
      typeof client.getTransitions !== "function" ||
      typeof client.transitionIssue !== "function"
    ) {
      throw new Error("The Jira client cannot change the status of an issue");
    }
    const issue = (await client.getIssue(key, ["status"])) as
      | { fields?: { status?: { name?: unknown } } }
      | undefined;
    const now = asText(issue?.fields?.status?.name) ?? "";
    if (now.length && now.toLowerCase() === target.toLowerCase()) {
      return { done: true };
    }
    const raw = (await client.getTransitions(key)) as
      | { transitions?: Array<{ id?: unknown; to?: { name?: unknown } }> }
      | undefined;
    const transitions = Array.isArray(raw?.transitions) ? raw!.transitions : [];
    const step = transitions.find((entry) => {
      const name = asText(entry?.to?.name);
      return name !== undefined && name.toLowerCase() === target.toLowerCase();
    });
    const id = step?.id === undefined || step?.id === null
      ? ""
      : String(step.id).trim();
    if (!id) {
      return {
        done: false,
        why: `Jira has no step to "${target}" from "${now}"`,
      };
    }
    await client.transitionIssue({ issueKey: key, transitionId: id });
    return { done: true };
  }

  /**
   * @description Add a comment to a Jira issue
   * @summary The body is rendered by {@link jiraComment}: the change and the
   * checks of a result comment become `{code:diff}` and `{code}` blocks with no
   * `<details>`, and the whole body is cut at 30,000 characters.
   * @param {string} externalId - Jira issue key.
   * @param {string} text - comment text, in English and already masked.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<void>} resolves when Jira stored the comment.
   */
  async comment(
    externalId: string,
    text: string,
    scope?: BoardIntakeScope
  ): Promise<void> {
    const key = asText(externalId);
    if (!key) throw new Error("A Jira issue key is required");
    const client = await this.jira(scope);
    if (typeof client.addComment !== "function") {
      throw new Error("The Jira client cannot comment on an issue");
    }
    await client.addComment({ issueKey: key, body: jiraComment(text) });
  }
}
