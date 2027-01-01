import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  CredentialResolver,
  extractCredentialReferences,
  type CredentialReferenceStore,
} from "@decaf-ts/integrations/secrets";
import type { AccountAnswer, AccountQuery, ProviderAccount } from "../../shared/accounts";
import {
  PROVIDER_ADDED_EVENT,
  PROVIDER_CATALOG_CHANGED_EVENT,
  PROVIDER_DEFAULT_CHANGED_EVENT,
  PROVIDER_REMOVED_EVENT,
  PROVIDER_TESTED_EVENT,
  PROVIDER_UPDATED_EVENT,
  type EventBusLike,
  type LlmSelectorLike,
  type ProviderConnectionTestResult,
  type ProviderContributionLike,
  type ProviderDefaultView,
  type ProviderModelTestRequest,
  type ProviderModelsRequest,
  type ProviderModelsResult,
  type ProviderModelTestResult,
  type ProviderPinnedSession,
  type ProviderRemovalResult,
  type ProviderSettingsSave,
  type ProviderSecretStoreLike,
  type ProviderSettingsView,
  type ProviderUpdateRequest,
  type ProviderWriteRequest,
  type SessionLogLike,
} from "../../shared/contracts";
import {
  ProviderConflictError,
  ProviderNotFoundError,
  ProviderValidationError,
  ProvidersError,
  ProviderEgressError,
} from "../../shared/errors";
import {
  CustomProvider,
  DEFAULT_CUSTOM_PROVIDER,
  DEFAULT_PROVIDER_PROTOCOL,
  PROVIDER_ID_PATTERN,
  PROVIDER_PROTOCOLS,
  type ProviderProtocol,
} from "../../shared/models/CustomProvider";
import {
  CustomProviderModel,
  providerModelRecords,
} from "../../shared/models/CustomProviderModel";
import {
  ProviderDefault,
  PROVIDER_DEFAULT_ID,
} from "../../shared/models/ProviderDefault";
import {
  isModelId,
  isReasoningLevel,
  listProviderModels,
  MAX_REASONING_LEVELS,
  requestAccount,
  requireProviderAddress,
  testProviderConnection,
  testProviderModel,
  type TestProviderConnectionOptions,
} from "./connection-test";
import { typedPrices, type CostPrices, type PriceCatalog } from "./price-catalog";
import { AccountAnswers } from "./account-answers";
import { createSdkAdapter } from "../adapters";
import { composeProviderAddress, providerAddress, providerHostChanged } from "../../shared/address";
import type { LlmCore } from "@decaf-ts/harness/llm";

/** Organization id used by the single-organization scoped credential store. */
const DEFAULT_ORGANIZATION_ID = "organization";
/** Reserved built-in provider ids that cannot be user-managed. */
const RESERVED_PROVIDER_IDS = new Set(["mock"]);
const SECRET_REF_PREFIX = "secretRef:";
// A save waits for the model listing of the host.
const SAVE_LISTING_TIMEOUT_MS = 1_500;
/**
 * Operator allowlist of environment-sourced credential names. Request-supplied
 * references can only read the environment through this list; this includes a
 * scoped credential binding's `secretRef` target, because the binding store is
 * backed by the process environment. An unlisted name must not be read.
 */
const ENV_CREDENTIAL_ALLOWLIST_ENV = "HARNESS__PROVIDERS__ENV_CREDENTIALS";

/**
 * The persistence keys its index in a plain object, where a name such as
 * `constructor` finds the member of the object and the write fails.
 */
function refuseObjectMemberId(id: string): void {
  if (id in Object.prototype) {
    throw new ProviderValidationError(`"${id}" cannot be used as a provider id`);
  }
}

function credentialToken(name: string): string {
  return `\${credential:${name}}`;
}

function credentialName(secretRef: string): string {
  const trimmed = secretRef.trim();
  if (/^secretRef:/i.test(trimmed)) {
    return trimmed.slice(SECRET_REF_PREFIX.length).trim();
  }
  const token = /^\$\{credential:([^}]*)\}$/i.exec(trimmed);
  if (token) return token[1].trim();
  return trimmed;
}

function isReservedProviderSecretName(name: string): boolean {
  return (
    typeof name === "string" && /^HARNESS_PROVIDER_/i.test(name.trim())
  );
}

function providerSecretName(providerId: string): string {
  const id = typeof providerId === "string" ? providerId.trim() : "";
  if (!id) return "";
  let encoded = "";
  for (const byte of new TextEncoder().encode(id)) {
    encoded += byte.toString(16).padStart(2, "0").toUpperCase();
  }
  return `HARNESS_PROVIDER_${encoded}_API_KEY`;
}

function envCredentialAllowlist(
  env: NodeJS.ProcessEnv = process.env
): Set<string> {
  const raw = env[ENV_CREDENTIAL_ALLOWLIST_ENV];
  if (typeof raw !== "string" || raw.trim().length === 0) return new Set();
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
  );
}

interface EffectiveCredentialBindingLike {
  binding?: { id?: string; secretRef?: string; provider?: string };
  effectiveScope?: string;
  sourceId?: string;
}

interface EffectiveBindingsLike {
  resolveCredential(
    scope: { organizationId: string },
    key: string
  ): Promise<EffectiveCredentialBindingLike>;
}

/**
 * @description Runtime dependencies attached by the providers bundle
 * @summary Kept structural so the plugin does not import the harness core.
 * @interface ProvidersAttachOptions
 * @category Providers
 */
export interface ProvidersAttachOptions {
  pluginId?: string;
  context?: unknown;
  llm?: LlmSelectorLike;
  bus?: EventBusLike;
  sessions?: SessionLogLike;
  /** Encrypted secret store used to provision raw provider API keys. */
  secrets?: ProviderSecretStoreLike;
  registerLlmProvider?: (
    contribution: ProviderContributionLike
  ) => () => void;
  /** Name resolution and transport of the calls to `/models`; replaced only by tests. */
  egress?: Pick<TestProviderConnectionOptions, "resolveHost" | "fetchImpl">;
  /** The host's LLM module, which builds and sends the test of one model. */
  llmCore?: LlmCore;
  /** The host's cost service, which takes the prices of the registered models. */
  cost?: CostPrices;
  /** The public prices, for the providers whose address it knows. */
  priceCatalog?: PriceCatalog;
}

function isNotFound(error: unknown): boolean {
  if (error instanceof NotFoundError) return true;
  if (!error || typeof error !== "object") return false;
  const coded = error as { code?: unknown; name?: unknown };
  return coded.code === 404 || coded.name === "NotFoundError";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isCredentialToken(value: unknown): boolean {
  return (
    typeof value === "string" &&
    /^\$\{credential:[^}\s]+\}$/.test(value.trim())
  );
}

function normalizeCredentialReference(
  value: unknown
): string | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  if (!trimmed) return undefined;
  if (isCredentialToken(trimmed)) return trimmed;
  if (/^secretRef:[^\s]+$/i.test(trimmed)) {
    return `\${credential:${trimmed.slice(SECRET_REF_PREFIX.length).trim()}}`;
  }
  throw new ProviderValidationError(
    "Provider credentials must be stored through the scoped credentials surface; supply a ${credential:NAME} reference instead of key material"
  );
}

/** Largest token count accepted for a model, far above any real one. */
const MAX_TOKENS = 1_000_000_000;

function coerceTokens(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const tokens = Number(value);
  if (!Number.isInteger(tokens) || tokens < 1 || tokens > MAX_TOKENS) {
    throw new ProviderValidationError(
      `${field} of a provider model must be a positive whole number`
    );
  }
  return tokens;
}

/** A typed price: nothing for a blank one, else a number of 0 or more. */
function coerceRate(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" && !value.trim()) return undefined;
  const rate = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(rate) || rate < 0) {
    throw new ProviderValidationError(`${field} of a provider model must be a number, 0 or more`);
  }
  return rate;
}

/** The price fields of a model: both rates and their currency, or nothing. */
function coercePrice(
  source: Record<string, unknown>
): { inputPerMillion?: number; outputPerMillion?: number; currency?: string } {
  const inputPerMillion = coerceRate(source.inputPerMillion, "inputPerMillion");
  const outputPerMillion = coerceRate(source.outputPerMillion, "outputPerMillion");
  const currency = String(source.currency ?? "").trim().toUpperCase();
  if (currency && !/^[A-Z]{3}$/.test(currency)) {
    throw new ProviderValidationError("currency of a provider model must be a 3-letter code, such as USD");
  }
  if ((inputPerMillion === undefined) !== (outputPerMillion === undefined)) {
    throw new ProviderValidationError("Give both the input and the output price of a model, or none");
  }
  return inputPerMillion === undefined
    ? {}
    : { inputPerMillion, outputPerMillion, currency: currency || "USD" };
}

/** Body keys the server builds; a reasoning mapping may not replace them. */
const BUILT_BODY_KEYS = [
  "model",
  "messages",
  "stream",
  "stream_options",
  "tools",
  "tool_choice",
  "max_tokens",
  "max_completion_tokens",
  // what the other API formats build
  "input",
  "instructions",
  "store",
  "system",
  "contents",
  "systemInstruction",
  "max_output_tokens",
];
/** Longest reasoning mapping of one model, as JSON. */
const MAX_REASONING_PARAMETERS_LENGTH = 4_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isJson(value: unknown, depth = 0): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return true;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (depth > 8 || !(Array.isArray(value) || isPlainObject(value))) return false;
  return Object.values(value).every((entry) => isJson(entry, depth + 1));
}

function coerceReasoningEfforts(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const levels = Array.isArray(value)
    ? value.map((level) => (typeof level === "string" ? level.trim() : level))
    : undefined;
  const unique = [...new Set(levels?.filter((level) => level !== ""))];
  if (
    !levels ||
    unique.length > MAX_REASONING_LEVELS ||
    !unique.every(isReasoningLevel)
  ) {
    throw new ProviderValidationError(
      `reasoningEfforts must be a list of at most ${MAX_REASONING_LEVELS} words of at most 64 characters`
    );
  }
  return unique.length ? (unique as string[]) : undefined;
}

function coerceReasoningParameters(
  value: unknown,
  levels: string[] | undefined
): Record<string, Record<string, unknown>> | undefined {
  if (value === undefined || value === null) return undefined;
  const refuse = (reason: string): never => {
    throw new ProviderValidationError(`reasoningParameters ${reason}`);
  };
  if (!isPlainObject(value) || !isJson(value)) {
    return refuse("must be a plain JSON object");
  }
  if (JSON.stringify(value).length > MAX_REASONING_PARAMETERS_LENGTH) {
    return refuse(`must have at most ${MAX_REASONING_PARAMETERS_LENGTH} characters`);
  }
  for (const [level, parameters] of Object.entries(value)) {
    if (!levels?.includes(level)) {
      refuse(`names "${level.slice(0, 64)}", which is not in reasoningEfforts`);
    }
    if (!isPlainObject(parameters)) refuse("of a level must be a JSON object");
    const built = BUILT_BODY_KEYS.find((key) =>
      Object.prototype.hasOwnProperty.call(parameters, key)
    );
    if (built) refuse(`cannot set "${built}", which the server builds`);
  }
  return Object.keys(value).length
    ? (value as Record<string, Record<string, unknown>>)
    : undefined;
}

