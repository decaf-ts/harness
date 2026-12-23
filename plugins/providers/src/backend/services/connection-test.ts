import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import {
  egressFetch,
  isBlockedHostname,
  isWebError,
  resolveEgressTarget,
  type EgressPolicy,
} from "@decaf-ts/integrations/web";
import { extractCredentialReferences } from "@decaf-ts/integrations/secrets";
import type { LlmCore } from "@decaf-ts/harness/llm";
import type {
  ProviderConnectionTestResult,
  ProviderModelTestResult,
  ProviderModelsResult,
} from "../../shared/contracts";
import {
  providerAddress,
  providerApiBase,
  anthropicKeyHeaders,
  type ProviderAddressProblem,
} from "../../shared/address";
import type { ProviderModelRecord } from "../../shared/models/CustomProviderModel";
import {
  ProviderEgressError,
  ProviderValidationError,
} from "../../shared/errors";
import { SdkClient, type SdkProtocol } from "../llm/sdk-client";

/** Env var holding the comma-separated host allowlist for dev endpoints. */
export const PROVIDER_TEST_ALLOWLIST_ENV =
  "HARNESS__PROVIDERS__ALLOWED_HOSTS";

/** Default bounded connection-test timeout. */
export const PROVIDER_TEST_TIMEOUT_MS = 8_000;

/**
 * @description Options accepted by {@link testProviderConnection}
 * @summary `resolveCredential` is invoked only for a `${credential:...}`
 * reference and its resolved value is confined to the outbound request.
 * @interface TestProviderConnectionOptions
 * @category Providers
 */
export interface TestProviderConnectionOptions {
  providerId: string;
  baseUrl: string;
  /** Protocol of the provider; absent is `openai-completions`. */
  protocol?: string;
  credentialRef?: string;
  /** Key typed by the user, used for this request instead of a reference. */
  apiKey?: string;
  resolveCredential?: (reference: string) => Promise<string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Name resolution of the egress policy; replaced only by tests. */
  resolveHost?: EgressPolicy["resolveHost"];
  env?: NodeJS.ProcessEnv;
}

function canonicalHost(value: string): string {
  return value.trim().toLowerCase().replace(/^\[|\]$/g, "");
}

/**
 * @description Parse the explicit dev-host allowlist
 * @summary The allowlist is an operator setting; a provider request can never
 * widen it. Empty entries are ignored.
 * @param {NodeJS.ProcessEnv} [env] - environment to read.
 * @return {string[]} canonical hostnames.
 */
export function providerTestAllowlist(
  env: NodeJS.ProcessEnv = process.env
): string[] {
  const raw = env[PROVIDER_TEST_ALLOWLIST_ENV];
  if (typeof raw !== "string" || raw.trim().length === 0) return [];
  return [
    ...new Set(
      raw
        .split(",")
        .map(canonicalHost)
        .filter((host) => host.length > 0)
    ),
  ];
}

const ADDRESS_PROBLEMS: Readonly<Record<ProviderAddressProblem, string>> = {
  required: "A provider base URL is required",
  invalid:
    "The provider base URL is not a valid http or https address; it must not have a user, a query or a fragment",
};

/**
 * @description Read the address of a provider, or refuse it
 * @summary Applies {@link providerAddress}, the rule the form uses too.
 * @param {unknown} value - the address as typed or stored.
 * @return {string} the base address, `http` or `https`.
 * @throws {ProviderValidationError} when the address cannot be used.
 */
export function requireProviderAddress(value: unknown): string {
  const { address, problem } = providerAddress(value);
  if (problem) throw new ProviderValidationError(ADDRESS_PROBLEMS[problem]);
  return address;
}

/** The one page of a listing that is read: the largest Anthropic and Gemini give. */
const LISTING_PAGE: Readonly<Record<string, readonly [string, string]>> = {
  "anthropic-messages": ["limit", "1000"],
  "google-generative-ai": ["pageSize", "1000"],
};

/** API version Anthropic requires on every request. */
const ANTHROPIC_VERSION = "2023-06-01";

/**
 * @description Derive the models endpoint from the configured base URL
 * @summary The path is appended to the base of the protocol ({@link providerApiBase}); a
 * caller can never supply an arbitrary URL.
 * @param {URL} base - the validated base URL.
 * @param {string} [protocol] - the protocol of the provider.
 * @return {URL} the `/models` endpoint under the same origin and path prefix.
 */
