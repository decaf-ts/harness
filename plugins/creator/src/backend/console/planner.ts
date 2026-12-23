import { createHash } from "node:crypto";
import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import { redactSecrets, secretReferences } from "./redaction.js";
import { CreatorPipelineError } from "./errors.js";
import type {
  CreatorAction,
  CreatorPlan,
  CreatorPlanStep,
  CreatorPluginParts,
  CreatorSourceKind,
} from "./types.js";
import { scaffoldLimits } from "./scaffold.js";

/**
 * @description Validates a lowercase npm package name, scoped or unscoped.
 * @type {RegExp}
 * @const NPM_PACKAGE_NAME
 * @memberOf module:harness-creator
 * @category Plugins
 */
const NPM_PACKAGE_NAME =
  /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

/**
 * @description Prompt hints that imply a `remove` action.
 * @type {RegExp}
 * @const REMOVE_HINTS
 * @memberOf module:harness-creator
 * @category Plugins
 */
const REMOVE_HINTS = /\b(remove|uninstall|delete|drop|disable)\b/i;
/**
 * @description Prompt hints that imply an `update` action.
 * @type {RegExp}
 * @const UPDATE_HINTS
 * @memberOf module:harness-creator
 * @category Plugins
 */
const UPDATE_HINTS = /\b(update|upgrade|replace|bump)\b/i;
/**
 * @description Prompt hints that imply an `install` action.
 * @type {RegExp}
 * @const INSTALL_HINTS
 * @memberOf module:harness-creator
 * @category Plugins
 */
const INSTALL_HINTS = /\b(add|install|create|scaffold|generate|new)\b/i;

/**
 * @description Ordered patterns used to infer a plugin package name from a
 * prompt when no explicit target is supplied.
 * @type {RegExp[]}
 * @const NAME_PATTERNS
 * @memberOf module:harness-creator
 * @category Plugins
 */