function coerceModel(entry: unknown): CustomProviderModel | undefined {
  const source =
    typeof entry === "string" ? { id: entry } : (entry as Record<string, unknown>);
  if (!source || typeof source !== "object" || typeof source.id !== "string") {
    throw new ProviderValidationError("A provider model requires an id");
  }
  const id = source.id.trim();
  if (!id) return undefined;
  if (!isModelId(id)) {
    throw new ProviderValidationError(
      `Provider model "${id.slice(0, 200)}" is not a valid model id`
    );
  }
  const name = typeof source.name === "string" ? source.name.trim() : "";
  const contextWindow = coerceTokens(source.contextWindow, "contextWindow");
  const maxTokens = coerceTokens(source.maxTokens, "maxTokens");
  const optionalBoolean = (field: "enabled" | "vision"): boolean | undefined =>
    source[field] === undefined || source[field] === null || source[field] === ""
      ? undefined
      : coerceBoolean(source[field], field);
  const enabled = optionalBoolean("enabled");
  const vision = optionalBoolean("vision");
  const reasoningEfforts = coerceReasoningEfforts(source.reasoningEfforts);
  const reasoningParameters = coerceReasoningParameters(
    source.reasoningParameters,
    reasoningEfforts
  );
  return new CustomProviderModel({
    id,
    ...(name ? { name: name.slice(0, 200) } : {}),
    ...(contextWindow ? { contextWindow } : {}),
    ...(maxTokens ? { maxTokens } : {}),
    ...coercePrice(source),
    ...(enabled !== undefined ? { enabled } : {}),
    ...(vision !== undefined ? { vision } : {}),
    ...(reasoningEfforts ? { reasoningEfforts } : {}),
    ...(reasoningParameters ? { reasoningParameters } : {}),
  });
}

/** The records of a submitted list; an empty one is a provider that offers nothing yet. */
function coerceModels(value: unknown): CustomProviderModel[] {
  if (value !== undefined && !Array.isArray(value) && typeof value !== "string") {
    throw new ProviderValidationError("The provider models must be a list");
  }
  const entries = typeof value === "string" ? value.split(/[\n,]/) : (value ?? []);
  const models = new Map<string, CustomProviderModel>();
  for (const entry of entries) {
    const model = coerceModel(entry);
    if (model && !models.has(model.id)) models.set(model.id, model);
  }
  return [...models.values()];
}

/** Refuses a typed key that would go to another host than the one the request says it is for. */
function requireKeyHost(apiKey: unknown, origin: unknown, baseUrl: string): void {
  if (!apiKey || origin === undefined) return;
  if (typeof origin !== "string" || providerHostChanged(origin, baseUrl)) {
    throw new ProviderValidationError(
      "The API key was typed for another host: enter it again"
    );
  }
}

function coerceProtocol(value: unknown): ProviderProtocol {
  if (value === undefined) return DEFAULT_PROVIDER_PROTOCOL;
  const known = PROVIDER_PROTOCOLS.find((option) => option.value === value);
  if (!known || known.disabled) {
    throw new ProviderValidationError(
      known
        ? `The protocol "${known.text}" is not available yet`
        : "The provider protocol is unknown"
    );
  }
  return known.value;
}

/** The address without the differences that do not change where a request goes. */
function plainAddress(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function modelIds(provider: CustomProvider): string[] {
  return provider.models.map((model) => model.id);
}

/** The models a provider offers, in the order of preference. */
function enabledModels(models: CustomProviderModel[]): CustomProviderModel[] {
  return models.filter((model) => model.enabled !== false);
}

/** The first enabled model; with all off, the first one; none for a provider without models. */
function preferredModel(models: CustomProviderModel[]): string | undefined {
  return (enabledModels(models)[0] ?? models[0])?.id;
}

function coerceBoolean(value: unknown, field: string): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1" || value === 1) return true;
  if (value === "false" || value === "0" || value === 0) return false;
  throw new ProviderValidationError(`${field} must be a boolean`);
}

function coerceOrder(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const order = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(order) || order < 0) {
    throw new ProviderValidationError("order must be a non-negative number");
  }
  return order;
}

/**
 * @description Persisted user-managed provider configuration and defaults
 * @summary Decaf service `harness-providers`. Owns the custom-provider rows,
 * registers enabled rows with `LlmSelector` (and the contribution catalog),
 * persists the default provider/model selection, and runs the SSRF-guarded
 * connection test. A raw `apiKey` accepted on write is delegated to the
 * encrypted secret store; only the resulting reference is persisted, and
 * resolved key material stays confined to the outbound LLM or connection-test
 * call and is never returned in a view, event, or log. A request-supplied
 * `credentialRef` must resolve to a scoped credential binding owned by this
 * provider or to an operator-allowlisted environment name; an unbound
 * reference fails closed. Provider-owned secrets use the reserved
 * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name derived
 * losslessly from the provider id's UTF-8 bytes as uppercase hex, so
 * punctuation is encoded rather than collapsed.
 * @class ProvidersService
 * @extends Service
 * @category Providers
 */
@service("harness-providers")
export class ProvidersService extends Service {
  private persistence?: ModelService<CustomProvider>;
  private defaultsPersistence?: ModelService<ProviderDefault>;
  private deps: ProvidersAttachOptions = {};
  private readonly disposers = new Map<string, () => void>();
  /** The adapter of each provider whose protocol has one of its own. */
  private readonly adapters = new Map<string, { protocol: string; dispose: () => void }>();
  /** Providers the selector was told the address of. */
  private readonly stored = new Set<string>();
  /** The write in progress of each provider: the next one of the same provider waits for it. */
  private readonly writes = new Map<string, Promise<unknown>>();
  /** What the providers answered about their accounts. */
  private readonly accountAnswers = new AccountAnswers();
  /** The registered rows, by provider id, whose prices the cost service holds. */
  private readonly priced = new Map<string, CustomProvider>();
  /** Whether the plugin is on: between `attach` and `dispose`. */
  private attached = false;

  constructor() {
    super();
  }