export function providerModelsEndpoint(base: URL, protocol?: string): URL {
  const endpoint = new URL(providerApiBase(protocol, base.toString()));
  const prefix = endpoint.pathname.endsWith("/")
    ? endpoint.pathname
    : `${endpoint.pathname}/`;
  endpoint.pathname = `${prefix}models`.replace(/\/{2,}/g, "/");
  endpoint.search = "";
  endpoint.hash = "";
  const page = protocol ? LISTING_PAGE[protocol] : undefined;
  if (page) endpoint.searchParams.set(...(page as [string, string]));
  return endpoint;
}

/** The key, in the header the protocol reads it from. */
function listingHeaders(
  protocol: string | undefined,
  address: string,
  key: string | undefined
): Record<string, string> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (protocol === "anthropic-messages") {
    headers["anthropic-version"] = ANTHROPIC_VERSION;
    if (key) Object.assign(headers, anthropicKeyHeaders(address, key));
  } else if (protocol === "google-generative-ai") {
    if (key) headers["x-goog-api-key"] = key;
  } else if (key) {
    headers["authorization"] = `Bearer ${key}`;
  }
  return headers;
}

/**
 * A Gemini listing in the shape of the others: models that generate content, with the
 * `models/` prefix of their resource name removed. Any other payload is returned as it is.
 */
function listingOfProtocol(protocol: string | undefined, payload: unknown): unknown {
  const models = (payload as { models?: unknown } | null | undefined)?.models;
  if (protocol !== "google-generative-ai" || !Array.isArray(models)) return payload;
  return {
    data: models
      .filter((entry) => entry?.supportedGenerationMethods?.includes("generateContent") !== false)
      .map((entry) => ({
        id: typeof entry?.name === "string" ? entry.name.replace(/^models\//, "") : undefined,
        name: entry?.displayName,
        context_window: entry?.inputTokenLimit,
        max_output_tokens: entry?.outputTokenLimit,
      })),
  };
}

function timeoutReason(timeoutMs: number): string {
  return `Connection test timed out after ${timeoutMs}ms`;
}

function isAbort(error: unknown): boolean {
  return (
    !!error &&
    typeof error === "object" &&
    ((error as { name?: string }).name === "AbortError" ||
      (error as { name?: string }).name === "TimeoutError")
  );
}

function countModels(payload: unknown): number | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const data = (payload as { data?: unknown }).data;
  return Array.isArray(data) ? data.length : undefined;
}

/**
 * @description Extract the fast-tier model ids from a `/models` catalogue listing
 * @summary A model id is listed when its entry has a `service_tiers` item with id `priority` or
 * a name equal to `fast` (case-insensitive), or an `additional_speed_tiers` array containing
 * `fast`. Vendor names are never consulted.
 * @param {unknown} payload - the parsed `/models` response body.
 * @return {string[]} matching model ids in listing order.
 * @function detectFastModels
 */
export function detectFastModels(payload: unknown): string[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? (payload as { data?: unknown }).data
      : undefined;
  if (!Array.isArray(list)) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : "";
    if (!id || seen.has(id)) continue;
    const tiers = Array.isArray(record.service_tiers) ? record.service_tiers : [];
    const tierFast = tiers.some((tier) => {
      if (!tier || typeof tier !== "object") return false;
      const item = tier as Record<string, unknown>;
      const tierId = typeof item.id === "string" ? item.id.toLowerCase() : "";
      const tierName = typeof item.name === "string" ? item.name.trim().toLowerCase() : "";
      return tierId === "priority" || tierName === "fast";
    });
    const speeds = Array.isArray(record.additional_speed_tiers) ? record.additional_speed_tiers : [];
    const speedFast = speeds.some(
      (value) => typeof value === "string" && value.trim().toLowerCase() === "fast"
    );
    if (tierFast || speedFast) {
      seen.add(id);
      found.push(id);
    }
  }
  return found;
}

/** First positive whole number among the fields of a listing entry. */
function tokens(
  entry: Record<string, unknown>,
  ...fields: string[]
): number | undefined {
  return fields
    .map((field) => entry[field])
    .find(
      (value): value is number => Number.isInteger(value) && Number(value) > 0
    );
}

/**
 * @description Read the model records of a `/models` listing
 * @summary There is no standard for the names of the optional fields: the common
 * ones are read, and any other is left empty. Vision comes from the list of input
 * modalities (`architecture.input_modalities` or `input_modalities`: whether it has
 * `image`) or from the boolean `capabilities.vision`. Reasoning levels come from
 * `reasoning.supported_efforts`, which lists them high to low and is read reversed.
 * A list of supported parameters names no level and is not read, and nothing is
 * deduced from the id or name of a model.
 * @param {unknown} payload - the parsed response body.
 * @return {ProviderModelRecord[]} one record for each usable model id, in order.
 * @function modelsOfListing
 */
