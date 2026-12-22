import {
  egressFetch,
  isWebError,
  resolveEgressTarget,
  type EgressPolicy,
} from "@decaf-ts/integrations/web";
import { extractCredentialReferences } from "@decaf-ts/integrations/secrets";
import type {
  ProviderConnectionTestResult,
  ProviderModelsResult,
} from "../../shared/contracts";
import type { ProviderModelRecord } from "../../shared/models/CustomProviderModel";
import {
  ProviderEgressError,
  ProviderValidationError,
} from "../../shared/errors";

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

/**
 * @description Validate the persisted provider base URL
 * @summary Only https origins are accepted, embedded credentials are refused,
 * and query/fragment components are rejected so the connection test always
 * targets a plain provider base.
 * @param {string} value - the stored base URL.
 * @return {URL} the parsed URL.
 * @throws {ProviderValidationError} when the URL is not an https provider base.
 */
export function validateProviderBaseUrl(value: string): URL {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) {
    throw new ProviderValidationError("A provider base URL is required");
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ProviderValidationError(
      `Provider base URL "${trimmed}" is not a valid URL`
    );
  }
  if (url.protocol !== "https:") {
    throw new ProviderValidationError("Provider base URLs must use https");
  }
  if (url.username || url.password) {
    throw new ProviderValidationError(
      "Provider base URLs must not embed credentials"
    );
  }
  if (url.search || url.hash) {
    throw new ProviderValidationError(
      "Provider base URLs must not include a query string or fragment"
    );
  }
  return url;
}

/**
 * @description Derive the models endpoint from the configured base URL
 * @summary The path is appended to the configured base only; a caller can
 * never supply an arbitrary URL.
 * @param {URL} base - the validated base URL.
 * @return {URL} the `/models` endpoint under the same origin and path prefix.
 */
export function providerModelsEndpoint(base: URL): URL {
  const endpoint = new URL(base.toString());
  const prefix = endpoint.pathname.endsWith("/")
    ? endpoint.pathname
    : `${endpoint.pathname}/`;
  endpoint.pathname = `${prefix}models`.replace(/\/{2,}/g, "/");
  endpoint.search = "";
  endpoint.hash = "";
  return endpoint;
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
 * ones are read, and any other is left empty.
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
      "contextWindow"
    );
    const maxTokens = tokens(
      entry,
      "max_output_tokens",
      "max_completion_tokens",
      "max_tokens"
    );
    records.set(id, {
      id,
      ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
      ...(contextWindow ? { contextWindow } : {}),
      ...(maxTokens ? { maxTokens } : {}),
    });
  }
  return [...records.values()];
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

/**
 * Requests `/models` under the provider's address through the central egress
 * policy: https only, bounded, no redirect, and no private, loopback, link-local
 * or metadata target unless the operator allowlisted the host. The key goes only
 * in the header of this request.
 */
async function requestListing(
  options: TestProviderConnectionOptions
): Promise<ListingAnswer> {
  const base = validateProviderBaseUrl(options.baseUrl);
  const policy: EgressPolicy = {
    allowlist: providerTestAllowlist(options.env),
    ...(options.resolveHost ? { resolveHost: options.resolveHost } : {}),
  };
  const url = providerModelsEndpoint(base).toString();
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

  const timeoutMs = Math.max(
    1_000,
    typeof options.timeoutMs === "number"
      ? options.timeoutMs
      : PROVIDER_TEST_TIMEOUT_MS
  );
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.apiKey) {
    headers.authorization = `Bearer ${options.apiKey}`;
  } else if (options.credentialRef && options.resolveCredential) {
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
    headers.authorization = `Bearer ${key.trim()}`;
  }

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
        payload: await response.json().catch(() => undefined),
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
 * @summary Calls only the `/models` path under the stored address. The result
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