  private repo(): ModelService<CustomProvider> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        CustomProvider,
        ModelService<CustomProvider>
      >(CustomProvider);
    }
    return this.persistence;
  }

  private defaultsRepo(): ModelService<ProviderDefault> {
    if (!this.defaultsPersistence) {
      this.defaultsPersistence = ModelService.forModel<
        ProviderDefault,
        ModelService<ProviderDefault>
      >(ProviderDefault);
    }
    return this.defaultsPersistence;
  }

  /**
   * @description Bind runtime dependencies and replay persisted providers
   * @summary Installs the default-selection persistence store, retains the
   * encrypted secret store dependency for credential provisioning, registers
   * every enabled custom provider with the selector/catalog, then loads and,
   * when possible, activates the persisted default. Called once by the plugin
   * bundle; `dispose()` unwinds it.
   * @param {ProvidersAttachOptions} deps - the runtime dependencies.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   * @method
   */
  async attach(
    deps: ProvidersAttachOptions,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "attach", true)).for(this.attach);
    this.deps = deps;
    this.attached = true;
    deps.priceCatalog?.onChange(() => {
      for (const row of this.priced.values()) this.applyPrices(row);
    });
    this.deps.llm?.setDefaultSelectionStore?.({
      load: () => this.readDefaultSelection(),
      save: (selection) => this.writeDefaultSelection(selection),
    });
    const rows = await this.listRows(...args);
    // Before the saved default is read: an address may replace the environment provider.
    for (const row of rows) this.noteAddress(row.id, row.baseUrl);
    for (const row of rows) {
      if (!row.enabled) continue;
      try {
        this.register(row);
      } catch (error: unknown) {
        log.warn(
          `Skipping persisted LLM provider "${row.id}": ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    const selection = await this.deps.llm?.loadDefaultSelection?.();
    if (selection) {
      try {
        await this.deps.llm?.selectProvider?.(selection.provider, {
          model: selection.model,
        });
      } catch (error: unknown) {
        log.warn(
          `Persisted default provider "${selection.provider}" could not be activated: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    log.info("Attached providers plugin", {
      customProviders: rows.length,
      enabled: rows.filter((row) => row.enabled).length,
    });
    await this.emit(PROVIDER_CATALOG_CHANGED_EVENT, {
      customProviders: rows.length,
    });
  }

  /**
   * @description Unwind runtime registrations
   * @summary Removes every custom provider from the selector/catalog, restores
   * the default selection when it named a removed provider, and detaches the
   * persistence store. Persisted rows are retained. The answers about accounts are dropped.
   * @return {void}
   * @method
   */
  dispose(): void {
    this.attached = false;
    this.accountAnswers.clear();
    for (const id of this.stored) this.deps.llm?.setStoredAddress?.(id);
    this.stored.clear();
    const defaultProvider = this.deps.llm?.defaultSelectionSnapshot?.provider;
    for (const [id, dispose] of this.disposers) {
      try {
        dispose();
      } catch {
        // a provider already unwound by the loader is not an error
      }
      this.deps.llm?.clearProviderOverride?.(id);
    }
    this.disposers.clear();
    for (const id of [...this.priced.keys()]) this.dropPrices(id);
    this.deps.priceCatalog?.stop();
    for (const id of [...this.adapters.keys()]) this.dropAdapter(id);
    if (defaultProvider && RESERVED_PROVIDER_IDS.has(defaultProvider) === false) {
      const stillRegistered = this.deps.llm?.providers?.().some(
        (entry) => entry.id === defaultProvider
      );
      if (!stillRegistered) {
        this.deps.llm?.setDefaultSelection?.(undefined);
      }
    }
    this.deps.llm?.setDefaultSelectionStore?.(undefined);
    this.deps = {};
  }

  /**
   * @description List persisted custom providers
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView[]>} redacted provider views.
   * @method
   */
  async list(...args: MaybeContextualArg<any>): Promise<ProviderSettingsView[]> {
    const rows = await this.listRows(...args);
    return rows
      .sort((left, right) => {
        const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
        const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        return left.id.localeCompare(right.id);
      })
      .map((row) => this.view(row));
  }

  /**
   * @description Read one custom provider
   * @param {string} providerId - the provider id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView>} the redacted provider view.
   * @throws {ProviderNotFoundError} when the provider is not user-managed.
   * @method
   */
  async get(
    providerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderSettingsView> {
    return this.view(await this.requireRow(providerId, ...args));
  }

  /**
   * @description The registered providers whose account another plugin can ask about
   * @summary Only the ones that are on, in the order of {@link ProvidersService.list}. No key and
   * no reference to one is in it, and no request is made.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderAccount[]>} the providers; none while the plugin is off.
   * @method
   */
  async accounts(...args: MaybeContextualArg<any>): Promise<ProviderAccount[]> {
    if (!this.attached) return [];
    return (await this.list(...args))
      .filter((provider) => provider.enabled)
      .map(({ id, label, baseUrl }) => ({
        id,
        label,
        host: URL.canParse(baseUrl) ? new URL(baseUrl).host : "",
      }));
  }

  /**
   * @description Ask a provider about its account, without handing the key
   * @summary A `GET` to the origin of the stored address, with the stored key. Two callers share
   * one request, an answer is reused for five minutes, and after a failure the last good body comes
   * back with `stale: true`. A wait asked by a `429` holds for the whole provider, `refresh`
   * included. A failure is a status, never an exception: `blocked` for a path that leaves the origin
   * (the key is not read), `unauthorized` when there is no usable key (nothing is sent), and
   * `unavailable` when a save changed the address or the key meanwhile.
   * @param {string} id - the provider.
   * @param {AccountQuery} query - the path, the form of the key and whether to skip a recent answer.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<AccountAnswer>} the answer; it never carries the key, a header or a message of the provider.
   * @throws {ProviderNotFoundError} when the provider is unknown or off, or the plugin is off.
   * @throws {ProviderValidationError} when the id is empty.
   * @method
   */
  async queryAccount(
    id: string,
    query: AccountQuery,
    ...args: MaybeContextualArg<any>
  ): Promise<AccountAnswer> {
    const { log } = (await this.logCtx(args, "queryAccount", true)).for(this.queryAccount);
    const providerId = typeof id === "string" ? id.trim() : "";
    // A save in progress may have written only half of the change.
    while (this.writes.has(providerId)) await this.writes.get(providerId);
    // Taken before the row is read: a change of the address or key from here on replaces it.
    const answers = this.accountAnswers.of(providerId);
    const row = await this.requireRow(providerId, ...args).catch((error: unknown) => {
      if (isNotFound(error)) this.accountAnswers.forget(providerId);
      throw error;
    });
    if (!this.attached || !row.enabled) {
      throw new ProviderNotFoundError(`LLM provider "${providerId}" is off`);
    }
    const { path, auth = "bearer", refresh = false } = query;
    const changed = (): boolean => !this.accountAnswers.isCurrent(providerId, answers);
    const answer = await this.accountAnswers.get(answers, `${auth} ${path}`, refresh, async () => {
      const result = await requestAccount({
        ...this.deps.egress,
        providerId,
        baseUrl: row.baseUrl,
        credentialRef: row.credentialRef,
        path,
        auth,
        resolveCredential: async (reference) => {
          const key = await this.keyOfRow(row, reference, row.credentialBindingId, ...args);
          // A rotated key keeps its reference, so the row alone does not show it.
          if (changed()) throw new ProviderEgressError("The provider changed while the request was starting");
          return key;
        },
      });
      log.info(`Asked LLM provider "${providerId}" about its account`, { status: result.status });
      return result;
    });
    return changed() ? { status: "unavailable", stale: false } : answer;
  }

  /**
   * @description Add a custom provider
   * @summary An omitted id is made from the label. `defaultModel` is the first enabled model.
   * Validates the descriptor fields (id, label, base URL, models,
   * default model, enabled, order) before any credential is provisioned, so an
   * invalid request never creates or rotates a secret, rejects
   * built-in/duplicate ids, and persists the row. A raw `apiKey` is provisioned into the encrypted secret
   * store, a scoped organization binding is created or refreshed, and only its
   * credential reference is stored. An `apiKey` carrying a `${credential:NAME}`
   * or `secretRef:NAME` token is treated as that credential reference and bound
   * without storing key material; supplying both `apiKey` and `credentialRef`
   * is rejected. A request-supplied `credentialRef` must resolve to a scoped
   * credential binding for this provider (or an allowlisted environment name),
   * otherwise it is rejected as unbound. Provider-owned secrets use the
   * reserved `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY`
   * name derived losslessly from the provider id's UTF-8 bytes as uppercase
   * hex, and a `credentialName` cannot rename or claim another provider's
   * secret. A provider id may contain dots in addition to lowercase letters,
   * digits, hyphens, and underscores.
   * @param {ProviderWriteRequest} request - the provider descriptor.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView>} the created provider.
   * @throws {ProviderValidationError} when the descriptor or credential is invalid.
   * @throws {ProviderConflictError} when the id is reserved or already used, or
   * a provider secret name is already bound to another provider.
   * @method
   */
  async create(
    request: ProviderWriteRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderSettingsView> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    if (!request || typeof request !== "object") {
      throw new ProviderValidationError("A provider create request is required");
    }
    const id = request.id
      ? this.normalizeId(request.id)
      : await this.idFromLabel(request.label, ...args);
    if (RESERVED_PROVIDER_IDS.has(id)) {
      throw new ProviderConflictError(
        `"${id}" is a built-in provider and cannot be user-managed`
      );
    }
    if (this.deps.llm?.providers?.().some((entry) => entry.id === id)) {
      throw new ProviderConflictError(`LLM provider "${id}" already exists`);
    }
    // The selector does not hold disabled rows, and the key is stored before the row.
    if ((await this.listRows(...args)).some((row) => row.id === id)) {
      throw new ProviderConflictError(`LLM provider "${id}" already exists`);
    }
    const now = Date.now();
    const models = coerceModels(request.models);
    const defaultModel = this.normalizeDefaultModel(
      request.defaultModel,
      models
    );
    if (request.apiKey && request.credentialRef) {
      throw new ProviderValidationError(
        "Supply either credentialRef or apiKey, not both"
      );
    }
    const label =
      typeof request.label === "string" && request.label.trim()
        ? request.label.trim()
        : id;
    const baseUrl = requireProviderAddress(request.baseUrl);
    requireKeyHost(request.apiKey, request.apiKeyOrigin, baseUrl);
    const protocol = coerceProtocol(request.protocol);
    const enabled =
      request.enabled === undefined
        ? DEFAULT_CUSTOM_PROVIDER.enabled
        : coerceBoolean(request.enabled, "enabled");
    const order = coerceOrder(request.order);
    const provisioned = await this.provisionCredential(
      id,
      request.apiKey,
      request.credentialName
    );
    const credentialRef =
      provisioned?.credentialRef ??
      normalizeCredentialReference(request.credentialRef);
    const credentialBindingId =
      provisioned?.credentialBindingId ??
      (await this.bindProviderCredential(credentialRef, id));
    const fastModels = await this.detectFastModels(
      id,
      baseUrl,
      protocol,
      credentialRef,
      credentialBindingId
    );
    const row = new CustomProvider({
      id,
      label,
      baseUrl,
      protocol,
      models,
      fastModels: fastModels ?? [],
      defaultModel,
      enabled,
      order,
      credentialRef,
      credentialBindingId,
      createdAt: now,
      updatedAt: now,
    });
    const created = this.current(await this.repo().create(this.toStore(row), ...args));
    this.noteAddress(created.id, created.baseUrl);
    if (created.enabled) this.register(created);
    log.info(`Added custom LLM provider "${created.id}"`, {
      models: created.models.length,
      hasCredential: !!created.credentialRef,
    });
    await this.emit(PROVIDER_ADDED_EVENT, {
      providerId: created.id,
      models: created.models.length,
    });
    await this.emit(PROVIDER_CATALOG_CHANGED_EVENT, { providerId: created.id });
    return this.view(created);
  }

  /**
   * @description Update a custom provider
   * @summary `defaultModel` is always the first enabled model, and the host's model listing is
   * requested only when the address, protocol or key changes. A saved global default whose model
   * is no longer offered is cleared, and a selector bound to it moves to the first enabled model.
   * Merges only the supplied fields, validates the resulting
   * descriptor fields (label, base URL, models, default model, enabled, order)
   * before provisioning any credential, and resolves credential changes before
   * the row is persisted, so a rejected patch leaves the stored row, secret,
   * and binding unchanged. When the row has a credential and `baseUrl` moves to
   * another origin (scheme, host or port), the patch must carry `apiKey` or
   * `credentialRef`; a changed path keeps the key. Supplying both
   * `apiKey` and `credentialRef` is rejected. An `apiKey` carrying a
   * `${credential:NAME}` or `secretRef:NAME` token is treated as that credential
   * reference and bound like `credentialRef`; any other non-empty `apiKey` is
   * provisioned (or rotated) in the encrypted secret store under the provider's
   * derived reserved secret name and bound. A request-supplied `credentialRef`
   * must resolve to a scoped credential binding owned by this provider (or an
   * allowlisted environment name), otherwise it is rejected as unbound; token
   * references in `apiKey` and `credentialRef` are checked and bound before the
   * existing credential is replaced. When the provider previously had a
   * credential reference and that reference changes or is cleared, cleanup runs
   * after the update succeeds and passes the updated row as the kept
   * credential: only the provider's exact derived reserved secret name
   * (`providerSecretName(row.id)`) is deleted, and it is retained when still
   * referenced by the kept replacement credential or its binding. The old
   * binding is deleted before the secret when its id differs from the kept
   * binding id; a binding reused by the replacement is kept. The provider is
   * re-registered when enabled, and a now-invalid persisted default is cleared.
   * Provider-owned secrets use the
   * reserved `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY`
   * name derived losslessly from the provider id's UTF-8 bytes as uppercase
   * hex, and a `credentialName` cannot rename or claim another provider's
   * secret.
   * @param {string} providerId - the provider to update.
   * @param {ProviderUpdateRequest} patch - the fields to replace.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView>} the updated provider.
   * @throws {ProviderValidationError} when the patch or credential is invalid,
   * including an unbound, foreign-owned, or foreign-provider token reference,
   * or a new origin without the key.
   * @throws {ProviderConflictError} when a provider secret name is already
   * bound to another provider.
   * @method
   */
  async update(
    providerId: string,
    patch: ProviderUpdateRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderSettingsView> {
    return this.serial(providerId, () => this.updateNow(providerId, patch, ...args));
  }

  /** {@link ProvidersService.update}, alone on its provider. */
  private async updateNow(
    providerId: string,
    patch: ProviderUpdateRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderSettingsView> {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    if (!patch || typeof patch !== "object") {
      throw new ProviderValidationError("A provider update request is required");
    }
    const current = await this.requireRow(providerId, ...args);
    const models =
      "models" in patch && patch.models !== undefined
        ? coerceModels(patch.models)
        : [...current.models];
    const defaultModel = this.normalizeDefaultModel(patch.defaultModel, models);
    if (patch.apiKey && patch.credentialRef) {
      throw new ProviderValidationError(
        "Supply either credentialRef or apiKey, not both"
      );
    }
    const label =
      "label" in patch && patch.label !== undefined
        ? this.normalizeLabel(patch.label)
        : current.label;
    const baseUrl =
      "baseUrl" in patch && patch.baseUrl !== undefined
        ? requireProviderAddress(patch.baseUrl)
        : current.baseUrl;
    const protocol =
      "protocol" in patch && patch.protocol !== undefined
        ? coerceProtocol(patch.protocol)
        : current.protocol;
    const enabled =
      "enabled" in patch && patch.enabled !== undefined
        ? coerceBoolean(patch.enabled, "enabled")
        : current.enabled;
    const order =
      "order" in patch ? coerceOrder(patch.order) : current.order;
    // The stored key goes only to the origin it was saved with; a patch that
    // replaces or clears it is free to move.
    if (
      current.credentialRef &&
      !String(patch.apiKey ?? "").trim() &&
      !("credentialRef" in patch) &&
      providerHostChanged(current.baseUrl, baseUrl)
    ) {
      throw new ProviderValidationError(
        "The host of the provider changed: enter its API key again"
      );
    }
    requireKeyHost(patch.apiKey, patch.apiKeyOrigin, baseUrl);
    // Before the first write: a request about the account that is starting must see the change.
    if (
      baseUrl !== current.baseUrl ||
      String(patch.apiKey ?? "").trim() ||
      ("credentialRef" in patch &&
        normalizeCredentialReference(patch.credentialRef) !== (current.credentialRef || undefined))
    ) {
      this.accountAnswers.forget(current.id);
    }
    const provisioned = await this.provisionCredential(
      current.id,
      patch.apiKey,
      patch.credentialName,
      // The key keeps its secret name, so the old address is left without it before it is
      // written: a failure from there on leaves no key, never the new key on the old host.
      current.credentialRef && providerHostChanged(current.baseUrl, baseUrl)
        ? () => this.dropReference(current, ...args)
        : undefined
    );
    const credentialRef =
      provisioned?.credentialRef ??
      ("credentialRef" in patch
        ? normalizeCredentialReference(patch.credentialRef)
        : current.credentialRef);
    const credentialBindingId =
      provisioned?.credentialBindingId ??
      (provisioned || "credentialRef" in patch
        ? await this.bindProviderCredential(credentialRef, current.id)
        : current.credentialBindingId);
    const refChanged = credentialRef !== current.credentialRef;
    const persistedRef =
      credentialRef === undefined
        ? current.credentialRef
          ? ""
          : undefined
        : credentialRef;
    const persistedBindingId = refChanged
      ? credentialBindingId ?? ""
      : credentialBindingId;
    // The listing calls the provider with its key: only a new address, protocol or key does it.
    const relist =
      baseUrl !== current.baseUrl ||
      protocol !== current.protocol ||
      refChanged ||
      !!provisioned;
    const fastModels = relist
      ? await this.detectFastModels(
          current.id,
          baseUrl,
          protocol,
          persistedRef,
          persistedBindingId
        )
      : undefined;
    const next = new CustomProvider({
      id: current.id,
      label,
      baseUrl,
      protocol,
      models,
      fastModels:
        fastModels ??
        (baseUrl === current.baseUrl ? current.fastModels ?? [] : []),
      defaultModel,
      enabled,
      order,
      credentialRef: persistedRef,
      credentialBindingId: persistedBindingId,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
    });
    const updated = this.current(await this.repo().update(this.toStore(next), ...args));
    if (current.credentialRef && credentialRef !== current.credentialRef) {
      await this.deleteProviderCredential(current, updated);
    }
    this.noteAddress(updated.id, updated.baseUrl);
    // The service the selector holds keeps the old address, protocol and key reference.
    const held =
      !!this.deps.llm?.ready &&
      this.deps.llm.provider === updated.id &&
      (current.baseUrl !== updated.baseUrl ||
        current.credentialRef !== updated.credentialRef ||
        (current.protocol ?? DEFAULT_PROVIDER_PROTOCOL) !==
          (updated.protocol ?? DEFAULT_PROVIDER_PROTOCOL))
        ? { model: this.deps.llm.modelName }
        : undefined;
    this.unregister(updated.id);
    if (updated.enabled) this.register(updated);
    else this.dropAdapter(updated.id);
    if (held && updated.enabled) await this.rebind(updated, held.model, ...args);
    await this.alignDefaultSelection(updated);
    log.info(`Updated custom LLM provider "${updated.id}"`, {
      enabled: updated.enabled,
      models: updated.models.length,
      hasCredential: !!updated.credentialRef,
    });
    await this.emit(PROVIDER_UPDATED_EVENT, {
      providerId: updated.id,
      enabled: updated.enabled,
    });
    await this.emit(PROVIDER_CATALOG_CHANGED_EVENT, { providerId: updated.id });
    return this.view(updated);
  }

  /**
   * @description Remove a custom provider
   * @summary Deletes any provider-owned secret and credential binding, deletes
   * the row, unregisters the provider, clears a default that pointed at it, and
   * returns the sessions whose model was pinned to it.
   * @param {string} providerId - the provider to remove.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderRemovalResult>} deletion result plus pinned sessions.
   * @method
   */
  async remove(
    providerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderRemovalResult> {
    return this.serial(providerId, () => this.removeNow(providerId, ...args));
  }

  /** {@link ProvidersService.remove}, alone on its provider. */
  private async removeNow(
    providerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderRemovalResult> {
    const { log } = (await this.logCtx(args, "remove", true)).for(this.remove);
    const current = await this.requireRow(providerId, ...args);
    const sessionsPinned = await this.pinnedSessions(current, ...args);
    this.accountAnswers.forget(current.id);
    await this.deleteProviderCredential(current);
    await this.repo().delete(current.id, ...args);
    // Read before the address goes: the snapshot may read another stored default as this one.
    const saved = (await this.readDefaultRow(...args))?.provider;
    const snapshot = this.deps.llm?.defaultSelectionSnapshot;
    this.noteAddress(current.id);
    this.unregister(current.id);
    this.dropAdapter(current.id);
    if ((saved ?? snapshot?.provider) === current.id) {
      await this.deps.llm?.applyDefaultSelection?.(undefined);
    }
    log.info(`Removed custom LLM provider "${current.id}"`, {
      sessionsPinned: sessionsPinned.length,
    });
    await this.emit(PROVIDER_REMOVED_EVENT, {
      providerId: current.id,
      sessionsPinned: sessionsPinned.map((session) => session.sessionId),
    });
    await this.emit(PROVIDER_CATALOG_CHANGED_EVENT, {
      providerId: current.id,
      removed: true,
    });
    return {
      deleted: true,
      providerId: current.id,
      sessionsPinned,
    };
  }

  /**
   * @description Persist a settings-form save for a user-managed provider
   * @summary Maps `model`/`apiKey` UI fields to `defaultModel`/`credentialRef`.
   * A `credential:NAME` token is stored as the reference; a raw key (or a
   * `secretRef:NAME` token) is routed through `update`, which provisions raw
   * keys into the encrypted secret store and binds token references, while an
   * empty or omitted key clears the credential. A stored `credentialRef` must
   * resolve to a scoped binding for this provider or an allowlisted environment
   * name, or it is rejected as unbound; a `credentialName` applies only to raw
   * key material and is reserved to the provider's
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` secret name
   * (lossless uppercase hex of the provider id's UTF-8 bytes) and cannot
   * rename or claim another provider's secret.
   * @param {ProviderSettingsSave} save - the provider id and form values.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView>} the updated provider.
   * @throws {ProviderValidationError} when the save or a field is invalid.
   * @throws {ProviderConflictError} when a provider secret name is already
   * bound to another provider.
   * @method
   */
  async saveSettings(
    save: ProviderSettingsSave,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderSettingsView> {
    if (!save || typeof save !== "object" || !save.providerId) {
      throw new ProviderValidationError("A provider settings save requires a providerId");
    }
    const values = asRecord(save.values);
    const patch: ProviderUpdateRequest = {};
    if ("label" in values) patch.label = String(values.label ?? "");
    if ("baseUrl" in values) patch.baseUrl = String(values.baseUrl ?? "");
    if ("protocol" in values) patch.protocol = values.protocol as string;
    if ("models" in values) patch.models = coerceModels(values.models);
    if ("model" in values) patch.defaultModel = String(values.model ?? "");
    if ("defaultModel" in values) {
      patch.defaultModel = String(values.defaultModel ?? "");
    }
    if ("enabled" in values) {
      patch.enabled = coerceBoolean(values.enabled, "enabled");
    }
    if ("order" in values) patch.order = coerceOrder(values.order);
    if ("credentialRef" in values) {
      patch.credentialRef = values.credentialRef as string;
    }
    if ("credentialName" in values && typeof values.credentialName === "string") {
      patch.credentialName = values.credentialName;
    }
    if ("apiKey" in values) {
      const apiKey = values.apiKey;
      if (apiKey === undefined || apiKey === null || apiKey === "") {
        patch.credentialRef = undefined;
      } else if (typeof apiKey === "string" && isCredentialToken(apiKey)) {
        patch.credentialRef = apiKey;
      } else if (typeof apiKey === "string" && apiKey.trim().length > 0) {
        patch.apiKey = apiKey;
      } else {
        throw new ProviderValidationError(
          "A provider API key must be a non-empty string or a ${credential:NAME} reference"
        );
      }
    }
    return this.update(save.providerId, patch, ...args);
  }

  /**
   * @description Persist and apply a validated default provider/model
   * @summary The selection is validated against the registered catalog, then
   * saved through the selector's persistence store so it survives restart, and
   * the selector is asked to activate it. A failed activation is logged but
   * does not discard the saved default.
   * @param {string} provider - the provider id.
   * @param {string} [model] - the model id; defaults to the provider default.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderDefaultView>} the persisted default.
   * @method
   */
  async setDefault(
    provider: string,
    model?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderDefaultView> {
    const { log } = (await this.logCtx(args, "setDefault", true)).for(
      this.setDefault
    );
    const providerId = typeof provider === "string" ? provider.trim() : "";
    if (!providerId) {
      throw new ProviderValidationError("A provider id is required");
    }
    const modelId = typeof model === "string" ? model.trim() : "";
    const problem = this.deps.llm?.defaultSelectionProblem?.(
      providerId,
      modelId
    );
    if (problem && !modelId) {
      // A model-less request resolves the provider default.
    } else if (problem) {
      throw new ProviderValidationError(`Invalid default selection: ${problem}`);
    }
    if (this.deps.llm?.applyDefaultSelection) {
      const applied = await this.deps.llm.applyDefaultSelection({
        provider: providerId,
        ...(modelId ? { model: modelId } : {}),
      });
      if (!applied) {
        throw new ProviderValidationError(
          "The default selection could not be resolved"
        );
      }
      await this.activateDefault(applied.provider, applied.model, log);
      return this.defaultView(applied.provider, applied.model, Date.now());
    }
    this.deps.llm?.setDefaultSelection({
      provider: providerId,
      ...(modelId ? { model: modelId } : {}),
    });
    const snapshot = this.deps.llm?.defaultSelectionSnapshot;
    if (!snapshot) {
      throw new ProviderValidationError(
        "The default selection could not be resolved"
      );
    }
    await this.writeDefaultSelection(snapshot);
    await this.activateDefault(snapshot.provider, snapshot.model, log);
    log.info("Set default LLM provider", { provider: providerId });
    await this.emit(PROVIDER_DEFAULT_CHANGED_EVENT, {
      provider: snapshot.provider,
      model: snapshot.model,
    });
    return this.defaultView(snapshot.provider, snapshot.model, Date.now());
  }

  /**
   * @description Read the persisted default selection
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderDefaultView | undefined>} the default, if set.
   * @method
   */
  async getDefault(
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderDefaultView | undefined> {
    const row = await this.readDefaultRow(...args);
    if (!row) return undefined;
    // The environment provider a stored one replaced reads as that one; the row stays.
    const { provider, model } = this.deps.llm?.replacedSelection?.({
      provider: row.provider,
      model: row.model,
    }) ?? row;
    return this.defaultView(provider!, model ?? row.model, row.updatedAt);
  }

  /**
   * @description Run the SSRF-guarded connection test for a custom provider
   * @summary Uses only the stored base URL and credential reference; the
   * resolved key is confined to the outbound request and never returned.
   * @param {string} providerId - the provider to test.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderConnectionTestResult>} the secret-safe result.
   * @method
   */
  async test(
    providerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderConnectionTestResult> {
    const { log } = (await this.logCtx(args, "test", true)).for(this.test);
    const row = await this.requireRow(providerId, ...args);
    let used: string | undefined;
    const result = await testProviderConnection({
      ...this.deps.egress,
      providerId: row.id,
      baseUrl: row.baseUrl,
      protocol: row.protocol,
      credentialRef: row.credentialRef,
      resolveCredential: async (reference) =>
        (used = await this.keyOfRow(row, reference, row.credentialBindingId, ...args)),
    });
    if (result.ok && Array.isArray(result.fastModels)) {
      const found = result.fastModels;
      await this.serial(row.id, () => this.keepFastModels(row, used, found, ...args));
    }
    log.info(`Tested custom LLM provider "${row.id}"`, {
      ok: result.ok,
      status: result.status,
      latencyMs: result.latencyMs,
    });
    await this.emit(PROVIDER_TESTED_EVENT, {
      providerId: row.id,
      ok: result.ok,
      status: result.status,
      latencyMs: result.latencyMs,
      ...(result.models !== undefined ? { models: result.models } : {}),
    });
    return result;
  }

  /**
   * Writes the fast models a test found on the row as it is now: a save made while the test ran
   * stays. Nothing is written when the address or the key is no longer the tested one.
   */
  private async keepFastModels(
    tested: CustomProvider,
    usedKey: string | undefined,
    found: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const row = (await this.listRows(...args)).find((entry) => entry.id === tested.id);
    if (!row || row.baseUrl !== tested.baseUrl || row.credentialRef !== tested.credentialRef) return;
    if (
      usedKey !== undefined &&
      usedKey !==
        (await this.resolveCredential(row.credentialRef!, row.id, row.credentialBindingId))
    )
      return;
    const known = Array.isArray(row.fastModels) ? row.fastModels : [];
    if (found.length === known.length && found.every((model, index) => model === known[index])) return;
    const next = new CustomProvider({ ...row, fastModels: [...found], updatedAt: Date.now() });
    const updated = this.current(await this.repo().update(this.toStore(next), ...args));
    this.unregister(updated.id);
    if (updated.enabled) this.register(updated);
    await this.emit(PROVIDER_UPDATED_EVENT, { providerId: updated.id, enabled: updated.enabled });
    await this.emit(PROVIDER_CATALOG_CHANGED_EVENT, { providerId: updated.id });
  }

  /**
   * @description Send one minimal message to a model of a saved provider
   * @summary Works on a model or provider that is off. Uses the stored address and credential
   * reference, under the same egress and credential rules as {@link ProvidersService.test};
   * nothing is stored.
   * @param {string} providerId - the provider.
   * @param {string} model - one of its models.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderModelTestResult>} the secret-safe result.
   * @throws {ProviderValidationError} when the model is not one of the provider.
   * @throws {ProviderNotFoundError} when the provider is not user-managed.
   * @method
   */
  async testModel(
    providerId: string,
    model: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderModelTestResult> {
    const { log } = (await this.logCtx(args, "testModel", true)).for(
      this.testModel
    );
    const row = await this.requireRow(providerId, ...args);
    if (!modelIds(row).includes(model)) {
      throw new ProviderValidationError("The model is not one of the provider");
    }
    const { llmCore } = this.deps;
    if (!llmCore) {
      throw new ProvidersError(
        "No LLM client is available to test a model",
        "ProviderTestError",
        503
      );
    }
    const result = await testProviderModel({
      ...this.deps.egress,
      llmCore,
      providerId: row.id,
      model,
      baseUrl: row.baseUrl,
      protocol: row.protocol,
      credentialRef: row.credentialRef,
      resolveCredential: (reference) =>
        this.keyOfRow(row, reference, row.credentialBindingId, ...args),
    });
    log.info(`Tested a model of LLM provider "${row.id}"`, {
      ok: result.ok,
      status: result.status,
      latencyMs: result.latencyMs,
    });
    return result;
  }

  /**
   * @description Send one minimal message to a model with the values of the form
   * @summary Works on a saved provider, a provider that is off, or one not saved yet. The key
   * typed in the form, or the credential of the saved `id`, goes only to the address it was
   * saved with; nothing is stored. Same egress and credential rules as {@link testModel}.
   * @param {ProviderModelTestRequest} request - the model and the connection of the form.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderModelTestResult>} the secret-safe result.
   * @throws {ProviderValidationError} when the request is invalid.
   * @method
   */
  async testModelInForm(
    request: ProviderModelTestRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderModelTestResult> {
    const { log } = (await this.logCtx(args, "testModelInForm", true)).for(
      this.testModelInForm
    );
    if (!request || typeof request !== "object") {
      throw new ProviderValidationError("A provider model test request is required");
    }
    const model = typeof request.model === "string" ? request.model.trim() : "";
    if (!model) throw new ProviderValidationError("A model is required");
    const baseUrl = requireProviderAddress(request.baseUrl);
    const asked = coerceProtocol(request.protocol);
    const typed = typeof request.apiKey === "string" ? request.apiKey.trim() : "";
    const token = /^(\$\{credential:|secretRef:)/i.test(typed);
    if (typed && request.credentialRef) {
      throw new ProviderValidationError(
        "Supply either credentialRef or apiKey, not both"
      );
    }
    if (!token && /[^\x21-\x7e]/.test(typed)) {
      throw new ProviderValidationError("The provider API key is not valid");
    }
    if (!token) requireKeyHost(request.apiKey, request.apiKeyOrigin, baseUrl);
    const reference = normalizeCredentialReference(
      token ? typed : request.credentialRef
    );
    const id = typeof request.id === "string" ? request.id.trim() : "";
    const rows = id ? await this.listRows(...args) : [];
    const saved = rows.find(
      (row) =>
        row.id === id && plainAddress(row.baseUrl) === plainAddress(baseUrl)
    );
    if (reference && !saved) {
      throw new ProviderValidationError(
        "A credential reference is sent only to the address its provider was saved with; save the provider first"
      );
    }
    const credentialRef = reference ?? (typed ? undefined : saved?.credentialRef);
    const { llmCore } = this.deps;
    if (!llmCore) {
      throw new ProvidersError(
        "No LLM client is available to test a model",
        "ProviderTestError",
        503
      );
    }
    const result = await testProviderModel({
      ...this.deps.egress,
      llmCore,
      providerId: saved?.id ?? (id || "provider"),
      model,
      baseUrl,
      protocol: request.protocol === undefined ? saved?.protocol : asked,
      ...(typed && !token ? { apiKey: typed } : {}),
      ...(credentialRef ? { credentialRef } : {}),
      // a reference is used only with the saved row it was checked against
      resolveCredential: (value) =>
        this.keyOfRow(
          saved as CustomProvider,
          value,
          reference ? undefined : saved?.credentialBindingId,
          ...args
        ),
    });
    log.info("Tested a model of an LLM provider from the form", {
      ok: result.ok,
      status: result.status,
      latencyMs: result.latencyMs,
    });
    return result;
  }

  /**
   * @description List the models of a provider, saved or still in the form
   * @summary Uses the key typed in the form, or the credential of the saved row
   * named by `id`. That credential, and any reference in the request, goes only to
   * the address the row was saved with: with another address the listing is
   * requested without a key. Nothing is stored.
   * @param {ProviderModelsRequest} request - the address, protocol and key to use.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderModelsResult>} the model records of the provider.
   * @throws {ProviderValidationError} when the request is invalid.
   * @throws {ProviderEgressError} when the egress policy refuses the address.
   * @method
   */
  async listModels(
    request: ProviderModelsRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderModelsResult> {
    const { log } = (await this.logCtx(args, "listModels", true)).for(
      this.listModels
    );
    if (!request || typeof request !== "object") {
      throw new ProviderValidationError("A provider models request is required");
    }
    const baseUrl = requireProviderAddress(request.baseUrl);
    const asked = coerceProtocol(request.protocol);
    const typed = typeof request.apiKey === "string" ? request.apiKey.trim() : "";
    const token = /^(\$\{credential:|secretRef:)/i.test(typed);
    if (typed && request.credentialRef) {
      throw new ProviderValidationError(
        "Supply either credentialRef or apiKey, not both"
      );
    }
    if (!token && /[^\x21-\x7e]/.test(typed)) {
      throw new ProviderValidationError("The provider API key is not valid");
    }
    const reference = normalizeCredentialReference(
      token ? typed : request.credentialRef
    );
    const id = typeof request.id === "string" ? request.id.trim() : "";
    const rows = id ? await this.listRows(...args) : [];
    const saved = rows.find(
      (row) =>
        row.id === id && plainAddress(row.baseUrl) === plainAddress(baseUrl)
    );
    if (reference && !saved) {
      throw new ProviderValidationError(
        "A credential reference is sent only to the address its provider was saved with; save the provider first"
      );
    }
    const credentialRef = reference ?? (typed ? undefined : saved?.credentialRef);
    const result = await listProviderModels({
      ...this.deps.egress,
      providerId: id,
      baseUrl,
      // a request that names none is about the provider as saved
      protocol: request.protocol === undefined ? saved?.protocol : asked,
      ...(typed && !token ? { apiKey: typed } : {}),
      ...(credentialRef ? { credentialRef } : {}),
      // a reference is used only with the saved row it was checked against
      resolveCredential: (value) =>
        this.keyOfRow(
          saved as CustomProvider,
          value,
          reference ? undefined : saved?.credentialBindingId,
          ...args
        ),
    });
    log.info("Listed the models of an LLM provider", {
      supported: result.supported,
      models: result.models.length,
    });
    return result;
  }

  /**
   * Gives the selector the adapter of the protocol of a row. `openai-completions` has the one
   * of every provider (`"*"`). The adapter stays while the protocol does: disposing it unbinds
   * a selector that is using it, which saving a row must not do.
   */
  private useAdapter(row: CustomProvider): void {
    const { llm, llmCore } = this.deps;
    const protocol = row.protocol ?? DEFAULT_PROVIDER_PROTOCOL;
    if (this.adapters.get(row.id)?.protocol === protocol) return;
    this.dropAdapter(row.id);
    if (protocol === "openai-completions" || !llmCore || !llm?.registerAdapter) return;
    const dispose = llm.registerAdapter(row.id, createSdkAdapter(llmCore, protocol));
    this.adapters.set(row.id, { protocol, dispose });
  }

  private dropAdapter(providerId: string): void {
    this.adapters.get(providerId)?.dispose();
    this.adapters.delete(providerId);
  }

  /** Binds the selector again to a provider it serves, on the model it had while still offered. */
  private async rebind(
    row: CustomProvider,
    held: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const offered = enabledModels(row.models);
    const model = offered.some((entry) => entry.id === held) ? held : preferredModel(offered);
    if (!model) return;
    await this.deps.llm?.selectProvider?.(row.id, { model }, ...(args as []));
  }

  /**
   * Lists the provider's `/models` catalogue through the egress-checked connection-test path
   * and returns the ids that advertise a fast tier; a tierless listing yields `[]` and any failure
   * yields `undefined`. A save waits for this, so the listing has a short limit;
   * {@link ProvidersService.test} lists again with the full one.
   */
  private async detectFastModels(
    providerId: string,
    baseUrl: string,
    protocol: string | undefined,
    credentialRef?: string,
    expectedBindingId?: string
  ): Promise<string[] | undefined> {
    try {
      const result = await testProviderConnection({
        ...this.deps.egress,
        providerId,
        baseUrl,
        protocol,
        credentialRef,
        timeoutMs: SAVE_LISTING_TIMEOUT_MS,
        resolveCredential: (reference) =>
          this.resolveCredential(reference, providerId, expectedBindingId),
      });
      if (!result.ok) return undefined;
      return Array.isArray(result.fastModels) ? [...result.fastModels] : [];
    } catch {
      return undefined;
    }
  }

  private register(row: CustomProvider): void {
    const llm = this.deps.llm;
    if (!llm) return;
    this.unregister(row.id);
    const offered = enabledModels(row.models);
    // Every model off: the provider is simply not offered.
    if (!offered.length) return;
    this.useAdapter(row);
    const modelSettings = Object.fromEntries(
      offered.flatMap(
        ({ id, maxTokens, contextWindow, vision, reasoningEfforts, reasoningParameters }) => {
          const settings = {
            ...(maxTokens ? { maxTokens } : {}),
            ...(contextWindow ? { contextWindow } : {}),
            ...(typeof vision === "boolean" ? { vision } : {}),
            ...(reasoningEfforts?.length ? { efforts: [...reasoningEfforts] } : {}),
            ...(reasoningParameters ? { reasoningParameters } : {}),
          };
          return Object.keys(settings).length ? [[id, settings]] : [];
        }
      )
    );
    const contextWindows = Object.fromEntries(
      offered.flatMap(({ id, contextWindow }) =>
        contextWindow ? [[id, contextWindow]] : []
      )
    );
    const contribution: ProviderContributionLike = {
      kind: "llm-provider",
      id: row.id,
      label: row.label,
      models: offered.map((model) => model.id),
      contextWindows,
      modelSettings,
      ...(Array.isArray(row.fastModels) ? { fastModels: [...row.fastModels] } : {}),
      defaultModel: row.defaultModel,
      baseUrl: row.baseUrl,
      ...(typeof row.order === "number" ? { order: row.order } : {}),
      pluginId: this.deps.pluginId ?? "providers",
    };
    const register =
      this.deps.registerLlmProvider ??
      llm.addProvider?.bind(llm) ??
      llm.registerProvider.bind(llm);
    this.disposers.set(row.id, register(contribution));
    this.priced.set(row.id, row);
    this.deps.priceCatalog?.want(row.baseUrl);
    this.applyPrices(row);
    llm.setProviderOverride?.(row.id, {
      baseUrl: row.baseUrl,
      defaultModel: row.defaultModel,
      ...(row.credentialRef
        ? {
            apiKeyReference: row.credentialRef,
            credentialProvider: row.id,
          }
        : {}),
    });
  }

  /** Stores and registers the provider without its credential reference. */
  private async dropReference(
    row: CustomProvider,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const next = new CustomProvider({
      ...row,
      credentialRef: "",
      credentialBindingId: "",
      updatedAt: Date.now(),
    });
    const bare = this.current(await this.repo().update(this.toStore(next), ...args));
    this.unregister(bare.id);
    if (bare.enabled) this.register(bare);
  }

  /** Runs the writes of one provider one after the other. */
  private serial<T>(providerId: string, work: () => Promise<T>): Promise<T> {
    const result = (this.writes.get(providerId) ?? Promise.resolve()).then(work);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.writes.set(providerId, tail);
    void tail.then(() => {
      if (this.writes.get(providerId) === tail) this.writes.delete(providerId);
    });
    return result;
  }

  /** Tells the selector where a stored provider is, or with no address that it is gone. */
  private noteAddress(providerId: string, baseUrl?: string): void {
    if (baseUrl) this.stored.add(providerId);
    else this.stored.delete(providerId);
    this.deps.llm?.setStoredAddress?.(providerId, baseUrl);
  }

  /**
   * Hands the cost service the prices of a registered provider: the typed ones and, for a known
   * address, those of the public catalog. `CostService` decides which one wins.
   */
  private applyPrices(row: CustomProvider): void {
    const { cost, priceCatalog } = this.deps;
    if (!cost) return;
    cost.setModelPrices("typed", row.id, typedPrices(row.models));
    cost.setModelPrices("catalog", row.id, priceCatalog?.pricesFor(row.baseUrl, modelIds(row)) ?? {});
  }

  private dropPrices(providerId: string): void {
    if (!this.priced.delete(providerId)) return;
    this.deps.cost?.setModelPrices("typed", providerId);
    this.deps.cost?.setModelPrices("catalog", providerId);
  }

  private unregister(providerId: string): void {
    this.dropPrices(providerId);
    const dispose = this.disposers.get(providerId);
    if (dispose) {
      dispose();
      this.disposers.delete(providerId);
    }
    this.deps.llm?.clearProviderOverride?.(providerId);
  }

  /**
   * @description Ask the selector to activate the persisted default selection.
   * @summary Activation failure is logged as a warning instead of failing the
   * saved default operation.
   * @param {string} provider - provider id to activate.
   * @param {string} model - model id to activate.
   * @param {Object} log - logger carrying a `warn(message)` method.
   * @returns {Promise<void>} resolves after activation or warning.
   * @private
   */
  private async activateDefault(
    provider: string,
    model: string,
    log: { warn: (message: string) => void }
  ): Promise<void> {
    try {
      await this.deps.llm?.selectProvider?.(provider, { model });
    } catch (error: unknown) {
      log.warn(
        `Default provider "${provider}" was saved but could not be activated: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  private async alignDefaultSelection(
    provider: CustomProvider
  ): Promise<void> {
    const llm = this.deps.llm;
    const offered = provider.enabled
      ? enabledModels(provider.models).map((model) => model.id)
      : [];
    const snapshot = llm?.defaultSelectionSnapshot;
    if (snapshot?.provider === provider.id && !offered.includes(snapshot.model)) {
      await llm?.applyDefaultSelection?.(undefined);
    }
    // Without a default, the selector falls back to its bound model, even one just turned off.
    if (
      llm?.ready &&
      llm.provider === provider.id &&
      offered.length &&
      !offered.includes(llm.modelName ?? "")
    ) {
      await llm.selectProvider?.(provider.id, { model: offered[0] });
    }
  }

  private async pinnedSessions(
    provider: CustomProvider,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderPinnedSession[]> {
    const sessions = this.deps.sessions;
    if (!sessions) return [];
    const rows = await sessions.listSessions(...args);
    const models = new Set(modelIds(provider));
    return rows
      .filter(
        (session) =>
          typeof session.model === "string" &&
          models.has(session.model) &&
          (!session.provider || session.provider === provider.id)
      )
      .map((session) => ({
        sessionId: session.sessionId,
        title:
          typeof session.title === "string" && session.title.trim()
            ? session.title
            : session.sessionId,
        model: session.model as string,
      }));
  }

  private normalizeId(value: unknown): string {
    const id = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (!PROVIDER_ID_PATTERN.test(id)) {
      throw new ProviderValidationError(
        "A provider id must start with a letter and contain only lowercase letters, digits, dots, hyphens, or underscores (2-63 characters)"
      );
    }
    refuseObjectMemberId(id);
    return id;
  }

  /**
   * A new id made from the name: lowercase ASCII words joined by dashes, with a number added
   * while it is reserved or in use.
   */
  private async idFromLabel(
    label: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const slug = this.normalizeLabel(label)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[^a-z]+|[-._]+$/g, "")
      .slice(0, 58);
    const base = slug.length > 1 ? slug : "provider";
    const used = new Set([
      ...RESERVED_PROVIDER_IDS,
      ...(this.deps.llm?.providers?.().map((entry) => entry.id) ?? []),
      ...(await this.listRows(...args)).map((row) => row.id),
    ]);
    let id = base;
    for (let next = 2; used.has(id) || id in Object.prototype; next++) {
      id = `${base}-${next}`;
    }
    return id;
  }

  private normalizeLabel(value: unknown): string {
    const label = typeof value === "string" ? value.trim() : "";
    if (!label) {
      throw new ProviderValidationError("A provider label is required");
    }
    return label.length > 120 ? label.slice(0, 120) : label;
  }

  private normalizeDefaultModel(
    value: unknown,
    models: CustomProviderModel[]
  ): string | undefined {
    const model = typeof value === "string" ? value.trim() : "";
    if (model && !models.some((entry) => entry.id === model)) {
      throw new ProviderValidationError(
        `Default model "${model}" must be one of the provider models`
      );
    }
    // The order of the list is the preference: the server sets the default.
    return preferredModel(models);
  }

  private view(row: CustomProvider): ProviderSettingsView {
    return {
      id: row.id,
      label: row.label,
      baseUrl: row.baseUrl,
      protocol: row.protocol,
      models: providerModelRecords(row.models),
      fastModels: [...(row.fastModels ?? [])],
      defaultModel: row.defaultModel,
      enabled: row.enabled === true,
      ...(typeof row.order === "number" ? { order: row.order } : {}),
      ...(row.credentialRef ? { credentialRef: row.credentialRef } : {}),
      hasCredential: !!row.credentialRef,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private defaultView(
    provider: string,
    model: string,
    updatedAt: number
  ): ProviderDefaultView {
    return { provider, model, updatedAt };
  }

  private async listRows(
    ...args: MaybeContextualArg<any>
  ): Promise<CustomProvider[]> {
    const rows = (await this.repo()
      .select()
      .execute(...args)) as CustomProvider[];
    return rows.map((row) => this.current(row));
  }

  /**
   * The row in its current shape. One saved before the model records and the
   * protocol existed holds plain ids and no protocol, and the timestamps were not
   * required; it changes on disk only when it is saved again.
   */
  private current(row: CustomProvider): CustomProvider {
    row.baseUrl = composeProviderAddress(row.scheme, row.baseUrl);
    row.models = providerModelRecords(row.models).map(
      (record) => new CustomProviderModel(record)
    );
    row.defaultModel = preferredModel(row.models);
    row.protocol ??= DEFAULT_PROVIDER_PROTOCOL;
    // As read before the field was required: a row without it was never registered.
    row.enabled ??= false;
    row.createdAt ??= row.updatedAt ?? Date.now();
    row.updatedAt ??= row.createdAt;
    return row;
  }

  /**
   * The row as it is written: the scheme apart from the address. An older address the rule
   * refuses is written as it is.
   */
  private toStore(row: CustomProvider): CustomProvider {
    const { scheme, location, problem } = providerAddress(row.baseUrl);
    return problem ? row : new CustomProvider({ ...row, scheme, baseUrl: location });
  }

  private async requireRow(
    providerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CustomProvider> {
    const id = typeof providerId === "string" ? providerId.trim() : "";
    if (!id) {
      throw new ProviderValidationError("A provider id is required");
    }
    refuseObjectMemberId(id);
    try {
      return this.current(await this.repo().read(id, ...args));
    } catch (error: unknown) {
      if (isNotFound(error)) {
        throw new ProviderNotFoundError(
          `Unknown user-managed LLM provider "${id}"`
        );
      }
      throw error instanceof Error
        ? new ProvidersError(error.message, "ProviderReadError", 500)
        : new ProvidersError(String(error), "ProviderReadError", 500);
    }
  }

  private async readDefaultRow(
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderDefault | undefined> {
    try {
      return await this.defaultsRepo().read(PROVIDER_DEFAULT_ID, ...args);
    } catch (error: unknown) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
  }

  private async readDefaultSelection(): Promise<
    { provider: string; model: string } | undefined
  > {
    const row = await this.readDefaultRow();
    return row && row.provider && row.model
      ? { provider: row.provider, model: row.model }
      : undefined;
  }

  private async writeDefaultSelection(
    selection: { provider: string; model: string } | undefined
  ): Promise<void> {
    const existing = await this.readDefaultRow();
    if (!selection) {
      if (existing) await this.defaultsRepo().delete(PROVIDER_DEFAULT_ID);
      return;
    }
    const row = new ProviderDefault({
      id: PROVIDER_DEFAULT_ID,
      provider: selection.provider,
      model: selection.model,
      updatedAt: Date.now(),
    });
    if (existing) await this.defaultsRepo().update(row);
    else await this.defaultsRepo().create(row);
    await this.emit(PROVIDER_DEFAULT_CHANGED_EVENT, {
      provider: selection.provider,
      model: selection.model,
    });
  }

  private async resolveCredential(
    reference: string,
    providerId: string,
    expectedBindingId?: string
  ): Promise<string> {
    const references = extractCredentialReferences(reference);
    if (!references.length) {
      throw new ProviderValidationError(
        "Provider credentials must be stored as a ${credential:...} reference"
      );
    }
    const resolver = new CredentialResolver(this.credentialStore());
    let resolved = reference;
    for (const name of references) {
      const secret = await this.resolveCredentialName(
        name,
        providerId,
        resolver,
        expectedBindingId
      );
      resolved = resolved.split(credentialToken(name)).join(secret);
    }
    if (resolved.includes("${credential:")) {
      throw new ProviderValidationError(
        "A credential reference could not be resolved"
      );
    }
    return resolved;
  }

  /**
   * The key of a request made for a row as it was read. A save that moved the row or changed
   * its key since then refuses it: the key just read may have been typed for another host. A
   * save drops the reference before it writes a key for a new host, so it is seen here.
   */
  private async keyOfRow(
    row: CustomProvider,
    reference: string,
    bindingId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const key = await this.resolveCredential(reference, row.id, bindingId);
    const now = (await this.listRows(...args)).find((entry) => entry.id === row.id);
    if (!now || now.credentialRef !== row.credentialRef || providerHostChanged(now.baseUrl, row.baseUrl)) {
      throw new ProviderEgressError("The provider changed while the request was starting; try again");
    }
    return key;
  }

  private credentialStore(): CredentialReferenceStore {
    return {
      retrieve: async <T = string>(name: string): Promise<T> => {
        if (!envCredentialAllowlist().has(name)) {
          throw new ProviderValidationError(
            `Credential "${name}" is not an operator-allowlisted environment credential`
          );
        }
        const value = process.env[name];
        if (typeof value !== "string" || value.length === 0) {
          throw new ProviderValidationError(
            `Credential "${name}" is not available in the environment`
          );
        }
        return value as unknown as T;
      },
    };
  }

  /**
   * @description Resolve one credential name for a provider at request time.
   * @summary Enforces the provider credential namespace check as defense in
   * depth: a `HARNESS_PROVIDER_*` name is accepted only when `providerId` is
   * non-empty and the name equals the
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name derived
   * losslessly from `providerId`'s UTF-8 bytes as uppercase hex (no punctuation
   * normalization). An effective binding must also belong to this provider (and
   * still match `expectedBindingId` when supplied) and any secret reference it
   * resolves through is checked against the same namespace rule. Stored
   * provider secrets are tried before the operator environment allowlist; an
   * unbound name that is not allowlisted fails closed.
   * @param {string} name - credential key or reserved provider secret name.
   * @param {string} providerId - provider requesting the credential.
   * @param {CredentialResolver} resolver - environment reference resolver.
   * @param {string} [expectedBindingId] - binding id captured when the provider was saved.
   * @returns {Promise<string>} the resolved secret value.
   * @throws {ProviderValidationError} when the reserved namespace ownership
   * check fails, the binding belongs to another provider or changed, or the
   * secret cannot be resolved.
   * @private
   */
  private async resolveCredentialName(
    name: string,
    providerId: string,
    resolver: CredentialResolver,
    expectedBindingId?: string
  ): Promise<string> {
    this.assertProviderSecretNamespace(name, providerId);
    const effective = this.effectiveBindings();
    let binding: EffectiveCredentialBindingLike | undefined;
    if (effective) {
      try {
        binding = await effective.resolveCredential(
          { organizationId: DEFAULT_ORGANIZATION_ID },
          name
        );
      } catch {
        binding = undefined;
      }
    }
    if (binding) {
      this.assertBindingProvider(binding, name, providerId);
      if (
        expectedBindingId &&
        binding.binding?.id &&
        binding.binding.id !== expectedBindingId
      ) {
        throw new ProviderValidationError(
          `Credential "${name}" is no longer bound to this provider`
        );
      }
      const secretRef = binding.binding?.secretRef;
      if (typeof secretRef !== "string" || !secretRef.trim()) {
        throw new ProviderValidationError(
          `Credential "${name}" has no resolvable secret reference`
        );
      }
      const secretName = credentialName(secretRef);
      this.assertProviderSecretNamespace(secretName, providerId);
      const secretValue = await this.readStoredSecret(secretName);
      if (secretValue !== undefined) return secretValue;
      if (!envCredentialAllowlist().has(secretName)) {
        throw new ProviderValidationError(
          `Credential "${name}" resolves through environment secret "${secretName}", which is not in the operator allowlist`
        );
      }
      try {
        return await resolver.resolve(credentialToken(secretName));
      } catch {
        throw new ProviderValidationError(
          `Credential "${name}" could not be resolved`
        );
      }
    }
    if (envCredentialAllowlist().has(name)) {
      const value = process.env[name];
      if (typeof value === "string" && value.length > 0) return value;
      throw new ProviderValidationError(
        `Credential "${name}" is not available in the environment`
      );
    }
    throw new ProviderValidationError(
      `No credential binding "${name}" is available for provider "${providerId}"`
    );
  }

  private assertBindingProvider(
    binding: EffectiveCredentialBindingLike,
    name: string,
    providerId: string
  ): void {
    const bound =
      typeof binding.binding?.provider === "string"
        ? binding.binding.provider.trim()
        : "";
    const secretRef = binding.binding?.secretRef;
    const boundSecretName =
      typeof secretRef === "string" ? credentialName(secretRef) : "";
    if (
      isReservedProviderSecretName(name) ||
      isReservedProviderSecretName(boundSecretName)
    ) {
      if (!bound || bound !== providerId) {
        throw new ProviderValidationError(
          `Credential "${name}" is bound to a different provider`
        );
      }
      return;
    }
    if (bound && bound.toLowerCase() !== providerId.toLowerCase()) {
      throw new ProviderValidationError(
        `Credential "${name}" is bound to a different provider`
      );
    }
  }

  /**
   * @description Enforce provider ownership of reserved provider secrets.
   * @summary A name in the reserved `HARNESS_PROVIDER_*` namespace is accepted
   * only when `providerId` is non-empty and the name equals the
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name derived
   * from it by losslessly encoding the UTF-8 bytes as uppercase hex (no
   * punctuation normalization).
   * @param {string} name - credential secret name.
   * @param {string} providerId - provider expected to own the secret.
   * @returns {void}
   * @throws {ProviderValidationError} when the name is in the reserved
   * namespace and is not owned by `providerId`.
   * @private
   */
  private assertProviderSecretNamespace(
    name: string,
    providerId: string
  ): void {
    if (!isReservedProviderSecretName(name)) return;
    const expected = providerSecretName(providerId);
    if (!expected || name.trim() !== expected) {
      throw new ProviderValidationError(
        `Credential "${name}" is in the reserved provider credential namespace and is not owned by provider "${providerId}"`
      );
    }
  }

  /**
   * @description Derive and validate the reserved secret name for a provider.
   * @summary Returns the lossless
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name derived
   * from `providerId`'s UTF-8 bytes as uppercase hex. A blank `requested` name
   * uses the derived name; an explicit name is accepted only when it equals the
   * derived name. The provider id must be non-empty, and an explicit name may
   * contain only letters, digits, hyphens, or underscores up to 255 characters.
   * @param {string} providerId - provider that owns the credential.
   * @param {unknown} [requested] - optional caller-supplied secret name.
   * @returns {string} the derived provider secret name.
   * @throws {ProviderValidationError} when the provider id is empty, the
   * requested name has invalid characters or length, or it does not equal the
   * derived name.
   * @private
   */
  private credentialSecretName(
    providerId: string,
    requested?: unknown
  ): string {
    const derived = providerSecretName(providerId);
    if (!derived) {
      throw new ProviderValidationError(
        "A provider credential requires a non-empty provider id"
      );
    }
    const explicit = typeof requested === "string" ? requested.trim() : "";
    if (!explicit) return derived;
    if (!/^[A-Za-z0-9_-]+$/.test(explicit) || explicit.length > 255) {
      throw new ProviderValidationError(
        "A credential name may only contain letters, digits, hyphens, or underscores"
      );
    }
    if (explicit !== derived) {
      throw new ProviderValidationError(
        `Provider credentials use the reserved secret name "${derived}"; a caller-supplied credentialName cannot rename or claim another provider's secret`
      );
    }
    return derived;
  }

  /**
   * @description Read a non-empty provider secret from the encrypted store.
   * @summary Returns `undefined` when no secret store is wired, the secret is
   * absent or empty, or the store lookup fails.
   * @param {string} name - secret name to read.
   * @returns {Promise<(string|undefined)>} the stored value, when available.
   * @private
   */
  private async readStoredSecret(name: string): Promise<string | undefined> {
    if (!this.deps.secrets) return undefined;
    try {
      if (!(await this.deps.secrets.exists(name))) return undefined;
      const value = await this.deps.secrets.retrieve(name);
      return typeof value === "string" && value.length > 0 ? value : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * @description Locate the optional scoped credential-binding service.
   * @summary Returns the structural CRUD surface when the harness registered
   * `harness-credential-bindings`, otherwise `undefined`.
   * @returns {Object|undefined} the binding-service surface, when available.
   * @private
   */
  private credentialBindings():
    | {
        list: (
          scopeType: string,
          scopeId: string | undefined,
          organizationId?: string
        ) => Promise<
          Array<{ id: string; key: string; provider?: string; secretRef?: string }>
        >;
        get: (
          id: string,
          organizationId?: string
        ) => Promise<{ id: string; key: string; provider?: string; secretRef?: string }>;
        create: (
          scopeType: string,
          scopeId: string | undefined,
          request: Record<string, unknown>
        ) => Promise<{ id: string }>;
        update: (
          id: string,
          patch: Record<string, unknown>,
          organizationId?: string
        ) => Promise<{ id: string }>;
        delete: (
          id: string,
          organizationId?: string
        ) => Promise<{ deleted: true }>;
      }
    | undefined {
    try {
      return Service.get("harness-credential-bindings") as unknown as {
        list: (
          scopeType: string,
          scopeId: string | undefined,
          organizationId?: string
        ) => Promise<
          Array<{ id: string; key: string; provider?: string; secretRef?: string }>
        >;
        get: (
          id: string,
          organizationId?: string
        ) => Promise<{ id: string; key: string; provider?: string; secretRef?: string }>;
        create: (
          scopeType: string,
          scopeId: string | undefined,
          request: Record<string, unknown>
        ) => Promise<{ id: string }>;
        update: (
          id: string,
          patch: Record<string, unknown>,
          organizationId?: string
        ) => Promise<{ id: string }>;
        delete: (
          id: string,
          organizationId?: string
        ) => Promise<{ deleted: true }>;
      };
    } catch {
      return undefined;
    }
  }

  /**
   * @description Read the trimmed provider owner from a binding row.
   * @param {Object} binding - binding row carrying an optional `provider` id.
   * @returns {string} the trimmed provider id, or an empty string.
   * @private
   */
  private bindingProviderOf(binding: {
    provider?: string;
  }): string {
    return typeof binding.provider === "string" ? binding.provider.trim() : "";
  }

  /**
   * @description Create or refresh the organization binding for a provider secret.
   * @summary Reuses an existing binding with the same key when it is unowned or
   * owned by this provider, refuses a binding owned by another provider, and
   * otherwise creates an organization-scope binding with `secretRef` and
   * `provider` set.
   * @param {string} providerId - provider that owns the secret.
   * @param {string} secretName - reserved provider secret name.
   * @returns {Promise<(string|undefined)>} the binding id, when created or updated.
   * @throws {ProviderValidationError} when the credential store is unavailable
   * or binding creation fails.
   * @throws {ProviderConflictError} when the secret name is already bound to a
   * different provider.
   * @private
   */
  private async ensureProviderBinding(
    providerId: string,
    secretName: string
  ): Promise<string | undefined> {
    const bindings = this.credentialBindings();
    if (!bindings) {
      throw new ProviderValidationError(
        "The scoped credential store is not available in this server"
      );
    }
    const secretRef = `secretRef:${secretName}`;
    try {
      const rows = await bindings.list(
        "organization",
        undefined,
        DEFAULT_ORGANIZATION_ID
      );
      const existing = rows.find(
        (row) => row.key.toLowerCase() === secretName.toLowerCase()
      );
      if (existing) {
        const bound = this.bindingProviderOf(existing);
        if (bound && bound !== providerId) {
          throw new ProviderConflictError(
            `Secret name "${secretName}" is already bound to a different provider`
          );
        }
        const updated = await bindings.update(
          existing.id,
          { secretRef, provider: providerId },
          DEFAULT_ORGANIZATION_ID
        );
        return updated.id;
      }
      const created = await bindings.create("organization", undefined, {
        key: secretName,
        secretRef,
        provider: providerId,
        organizationId: DEFAULT_ORGANIZATION_ID,
      });
      return created.id;
    } catch (error: unknown) {
      if (error instanceof ProviderConflictError) throw error;
      throw new ProviderValidationError(
        `The provider credential binding could not be created: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /**
   * @description Turn a write-time `apiKey` into a stored credential reference.
   * @summary A `${credential:NAME}` or `secretRef:NAME` token is normalized to a
   * credential token without storing key material. Any other non-empty value is
   * saved in the encrypted store under the provider's derived reserved secret
   * name, after ensuring its organization binding, and returned with that
   * binding id. Blank or absent values return `undefined`.
   * @param {string} providerId - provider that owns the credential.
   * @param {unknown} apiKey - raw key or credential token supplied on write.
   * @param {unknown} credentialName - optional caller-supplied secret name for
   * raw key material.
   * @param {Function} [beforeStore] - run once every check passed, right before a raw key is written.
   * @returns {Promise<(Object|undefined)>} the normalized credential reference
   * and optional binding id, or `undefined` when no key was supplied.
   * @throws {ProviderValidationError} when the secret store is unavailable or
   * the requested secret name is invalid.
   * @throws {ProviderConflictError} when the reserved secret name is already
   * bound to another provider.
   * @private
   */
  private async provisionCredential(
    providerId: string,
    apiKey: unknown,
    credentialName: unknown,
    beforeStore?: () => Promise<void>
  ): Promise<
    { credentialRef: string; credentialBindingId?: string } | undefined
  > {
    if (apiKey === undefined || apiKey === null) return undefined;
    const value = String(apiKey).trim();
    if (!value) return undefined;
    if (isCredentialToken(value) || /^secretRef:/i.test(value)) {
      return { credentialRef: normalizeCredentialReference(value)! };
    }
    if (/\s/.test(value)) {
      throw new ProviderValidationError(
        "The provider API key is not valid: it has white space inside"
      );
    }
    if (!this.deps.secrets) {
      throw new ProviderValidationError(
        "The provider credential store is not available in this server"
      );
    }
    const name = this.credentialSecretName(providerId, credentialName);
    const credentialBindingId = await this.ensureProviderBinding(
      providerId,
      name
    );
    // Only a raw key reaches this point, and nothing below refuses it.
    await beforeStore?.();
    await this.deps.secrets.store(name, value);
    return {
      credentialRef: credentialToken(name),
      ...(credentialBindingId ? { credentialBindingId } : {}),
    };
  }

  /**
   * @description Validate and bind the credential reference stored on a provider.
   * @summary Extracts every credential reference, enforces the reserved
   * `HARNESS_PROVIDER_*` provider credential namespace ownership rule as
   * defense in depth (the name must equal the
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name derived
   * losslessly from `providerId`'s UTF-8 bytes as uppercase hex), and checks
   * that any effective binding belongs to this provider, including the secret
   * reference that binding resolves to. Reserved-namespace names require a
   * non-empty binding provider exactly equal to `providerId`, with no fallback
   * for legacy empty-provider rows. References handled only by the operator
   * environment allowlist return `undefined`.
   * @param {(string|undefined)} reference - credential reference or template.
   * @param {string} providerId - provider that owns the credential.
   * @returns {Promise<(string|undefined)>} the bound credential binding id, or
   * `undefined` when no binding exists.
   * @throws {ProviderValidationError} when a reference uses the reserved
   * provider namespace but is not owned by `providerId`, belongs to another
   * provider, or is unbound and not allowlisted.
   * @private
   */
  private async bindProviderCredential(
    reference: string | undefined,
    providerId: string
  ): Promise<string | undefined> {
    if (!reference) return undefined;
    const references = extractCredentialReferences(reference);
    if (!references.length) return undefined;
    const effective = this.effectiveBindings();
    if (effective) {
      for (const name of references) {
        this.assertProviderSecretNamespace(name, providerId);
        let binding: EffectiveCredentialBindingLike | undefined;
        try {
          binding = await effective.resolveCredential(
            { organizationId: DEFAULT_ORGANIZATION_ID },
            name
          );
        } catch {
          binding = undefined;
        }
        if (!binding) continue;
        this.assertBindingProvider(binding, name, providerId);
        const secretRef = binding.binding?.secretRef;
        if (typeof secretRef === "string" && secretRef.trim()) {
          this.assertProviderSecretNamespace(
            credentialName(secretRef),
            providerId
          );
        }
        return binding.binding?.id;
      }
    }
    for (const name of references) {
      if (envCredentialAllowlist().has(name)) continue;
      if (this.deps.secrets) {
        throw new ProviderValidationError(
          `Credential "${name}" has no binding for provider "${providerId}"; provision it through apiKey onboarding or the operator environment allowlist`
        );
      }
    }
    return undefined;
  }

  /**
   * @description Delete provider-owned secret material and its old binding.
   * @summary Collects all secret names from the row's `credentialRef` and its
   * bound binding, and collects retained names from an optional `keep`
   * replacement's `credentialRef` and bound binding. Only the provider's exact
   * derived reserved secret name (`providerSecretName(row.id)`) is deleted from
   * the encrypted store, and only when it is not among the retained names; any
   * other candidate name is ignored. When the row's binding id differs from the
   * kept binding id, the old binding is deleted before the secret, and a
   * binding reused by the kept credential is not deleted. Missing secrets or
   * bindings are ignored so provider removal and credential rotation are not
   * blocked.
   * @param {Object} row - provider row carrying optional `credentialRef` and
   * `credentialBindingId` to clean up.
   * @param {Object} [keep] - replacement credential whose secret names and
   * binding must survive the cleanup.
   * @param {string} [keep.credentialRef] - replacement credential reference
   * whose secret names are retained.
   * @param {string} [keep.credentialBindingId] - replacement binding id kept
   * (not deleted) whose bound `secretRef` name is also retained.
   * @returns {Promise<void>} resolves once cleanup completes.
   * @private
   */
  private async deleteProviderCredential(
    row: {
      id: string;
      credentialRef?: string;
      credentialBindingId?: string;
    },
    keep?: {
      credentialRef?: string;
      credentialBindingId?: string;
    }
  ): Promise<void> {
    const reservedName = providerSecretName(row.id);
    const bindings = this.credentialBindings();
    const keepNames = new Set<string>();
    const keepBindingId =
      typeof keep?.credentialBindingId === "string" &&
      keep.credentialBindingId.trim()
        ? keep.credentialBindingId
        : undefined;
    if (keep?.credentialRef) {
      for (const name of extractCredentialReferences(keep.credentialRef)) {
        keepNames.add(name);
      }
    }
    if (keepBindingId && bindings) {
      try {
        const keepBinding = await bindings.get(
          keepBindingId,
          DEFAULT_ORGANIZATION_ID
        );
        if (
          typeof keepBinding.secretRef === "string" &&
          keepBinding.secretRef.trim()
        ) {
          keepNames.add(credentialName(keepBinding.secretRef));
        }
      } catch (error: unknown) {
        if (!isNotFound(error)) throw error;
      }
    }
    const names = new Set<string>();
    if (row.credentialRef) {
      for (const name of extractCredentialReferences(row.credentialRef)) {
        names.add(name);
      }
    }
    const oldBindingId =
      typeof row.credentialBindingId === "string" &&
      row.credentialBindingId.trim()
        ? row.credentialBindingId
        : undefined;
    if (oldBindingId && bindings) {
      try {
        const binding = await bindings.get(
          oldBindingId,
          DEFAULT_ORGANIZATION_ID
        );
        if (typeof binding.secretRef === "string" && binding.secretRef.trim()) {
          names.add(credentialName(binding.secretRef));
        }
      } catch (error: unknown) {
        if (!isNotFound(error)) throw error;
      }
    }
    if (oldBindingId && bindings && oldBindingId !== keepBindingId) {
      try {
        await bindings.delete(oldBindingId, DEFAULT_ORGANIZATION_ID);
      } catch (error: unknown) {
        if (!isNotFound(error)) throw error;
      }
    }
    if (this.deps.secrets && reservedName) {
      for (const name of names) {
        if (name !== reservedName) continue;
        if (keepNames.has(name)) continue;
        try {
          await this.deps.secrets.delete(name);
        } catch {
          // a missing stored secret must not block provider/credential removal
        }
      }
    }
  }

  private effectiveBindings(): EffectiveBindingsLike | undefined {
    try {
      return Service.get(
        "harness-effective-bindings"
      ) as unknown as EffectiveBindingsLike;
    } catch {
      return undefined;
    }
  }

  private async emit(channel: string, payload: unknown): Promise<void> {
    const bus = this.deps.bus;
    if (!bus) return;
    try {
      await bus.dispatch(channel, payload, this.deps.context);
    } catch {
      // a missing/non-subscribed channel must not fail a provider mutation
    }
  }
}