export function modelsOfListing(payload: unknown): ProviderModelRecord[] {
  const list = Array.isArray(payload)
    ? payload
    : (payload as { data?: unknown } | null | undefined)?.data;
  const records = new Map<string, ProviderModelRecord>();
  for (const entry of Array.isArray(list) ? list : []) {
    if (!entry || typeof entry !== "object") continue;
    const { id, name = entry.display_name } = entry;
    if (typeof id !== "string" || !isModelId(id) || records.has(id)) continue;
    const contextWindow = tokens(
      entry,
      "context_window",
      "context_length",
      "contextWindow",
      "max_input_tokens"
    );
    const maxTokens = tokens(
      entry,
      "max_output_tokens",
      "max_completion_tokens",
      "max_tokens"
    );
    const modalities =
      entry.architecture?.input_modalities ?? entry.input_modalities;
    const vision = Array.isArray(modalities)
      ? modalities.includes("image")
      : entry.capabilities?.vision ?? entry.capabilities?.image_input?.supported;
    const levels = entry.reasoning?.supported_efforts;
    const reasoningEfforts = Array.isArray(levels)
      ? levels.filter(isReasoningLevel).slice(0, MAX_REASONING_LEVELS).reverse()
      : [];
    records.set(id, {
      id,
      ...(typeof vision === "boolean" ? { vision } : {}),
      ...(reasoningEfforts.length ? { reasoningEfforts } : {}),
      ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
      ...(contextWindow ? { contextWindow } : {}),
      ...(maxTokens ? { maxTokens } : {}),
    });
  }
  return [...records.values()];
}

/** Most reasoning levels of one model. */
export const MAX_REASONING_LEVELS = 16;

/** Whether a value can be a reasoning level: one word of at most 64 characters. */
export function isReasoningLevel(value: unknown): value is string {
  return typeof value === "string" && /^\S{1,64}$/.test(value);
}

/** Whether a text can be a model id: one word of at most 200 characters. */
export function isModelId(value: string): boolean {
  return value.length > 0 && value.length <= 200 && !/\s/.test(value);
}

/** What came back from the `/models` request; no `status` when nothing did. */
interface ListingAnswer {
  url: string;
  latencyMs: number;
  status?: number;
  payload?: unknown;
  timedOut?: boolean;
  reason?: string;
}

/** This machine and the local network. Link-local, where cloud metadata lives, is not in it. */
const LOCAL = new BlockList();
LOCAL.addSubnet("127.0.0.0", 8);
LOCAL.addSubnet("10.0.0.0", 8);
LOCAL.addSubnet("172.16.0.0", 12);
LOCAL.addSubnet("192.168.0.0", 16);
LOCAL.addAddress("::1", "ipv6");
LOCAL.addSubnet("fc00::", 7, "ipv6");

/** Cloud metadata and credential addresses that sit inside the private range. */
const METADATA = new BlockList();
METADATA.addAddress("fd00:ec2::254", "ipv6");
METADATA.addAddress("fd00:ec2::23", "ipv6");
METADATA.addAddress("fd20:ce::254", "ipv6");

function isLocalAddress(address: string): boolean {
  const family = isIP(address) === 6 ? "ipv6" : "ipv4";
  return LOCAL.check(address, family) && !METADATA.check(address, family);
}

/**
 * The policy that lets the address of a provider be on this machine or on the local network:
 * its host is allowed only when every address it resolves to is one of those, and those
 * addresses are then the only ones the request may use. A name the shared policy blocks, other
 * than `localhost`, is never allowed this way. Anything else keeps the default rules.
 */
async function providerPolicy(
  url: string,
  options: TestProviderConnectionOptions
): Promise<EgressPolicy> {
  const allowlist = providerTestAllowlist(options.env);
  const policy: EgressPolicy = {
    allowlist,
    ...(options.resolveHost ? { resolveHost: options.resolveHost } : {}),
  };
  const host = canonicalHost(new URL(url).hostname);
  if (allowlist.includes(host)) return policy;
  const name = host.replace(/\.+$/, "");
  if (!isIP(name) && name !== "localhost" && isBlockedHostname(name)) return policy;
  const resolve =
    options.resolveHost ?? ((name: string) => lookup(name, { all: true }));
  // A name that does not resolve is left to the policy, which says so.
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await Promise.resolve(resolve(host)).catch(() => []);
  if (!addresses.length || !addresses.every(({ address }) => isLocalAddress(address))) {
    return policy;
  }
  return { allowlist: [...allowlist, host], resolveHost: async () => addresses };
}