const NAME_PATTERNS: RegExp[] = [
  /(?:@[a-z0-9-~][a-z0-9-._~]*\/[a-z0-9-~][a-z0-9-._~]*)/i,
  /plugin\s+(?:called|named)\s+["']?([a-z0-9@][a-z0-9._/@-]*)/i,
  /(?:add|install|create|update|remove|uninstall)\s+(?:the\s+)?["']?([a-z0-9@][a-z0-9._/@-]*)\s+(?:plugin|package)/i,
  /(?:called|named)\s+["']?([a-z0-9][a-z0-9._-]*)/i,
];

/**
 * @description Input needed to build a creator plan.
 * @interface PlanInput
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface PlanInput {
  /** Redacted natural-language request. */
  prompt: string;
  /** Resolved request action. */
  action: CreatorAction;
  /** Validated target package name. */
  pluginName: string;
  /** Optional registry URL. */
  registry?: string;
  /** Optional confined local source directory. */
  source?: string;
  /** Whether content is scaffolded, copied from a local source, or authored as files. */
  sourceKind: CreatorSourceKind;
  /** Parts of a scaffolded plugin (included in `planHash`). */
  parts?: CreatorPluginParts;
  /** Optional authored source files digest (included in `planHash`). */
  filesDigest?: string;
  /** Optional creation timestamp override, defaults to `Date.now()`. */
  createdAt?: number;
}

/**
 * @description Validates and trims a required natural-language prompt.
 * @param {unknown} value The candidate prompt.
 * @return {string} the trimmed prompt.
 * @throws {CreatorPipelineError} when the prompt is missing, empty, or over
 * 4000 characters.
 * @function requiredPrompt
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function requiredPrompt(value: unknown): string {
  if (typeof value !== "string") {
    throw new CreatorPipelineError("A natural-language request is required");
  }
  const trimmed = value.trim();
  if (!trimmed.length) {
    throw new CreatorPipelineError("The request prompt must not be empty");
  }
  if (trimmed.length > 4000) {
    throw new CreatorPipelineError("The request prompt must be at most 4000 characters");
  }
  return trimmed;
}

/**
 * @description Validates an optional string field and trims it.
 * @param {unknown} value The candidate value.
 * @param {string} field Field name used in error messages.
 * @param {number} max Maximum allowed length after trimming.
 * @return {string | undefined} the trimmed value, or `undefined` when empty or absent.
 * @throws {CreatorPipelineError} when the value is not a string or too long.
 * @function optionalString
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function optionalString(
  value: unknown,
  field: string,
  max: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new CreatorPipelineError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new CreatorPipelineError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

/**
 * @description Resolves the request action.
 * @summary Uses an explicit action when supplied (validating it), otherwise
 * infers `remove`/`update`/`install` from keyword hints and defaults to
 * `install`.
 * @param {unknown} value Optional explicit action.
 * @param {string} prompt The request prompt used for inference.
 * @return {CreatorAction} the resolved action.
 * @throws {CreatorPipelineError} when an explicit action is not a known value.
 * @function normalizeAction
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function normalizeAction(
  value: unknown,
  prompt: string
): CreatorAction {
  if (typeof value === "string" && value.trim().length) {
    const action = value.trim().toLowerCase();
    if (action === "install" || action === "update" || action === "remove") {
      return action;
    }
    throw new CreatorPipelineError(
      `action must be install, update, or remove; received "${action}"`
    );
  }
  if (REMOVE_HINTS.test(prompt)) return "remove";
  if (UPDATE_HINTS.test(prompt)) return "update";
  if (INSTALL_HINTS.test(prompt)) return "install";
  return "install";
}

/**
 * @description Validates an optional registry URL.
 * @summary Accepts only `http`/`https` URLs without embedded credentials.
 * @param {unknown} value The candidate registry URL.
 * @return {string | undefined} the registry URL, or `undefined` when absent.
 * @throws {CreatorPipelineError} when the URL is invalid, uses another
 * protocol, or embeds credentials.
 * @function normalizeRegistry
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function normalizeRegistry(value: unknown): string | undefined {
  const registry = optionalString(value, "registry", 2048);
  if (!registry) return undefined;
  let url: URL;
  try {
    url = new URL(registry);
  } catch {
    throw new CreatorPipelineError("registry must be a valid http(s) URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new CreatorPipelineError("registry must use http or https");
  }
  if (url.username || url.password) {
    throw new CreatorPipelineError("registry must not embed credentials");
  }
  if (isUnsafeRegistryHost(url.hostname)) {
    throw new CreatorPipelineError(
      "registry must not target a loopback, private, or link-local host"
    );
  }
  return registry;
}

/**
 * @description Reports whether a registry hostname is loopback, private, or
 * link-local, which would make apply a blind SSRF into the host network.
 * @summary Only literal IPv4/IPv6 addresses and the well-known metadata hosts
 * are judged; ordinary DNS names are allowed and resolved by the registry fetch.
 * @param {string} hostname The `URL.hostname` value.
 * @return {boolean} `true` when the host must be rejected.
 * @function isUnsafeRegistryHost
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function isUnsafeRegistryHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;
  if (
    host === "localhost" ||
    host === "localhost.localdomain" ||
    host === "metadata.google.internal" ||
    host === "metadata.amazonaws.com" ||
    host === "metadata.azure.internal"
  ) {
    return true;
  }
  const address = host.split("%")[0];
  const family = isIP(address);
  if (family === 4) return isUnsafeRegistryIpv4(address);
  if (family === 6) return isUnsafeRegistryIpv6(address);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) {
    return isUnsafeRegistryIpv4(address);
  }
  return false;
}

/**
 * @description Resolves a registry hostname and rejects it when any resolved
 * address is loopback, private, or link-local, closing the DNS-rebinding gap
 * left by {@link isUnsafeRegistryHost} (which only judges literal addresses).
 * @summary A literal address is checked directly; a DNS name is resolved with
 * `dns.lookup({ all: true })` and every returned address is validated, so a
 * host that fronts a private address is rejected before the registry fetch.
 * @param {string} hostname The registry hostname to resolve and validate.
 * @return {Promise<void>} Resolves when the host is safe to fetch from.
 * @throws {CreatorPipelineError} When the host cannot be resolved or any
 * resolved address is unsafe.
 * @async
 * @function assertRegistryHostResolvesSafely
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function assertRegistryHostResolvesSafely(
  hostname: string
): Promise<void> {
  const host = hostname.trim().replace(/^\[|\]$/g, "").split("%")[0];
  if (!host) return;
  if (isIP(host) !== 0) {
    if (isUnsafeRegistryHost(host)) {
      throw new CreatorPipelineError(
        "registry must not target a loopback, private, or link-local host"
      );
    }
    return;
  }
  let resolved: Array<{ address: string }>;
  try {
    resolved = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new CreatorPipelineError(`registry host "${host}" could not be resolved`);
  }
  if (!resolved.length) {
    throw new CreatorPipelineError(
      `registry host "${host}" did not resolve to any address`
    );
  }
  for (const record of resolved) {
    if (isUnsafeRegistryHost(record.address)) {
      throw new CreatorPipelineError(
        "registry must not target a loopback, private, or link-local host"
      );
    }
  }
}

function isUnsafeRegistryIpv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 127) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isUnsafeRegistryIpv6(address: string): boolean {
  const groups = expandIpv6(address);
  if (!groups) return true;
  if (groups.every((group) => group === 0)) return true;
  if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) {
    return true;
  }
  const embedded = embeddedIpv4(groups);
  if (embedded !== null) return isUnsafeRegistryIpv4(embedded);
  if ((groups[0] & 0xfe00) === 0xfc00) return true;
  if ((groups[0] & 0xffc0) === 0xfe80) return true;
  if ((groups[0] & 0xff00) === 0xff00) return true;
  return false;
}

function embeddedIpv4(groups: number[]): string | null {
  const mapped =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  const compatible = groups.slice(0, 6).every((group) => group === 0);
  const nat64 =
    groups[0] === 0x64 &&
    groups[1] === 0xff9b &&
    groups.slice(2, 6).every((group) => group === 0);
  if (!mapped && !compatible && !nat64) return null;
  return [
    groups[6] >> 8,
    groups[6] & 0xff,
    groups[7] >> 8,
    groups[7] & 0xff,
  ].join(".");
}

function expandIpv6(address: string): number[] | null {
  const value = normalizeEmbeddedIpv4(address.toLowerCase());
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

function parseIpv6Groups(groups: string[]): number[] | null {
  if (groups.length !== 8) return null;
  const parsed = groups.map((group) => Number.parseInt(group || "0", 16));
  if (
    parsed.some(
      (value) => !Number.isFinite(value) || value < 0 || value > 0xffff
    )
  ) {
    return null;
  }
  return parsed;
}

/**
 * @description Validates and returns a lowercase npm package name.
 * @param {string} name The candidate package name.
 * @return {string} the trimmed, validated name.
 * @throws {CreatorPipelineError} when the name is empty, over 214 characters,
 * or not a valid lowercase npm package name.
 * @function validatePackageName
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function validatePackageName(name: string): string {
  const value = typeof name === "string" ? name.trim() : "";
  if (!value) {
    throw new CreatorPipelineError("A plugin package name is required");
  }
  if (value.length > 214) {
    throw new CreatorPipelineError("The plugin package name exceeds 214 characters");
  }
  if (!NPM_PACKAGE_NAME.test(value)) {
    throw new CreatorPipelineError(
      `"${value}" is not a valid lowercase npm package name`
    );
  }
  return value;
}

/**
 * @description Strips a trailing `@version` from a package spec.
 * @summary Handles scoped names such as `@scope/name@1.2.3` by searching for the
 * version separator after the leading `@`.
 * @param {string} spec The package spec.
 * @return {string} the package name without a version suffix.
 * @function parsePackageName
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function parsePackageName(spec: string): string {
  const cleaned = spec.trim();
  const separator = cleaned.indexOf("@", 1);
  return separator > 0 ? cleaned.slice(0, separator) : cleaned;
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || "plugin";
}

/**
 * @description Derives a target plugin package name.
 * @summary Prefers an explicit target, then a scoped or named candidate found
 * in the prompt; otherwise scaffolds a `harness-<slug>` name for installs and
 * requires a target for update/remove.
 * @param {string} prompt The request prompt.
 * @param {string | undefined} target Optional explicit target package.
 * @param {CreatorAction} action The resolved action.
 * @return {string} the validated package name.
 * @throws {CreatorPipelineError} when no valid name can be derived, or when
 * update/remove has no target.
 * @function derivePluginName
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function derivePluginName(
  prompt: string,
  target: string | undefined,
  action: CreatorAction
): string {
  if (target) {
    return validatePackageName(parsePackageName(target));
  }
  for (const pattern of NAME_PATTERNS) {
    const match = prompt.match(pattern);
    const candidate = match?.[1] ?? match?.[0];
    if (!candidate) continue;
    const name = parsePackageName(candidate);
    if (NPM_PACKAGE_NAME.test(name)) return name;
  }
  if (action === "remove" || action === "update") {
    throw new CreatorPipelineError(
      `A target plugin package name is required to ${action} a plugin`
    );
  }
  return validatePackageName(`harness-${slugify(prompt)}`);
}

function stepsFor(
  action: CreatorAction,
  sourceKind: CreatorSourceKind
): CreatorPlanStep[] {
  const buildStep: CreatorPlanStep =
    sourceKind === "local"
      ? {
          id: "sandbox-build",
          title: "Copy the local package into an isolated sandbox workspace",
          detail: "Confined to the configured source roots; node_modules and git metadata are skipped.",
        }
      : sourceKind === "files"
        ? {
            id: "sandbox-build",
            title: "Materialize the authored proposal files in an isolated sandbox workspace",
            detail: "Paths are validated POSIX-relative and confined; only hashes are persisted.",
          }
        : {
            id: "sandbox-build",
            title: "Scaffold the plugin package in an isolated sandbox workspace",
            detail: "A plugin package in the current structure, its server side compiled, is generated from the request; no screen.",
          };
  if (action === "remove") {
    return [
      { id: "plan", title: "Resolve the installed plugin and snapshot it for rollback" },
      { id: "preview", title: "Render a preview of the files the removal deletes" },
      { id: "diff", title: "Compute the removal diff against the installed package" },
      { id: "approve", title: "Record an explicit approval before changing the install" },
      { id: "apply", title: "Remove the package through the approval-gated plugin loader" },
      { id: "rollback", title: "Restore the snapshot on rollback" },
    ];
  }
  return [
    { id: "plan", title: "Validate the request and derive the plugin identity" },
    buildStep,
    { id: "validate", title: "Validate the decaf.plugin manifest and bundle entrypoint" },
    { id: "preview", title: "Render a preview artifact and a diff against the installed state" },
    { id: "approve", title: "Record an explicit approval before installing" },
    {
      id: "apply",
      title: "Install the package through the approval-gated plugin loader",
      detail: "Installation never auto-enables the plugin.",
    },
    {
      id: "rollback",
      title:
        action === "update"
          ? "Restore the prior package snapshot on rollback"
          : "Remove the installed package on rollback",
    },
  ];
}

function risksFor(action: CreatorAction): string[] {
  const common = [
    "Enabling a plugin grants process-level trust; installation and enablement are separate approval-gated steps.",
    "No secret value is persisted, returned, logged, or rendered; only masked metadata and references are kept.",
    "Proposals touching protected harness areas (guard/approval, secrets, evaluator, loader trust, audit/redaction, or creator policy) are rejected.",
  ];
  if (action === "remove") {
    return [
      ...common,
      "Removal disables the plugin and deletes its installed directory; rollback restores the pre-removal snapshot.",
    ];
  }
  if (action === "update") {
    return [
      ...common,
      "Update replaces the installed package directory; rollback restores the pre-update snapshot.",
    ];
  }
  return [
    ...common,
    "Rollback removes the newly installed package; a plugin that was already installed is rejected instead of overwritten.",
  ];
}

/**
 * @description Builds a redacted creator plan and its binding hash.
 * @summary Redacts the prompt, registry, source, and summary before returning
 * them; derives `secretReferences` from the raw `input.prompt` so kept
 * `${env:NAME}` / `secret://path` references survive even when another part of
 * the prompt is redacted; derives `step`/`risks` per action; and computes
 * `planHash` over the action, identity, provenance, and redacted prompt so an
 * approval binds to exactly what was shown.
 * @param {PlanInput} input The plan input.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact plan text, defaults to `process.env`.
 * @return {CreatorPlan} the planned request, including `planHash`.
 * @throws {CreatorPipelineError} when `pluginName` is invalid.
 * @function buildPlan
 * @memberOf module:harness-creator
 * @category Plugins
 * @mermaid
 * sequenceDiagram
 *   autonumber
 *   participant S as CreatorPipelineService
 *   participant P as planner
 *   participant R as redaction
 *   S->>P: buildPlan(input)
 *   activate P
 *   P->>R: redactSecrets(prompt/registry/source)
 *   deactivate P
 *   activate R
 *   R-->>P: redacted values
 *   deactivate R
 *   activate P
 *   P->>P: validatePackageName(pluginName)
 *   P->>P: stepsFor / risksFor / secretReferences
 *   P->>P: sha256(action, identity, provenance, prompt)
 *   P-->>S: CreatorPlan + planHash
 *   deactivate P
 */
export function buildPlan(
  input: PlanInput,
  environment: NodeJS.ProcessEnv = process.env
): CreatorPlan {
  const createdAt = input.createdAt ?? Date.now();
  const prompt = redactSecrets(input.prompt, environment);
  const pluginName = validatePackageName(input.pluginName);
  const planWithoutHash = {
    version: 1 as const,
    action: input.action,
    pluginName,
    ...(input.registry
      ? { registry: redactSecrets(input.registry, environment) }
      : {}),
    ...(input.source
      ? { source: redactSecrets(input.source, environment) }
      : {}),
    sourceKind: input.sourceKind,
    ...(input.filesDigest ? { filesDigest: input.filesDigest } : {}),
    ...(input.parts ? { parts: input.parts } : {}),
    summary: redactSecrets(
      summaryFor(input.action, pluginName, input.sourceKind, input.parts),
      environment
    ),
    steps: stepsFor(input.action, input.sourceKind),
    risks: risksFor(input.action),
    secretReferences: secretReferences(input.prompt),
    createdAt,
  };
  const planHash = createHash("sha256")
    .update(
      JSON.stringify({
        action: planWithoutHash.action,
        pluginName: planWithoutHash.pluginName,
        registry: planWithoutHash.registry,
        source: planWithoutHash.source,
        sourceKind: planWithoutHash.sourceKind,
        filesDigest: planWithoutHash.filesDigest,
        parts: planWithoutHash.parts,
        prompt,
      })
    )
    .digest("hex");
  return { ...planWithoutHash, planHash };
}

function summaryFor(
  action: CreatorAction,
  pluginName: string,
  sourceKind: CreatorSourceKind,
  parts?: CreatorPluginParts
): string {
  const origin =
    sourceKind === "local"
      ? "from the provided local package"
      : sourceKind === "files"
        ? "from the authored proposal files"
        : "by scaffolding a new package from the request";
  if (action === "remove") {
    return `Remove the installed plugin ${pluginName}; a snapshot is kept so the change can be rolled back.`;
  }
  if (action === "update") {
    return `Update plugin ${pluginName} ${origin}, then install it through the approval-gated loader.`;
  }
  const added = `Add plugin ${pluginName} ${origin}, then install it through the approval-gated loader.`;
  return parts ? `${added} ${scaffoldLimits(parts, false)}` : added;
}