/** The egress policy of the providers, after it accepted the target. */
async function requireEgressTarget(
  url: string,
  options: TestProviderConnectionOptions
): Promise<EgressPolicy> {
  const policy = await providerPolicy(url, options);
  try {
    await resolveEgressTarget(url, policy);
  } catch (error: unknown) {
    if (isWebError(error)) {
      if (error.webCode === "WEB_INVALID_URL") {
        throw new ProviderValidationError(error.message);
      }
      throw new ProviderEgressError(error.message);
    }
    throw new ProviderEgressError(
      `The provider target could not be validated: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  return policy;
}

/** The key of one request: the typed one, or the stored reference resolved. */
async function bearerKey(
  options: TestProviderConnectionOptions
): Promise<string | undefined> {
  if (options.apiKey) return options.apiKey;
  if (!options.credentialRef || !options.resolveCredential) return undefined;
  if (extractCredentialReferences(options.credentialRef).length === 0) {
    throw new ProviderValidationError(
      "Provider credentials must be stored as a ${credential:...} reference"
    );
  }
  const key = await options.resolveCredential(options.credentialRef);
  if (!key || !key.trim().length) {
    throw new ProviderEgressError(
      "The configured provider credential did not resolve to a value"
    );
  }
  if (/\s/.test(key.trim())) {
    throw new ProviderEgressError(
      "The configured provider credential is not valid: it has white space inside"
    );
  }
  return key.trim();
}

/**
 * Requests `/models` under the provider's address through the central egress
 * policy: bounded, no redirect, and no link-local or metadata target unless the
 * operator allowlisted the host. A provider may be on this machine or on the local
 * network. The key goes only in the header of this request.
 */
async function requestListing(
  options: TestProviderConnectionOptions
): Promise<ListingAnswer> {
  const base = new URL(requireProviderAddress(options.baseUrl));
  const url = providerModelsEndpoint(base, options.protocol).toString();
  const policy = await requireEgressTarget(url, options);

  const timeoutMs = Math.max(
    1_000,
    typeof options.timeoutMs === "number"
      ? options.timeoutMs
      : PROVIDER_TEST_TIMEOUT_MS
  );
  const headers = listingHeaders(options.protocol, url, await bearerKey(options));

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const { response } = await egressFetch(
      url,
      { method: "GET", headers, signal: controller.signal },
      {
        ...policy,
        maxRedirects: 0,
        ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      }
    );
    const latencyMs = Date.now() - started;
    const { status } = response;
    if (response.ok) {
      return {
        url,
        latencyMs,
        status,
        payload: listingOfProtocol(
          options.protocol,
          await response.json().catch(() => undefined)
        ),
      };
    }
    // a body that cannot be cancelled does not change the result
    await response.body?.cancel().catch(() => undefined);
    return {
      url,
      latencyMs,
      status,
      reason:
        status === 401 || status === 403
          ? "The provider rejected the configured credential"
          : `The provider responded with status ${status}`,
    };
  } catch (error: unknown) {
    const latencyMs = Date.now() - started;
    if (isAbort(error) || controller.signal.aborted) {
      return { url, latencyMs, timedOut: true, reason: timeoutReason(timeoutMs) };
    }
    if (isWebError(error)) {
      if (error.webCode === "WEB_BLOCKED_URL") {
        throw new ProviderEgressError(error.message);
      }
      return { url, latencyMs, reason: error.message };
    }
    return {
      url,
      latencyMs,
      reason: `The provider could not be reached: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @description Test a configured provider through the central egress policy
 * @summary Calls only the models path of the protocol under the stored address. The result
 * names status, latency, and cause but never the credential value or the
 * provider body.
 * @param {TestProviderConnectionOptions} options - the provider and resolver.
 * @return {Promise<ProviderConnectionTestResult>} the secret-safe result.
 * @throws {ProviderValidationError} when the base URL is invalid.
 * @throws {ProviderEgressError} when the egress policy refuses the target.
 * @function testProviderConnection
 * @category Providers
 */
export async function testProviderConnection(
  options: TestProviderConnectionOptions
): Promise<ProviderConnectionTestResult> {
  const { payload, reason, timedOut, status, ...answer } =
    await requestListing(options);
  const models = countModels(payload);
  return {
    ok: !reason,
    providerId: options.providerId,
    ...answer,
    ...(status !== undefined ? { status } : {}),
    ...(models !== undefined ? { models } : {}),
    ...(payload !== undefined ? { fastModels: detectFastModels(payload) } : {}),
    ...(timedOut ? { timedOut } : {}),
    ...(reason ? { reason } : {}),
  };
}

/**
 * @description List the models of a provider through the central egress policy
 * @param {TestProviderConnectionOptions} options - the address and the key to use.
 * @return {Promise<ProviderModelsResult>} the records; `supported: false` when the
 * provider answers 404 or 405, and a `reason` with no models for any other failure.
 * @throws {ProviderValidationError} when the address is invalid.
 * @throws {ProviderEgressError} when the egress policy refuses the address.
 * @function listProviderModels
 * @category Providers
 */
export async function listProviderModels(
  options: TestProviderConnectionOptions
): Promise<ProviderModelsResult> {
  const { status, payload, reason } = await requestListing(options);
  if (status === 404 || status === 405) return { supported: false, models: [] };
  if (reason) return { supported: true, models: [], reason };
  const models = modelsOfListing(payload);
  return {
    supported: true,
    models,
    ...(models.length ? {} : { reason: "The provider listed no models" }),
  };
}

/**
 * @description Send one minimal message to a model, through the central egress policy
 * @summary The client of the protocol sends it, with the fewest output tokens the protocol
 * takes, to the stored address only, with no redirect and the key in the header alone. The first stream frame decides.
 * The result names status, latency and cause, never the key or the provider body: the client's
 * own error carries part of that body and is never repeated.
 * @param {TestProviderConnectionOptions} options - the provider, the model and the resolver.
 * @return {Promise<ProviderModelTestResult>} the secret-safe result.
 * @throws {ProviderValidationError} when the base URL is invalid.
 * @throws {ProviderEgressError} when the egress policy refuses the target or the credential does not resolve.
 * @function testProviderModel
 * @category Providers
 */
export async function testProviderModel(
  options: TestProviderConnectionOptions & { model: string; llmCore: LlmCore }
): Promise<ProviderModelTestResult> {
  const { llmCore, providerId, model } = options;
  const baseUrl = requireProviderAddress(options.baseUrl);
  const policy = await requireEgressTarget(baseUrl, options);
  const apiKey = await bearerKey(options);
  const answer = { providerId, model };
  if (!apiKey) {
    return { ok: false, ...answer, latencyMs: 0, reason: "The provider has no API key" };
  }
  const timeoutMs = options.timeoutMs ?? PROVIDER_TEST_TIMEOUT_MS;
  let status: number | undefined;
  let blocked: unknown;
  const config = llmCore.resolveLlmConfig(providerId, {
    baseUrl,
    model,
    apiKey,
    noEnvironmentKey: true,
    fetch: (async (input: string, init: RequestInit) => {
      try {
        const { response } = await egressFetch(input, init, {
          ...policy,
          maxRedirects: 0,
          ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
        });
        status = response.status;
        return response;
      } catch (error: unknown) {
        if (isWebError(error) && error.webCode === "WEB_BLOCKED_URL") blocked = error;
        throw error;
      }
    }) as typeof fetch,
  });
  const started = Date.now();
  let answered = false;
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  const read = async (): Promise<void> => {
    const protocol = options.protocol ?? "openai-completions";
    const ping = {
      messages: [{ id: "ping", role: "user" as const, content: "ping" }],
      // the Responses API refuses fewer than 16 output tokens
      maxTokens: protocol === "openai-responses" ? 16 : 1,
    };
    const client =
      protocol === "openai-completions"
        ? new llmCore.ChatCompletionsClient(config)
        : new SdkClient(protocol as SdkProtocol, config, llmCore);
    const body =
      protocol === "openai-completions"
        ? llmCore.buildOpenAiRequestBody(config, ping)
        : { request: ping };
    for await (const frame of client.stream(body, { signal: controller.signal })) {
      const payload = frame === "[DONE]" ? undefined : JSON.parse(frame);
      answered = !!payload && !payload.error;
      break;
    }
  };
  try {
    // Its own deadline: a transport may not abort a body that already started and then stalls.
    await Promise.race([
      read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error("timeout"));
        }, timeoutMs);
      }),
    ]);
  } catch {
    if (blocked) throw new ProviderEgressError((blocked as Error).message);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  const result = { ...answer, latencyMs: Date.now() - started, ...(status !== undefined ? { status } : {}) };
  if (answered) return { ok: true, ...result };
  if (timedOut) {
    return { ok: false, ...result, timedOut: true, reason: timeoutReason(timeoutMs) };
  }
  return {
    ok: false,
    ...result,
    reason:
      status === undefined
        ? "The provider could not be reached"
        : status === 401 || status === 403
          ? "The provider rejected the configured credential"
          : status < 300
            ? "The provider did not answer the test message"
            : `The provider responded with status ${status}`,
  };
}
