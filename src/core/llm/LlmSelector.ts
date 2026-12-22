import "reflect-metadata";
import {
  ClientBasedService,
  service,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  BaseLlmService,
  DEFAULT_LLM_API_KEY_ENV,
  DEFAULT_LLM_BASE_URLS,
  DEFAULT_LLM_MODELS,
  findLlmConfig,
  resolveConfiguredLlmProvider,
  resolveLlmConfig,
  type LlmChunkHandler,
  type LlmProvider,
  type LlmRequest,
  type LlmResponse,
  type LlmServiceConfig,
} from "./LlmService";
import { DeepSeekLlmService } from "./DeepSeekLlmService";
import { MockLlmService } from "./MockLlmService";
import { OpenAiCompatibleLlmService } from "./OpenAiCompatibleLlmService";
import { HarnessError, LlmServiceError } from "../../shared/errors";
import {
  REASONING_EFFORTS, DEFAULT_MODEL_FOR, LLM_MODEL_CATALOG } from "../../shared/llm/models";
import { containsCredentialReference } from "../credentials";
import { withHarnessContext } from "../context";
import { envCredentialNames } from "../credentials/secretStore";
import {
  LLM_PROVIDER_CONTRIBUTION_KIND,
  type LlmProviderContribution,
  type LlmProviderDescriptor,
  type LlmProviderServiceConstructor,
} from "../../shared/llm/decorators";

interface RegisteredProvider extends LlmProviderDescriptor {
  service?: LlmProviderServiceConstructor;
  create?: () => BaseLlmService;
}

/**
 * @description Runtime override applied to a registered provider
 * @summary The providers plugin persists these values with its own model and
 * replays them on boot. `apiKeyReference` must be a credential reference token
 * (`${credential:...}`) and is never a resolved secret. Overrides win over
 * environment defaults but lose to explicit per-call configuration.
 * @interface LlmProviderOverride
 * @category Llm
 */
export interface LlmProviderOverride {
  baseUrl?: string;
  defaultModel?: string;
  apiKeyReference?: string;
  credentialProvider?: string;
}

/**
 * @description Persistence seam for the default provider/model selection
 * @summary Implemented by the providers plugin so the selector can load a
 * persisted default on boot and save explicit writes without owning storage.
 * @interface LlmDefaultSelectionStore
 * @category Llm
 */
export interface LlmDefaultSelectionStore {
  load(): Promise<{ provider: string; model: string } | undefined>;
  save(
    selection: { provider: string; model: string } | undefined
  ): Promise<void>;
}

function builtinProviders(): RegisteredProvider[] {
  const catalogModels = LLM_MODEL_CATALOG.map((model) => model.id);
  return [
    {
      id: "deepseek",
      label: "DeepSeek",
      models: catalogModels,
      defaultModel: DEFAULT_MODEL_FOR.deepseek,
      baseUrl: DEFAULT_LLM_BASE_URLS.deepseek,
      order: 0,
      create: () => new DeepSeekLlmService(),
    },
    {
      id: "mock",
      label: "Mock",
      models: [DEFAULT_LLM_MODELS.mock],
      defaultModel: DEFAULT_LLM_MODELS.mock,
      baseUrl: DEFAULT_LLM_BASE_URLS.mock,
      order: 1,
      create: () => new MockLlmService(),
    },
    {
      id: "custom",
      label: "Custom",
      models: [],
      order: 2,
      create: () => new OpenAiCompatibleLlmService(),
    },
  ];
}

function publicDescriptor(
  entry: RegisteredProvider,
  override?: LlmProviderOverride
): LlmProviderDescriptor {
  const baseUrl = override?.baseUrl ?? entry.baseUrl;
  const defaultModel = override?.defaultModel ?? entry.defaultModel;
  const efforts = REASONING_EFFORTS[entry.id];
  return {
    id: entry.id,
    models: [...entry.models],
    ...(efforts ? { efforts: [...efforts] } : {}),
    ...(entry.fastModels ? { fastModels: [...entry.fastModels] } : {}),
    ...(entry.label ? { label: entry.label } : {}),
    ...(defaultModel ? { defaultModel } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(typeof entry.order === "number" ? { order: entry.order } : {}),
    ...(entry.pluginId ? { pluginId: entry.pluginId } : {}),
    ...(entry.settings ? { settings: entry.settings } : {}),
  };
}

function orderedProviders(
  entries: Iterable<RegisteredProvider>,
  overrides: ReadonlyMap<string, LlmProviderOverride> = new Map()
): LlmProviderDescriptor[] {
  return [...entries]
    .sort((left, right) => {
      const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return left.id.localeCompare(right.id);
    })
    .map((entry) => publicDescriptor(entry, overrides.get(entry.id)));
}


/**
 * @description LLM provider selector and delegation service
 * @summary Decaf service `harness-llm`. At boot it resolves the provider from
 * explicit configuration or `harness.llm.provider`, instantiates the matching
 * {@link MockLlmService}, {@link DeepSeekLlmService}, or
 * {@link OpenAiCompatibleLlmService} (`custom`), boots it, and keeps it as its
 * client. Streaming and model selection then delegate to that provider.
 * @class LlmSelector
 * @category Llm
 * @extends {ClientBasedService}
 */
@service("harness-llm")
export class LlmSelector extends ClientBasedService<
  BaseLlmService,
  LlmServiceConfig
> {
  private readonly providersById = new Map<string, RegisteredProvider>();
  private readonly providerOverrides = new Map<string, LlmProviderOverride>();
  private defaultSelection?: { provider: string; model: string };
  private defaultSelectionStore?: LlmDefaultSelectionStore;

  /**
   * @description Create the selector; no provider is bound until `boot`/`initialize`
   */
  constructor() {
    super();
    for (const entry of builtinProviders()) {
      this.providersById.set(entry.id, entry);
    }
  }

  /**
   * @description Register a contributed LLM provider and its models
   * @summary Called by the server-plane plugin contribution surface for both
   * `@llmProvider`-decorated entry classes and imperative `registerLlmProvider`
   * calls. The provider id is unique per contribution; registering an id again
   * replaces the previous descriptor until the returned disposer restores it.
   * @param {LlmProviderContribution} contribution - the provider contribution.
   * @return {function(): void} an idempotent disposer restoring the prior entry.
   */
  registerProvider(contribution: LlmProviderContribution): () => void {
    const entry = this.normalizeContribution(contribution);
    const previous = this.providersById.get(entry.id);
    this.providersById.set(entry.id, entry);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.providersById.get(entry.id) !== entry) return;
      if (previous) this.providersById.set(entry.id, previous);
      else this.providersById.delete(entry.id);
    };
  }

  /**
   * @description Register a new provider, rejecting a duplicate id
   * @summary Validated add path used by user-managed providers. The returned
   * disposer removes only this registration.
   * @param {LlmProviderContribution} contribution - the provider contribution.
   * @return {function(): void} an idempotent disposer.
   * @throws {LlmServiceError} when the descriptor is invalid or the id exists.
   * @method
   */
  addProvider(contribution: LlmProviderContribution): () => void {
    const entry = this.normalizeContribution(contribution);
    if (this.providersById.has(entry.id)) {
      throw new LlmServiceError(
        `LLM provider "${entry.id}" is already registered`
      );
    }
    return this.registerProvider(contribution);
  }

  /**
   * @description Replace an existing provider descriptor
   * @summary Validated replace path used when persisted provider settings change.
   * @param {LlmProviderContribution} contribution - the replacement descriptor.
   * @return {function(): void} an idempotent disposer restoring the prior entry.
   * @throws {LlmServiceError} when the descriptor is invalid or the id is unknown.
   * @method
   */
  replaceProvider(contribution: LlmProviderContribution): () => void {
    const entry = this.normalizeContribution(contribution);
    if (!this.providersById.has(entry.id)) {
      throw new LlmServiceError(
        `Cannot replace unknown LLM provider "${entry.id}"`
      );
    }
    return this.registerProvider(contribution);
  }

  /**
   * @description Remove a contributed provider
   * @summary Built-in `deepseek`, `custom`, and `mock` providers cannot be
   * removed. Any override recorded for the provider is cleared with it.
   * @param {string} providerId - the provider to remove.
   * @return {void}
   * @throws {LlmServiceError} when the provider is unknown or built in.
   * @method
   */
  removeProvider(providerId: string): void {
    const id = (providerId ?? "").trim();
    const current = this.providersById.get(id);
    if (!current) {
      throw new LlmServiceError(`Unknown LLM provider "${id}"`);
    }
    if (id === "deepseek" || id === "mock" || current.create) {
      throw new LlmServiceError(
        `The built-in LLM provider "${id}" cannot be removed`
      );
    }
    this.providersById.delete(id);
    this.providerOverrides.delete(id);
  }

  /**
   * @description Record a runtime override for a registered provider
   * @summary Overrides are persisted by the providers plugin and replayed on
   * boot. `baseUrl` must be an https URL and `apiKeyReference` must be a
   * credential reference; key material is never accepted here.
   * @param {string} providerId - the provider to override.
   * @param {LlmProviderOverride} override - the values to apply.
   * @return {void}
   * @throws {LlmServiceError} when the provider is unknown or a value is invalid.
   * @method
   */
  setProviderOverride(
    providerId: string,
    override: LlmProviderOverride
  ): void {
    const id = (providerId ?? "").trim();
    if (!this.providersById.has(id)) {
      throw new LlmServiceError(`Unknown LLM provider "${id}"`);
    }
    const next: LlmProviderOverride = { ...override };
    if (typeof next.baseUrl === "string") {
      next.baseUrl = this.validateOverrideBaseUrl(next.baseUrl);
    }
    if (typeof next.defaultModel === "string") {
      const model = next.defaultModel.trim();
      if (!model) {
        throw new LlmServiceError(
          `A provider override for "${id}" requires a non-empty default model`
        );
      }
      next.defaultModel = model;
    }
    if (typeof next.apiKeyReference === "string") {
      const reference = next.apiKeyReference.trim();
      if (!containsCredentialReference(reference)) {
        throw new LlmServiceError(
          `A provider override for "${id}" only accepts a \${credential:...} reference, never key material`
        );
      }
      next.apiKeyReference = reference;
    }
    this.providerOverrides.set(id, next);
  }

  /**
   * @description Clear a provider override
   * @param {string} providerId - the provider whose override is cleared.
   * @return {void}
   * @method
   */
  clearProviderOverride(providerId: string): void {
    this.providerOverrides.delete((providerId ?? "").trim());
  }

  private validateOverrideBaseUrl(value: string): string {
    const trimmed = value.trim();
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      throw new LlmServiceError(
        `Provider base URL "${trimmed}" is not a valid URL`
      );
    }
    if (url.protocol !== "https:") {
      throw new LlmServiceError("Provider base URLs must use https");
    }
    if (url.username || url.password) {
      throw new LlmServiceError(
        "Provider base URLs must not embed credentials"
      );
    }
    return trimmed;
  }

  private normalizeContribution(
    contribution: LlmProviderContribution
  ): RegisteredProvider {
    const id =
      typeof contribution?.id === "string" ? contribution.id.trim() : "";
    if (!id) {
      throw new LlmServiceError(
        "An LLM provider contribution requires a non-empty id"
      );
    }
    if (
      contribution.kind &&
      contribution.kind !== LLM_PROVIDER_CONTRIBUTION_KIND
    ) {
      throw new LlmServiceError(
        `LLM provider contribution "${id}" has unknown kind "${String(
          contribution.kind
        )}"`
      );
    }
    const models = Array.isArray(contribution.models)
      ? contribution.models.filter(
          (model): model is string =>
            typeof model === "string" && model.length > 0
        )
      : [];
    if (!models.length) {
      throw new LlmServiceError(
        `LLM provider contribution "${id}" requires at least one model`
      );
    }
    if (
      contribution.service &&
      typeof contribution.service !== "function"
    ) {
      throw new LlmServiceError(
        `LLM provider contribution "${id}" has an invalid service constructor`
      );
    }
    return {
      id,
      models: [...new Set(models)],
      ...(Array.isArray(contribution.fastModels)
        ? {
            fastModels: contribution.fastModels.filter(
              (model): model is string =>
                typeof model === "string" && model.length > 0
            ),
          }
        : {}),
      ...(contribution.label ? { label: contribution.label } : {}),
      ...(contribution.defaultModel
        ? { defaultModel: contribution.defaultModel }
        : {}),
      ...(contribution.baseUrl ? { baseUrl: contribution.baseUrl } : {}),
      ...(typeof contribution.order === "number"
        ? { order: contribution.order }
        : {}),
      ...(contribution.pluginId ? { pluginId: contribution.pluginId } : {}),
      ...(contribution.settings ? { settings: contribution.settings } : {}),
      ...(contribution.service ? { service: contribution.service } : {}),
    };
  }

  /**
   * @description Rebuild the built-in `custom` provider catalogue from configuration
   * @summary One source for every reader: collects, trims and de-duplicates in
   * order the booted config model (when the active provider is `custom`), the
   * `custom` provider override default model, a stored custom default selection
   * model, and the environment-resolved `custom` model. An empty list removes
   * `defaultModel`; otherwise the first collected model becomes the default. A
   * `custom` entry replaced by a plugin contribution is left untouched.
   * @return {void}
   * @method
   */
  private refreshCustomProvider(): void {
    const entry = this.providersById.get("custom");
    if (!entry || !entry.create) return;
    const models: string[] = [];
    const seen = new Set<string>();
    const add = (value: unknown): void => {
      if (typeof value !== "string") return;
      const model = value.trim();
      if (!model || seen.has(model)) return;
      seen.add(model);
      models.push(model);
    };
    if (this.ready && this.config.provider === "custom") {
      add(this.config.model);
    }
    add(this.providerOverrides.get("custom")?.defaultModel);
    if (this.defaultSelection?.provider === "custom") {
      add(this.defaultSelection.model);
    }
    add(resolveLlmConfig("custom").model);
    entry.models = models;
    if (models.length > 0) {
      entry.defaultModel = models[0];
    } else {
      delete entry.defaultModel;
    }
  }

  /**
   * @description List selectable providers and their models
   * @summary Built-in `deepseek`, `custom`, and `mock` are always present;
   * contributed providers are added by plugin activation and removed on unload.
   * The built-in `custom` catalogue is refreshed from configuration before the
   * list is built, and the active provider descriptor carries `active: true`
   * while every other descriptor omits it.
   * @return {LlmProviderDescriptor[]} the available provider descriptors.
   */
  providers(): LlmProviderDescriptor[] {
    this.refreshCustomProvider();
    const activeProvider = this.ready
      ? this.config.provider
      : resolveConfiguredLlmProvider();
    return orderedProviders(
      this.providersById.values(),
      this.providerOverrides
    ).map((descriptor) =>
      descriptor.id === activeProvider
        ? { ...descriptor, active: true }
        : descriptor
    );
  }

  /**
   * @description The environment variables the configuration names as credentials, right now
   * @summary The names in `HARNESS__PROVIDERS__ENV_CREDENTIALS`, the built-in default key
   * variables, and for each registered provider its conventional `<ID>_API_KEY` and every
   * variable it declares for a setting. A child process is kept from these.
   * @param {Record<string, string | undefined>} env - environment holding the list.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {string[]} variable names.
   * @method
   */
  credentialEnvNames(
    env: Record<string, string | undefined>,
    ...args: MaybeContextualArg<any>
  ): string[] {
    this.logCtx(withHarnessContext(args), this.credentialEnvNames);
    const names = new Set<string>([
      ...Object.values(DEFAULT_LLM_API_KEY_ENV),
      ...envCredentialNames(env),
    ]);
    for (const provider of this.providers()) {
      names.add(`${provider.id.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_API_KEY`);
      for (const field of provider.settings?.fields ?? []) {
        if (field.envVar) names.add(field.envVar);
      }
    }
    return [...names];
  }

  /**
   * @description Whether a provider id is registered
   * @param {string} providerId - the provider id.
   * @return {boolean} true when the provider exists in the catalog.
   * @method
   */
  hasProvider(providerId: string): boolean {
    return this.providersById.has((providerId ?? "").trim());
  }

  /**
   * @description Read one public provider descriptor
   * @param {string} providerId - the provider id.
   * @return {LlmProviderDescriptor | undefined} the descriptor, if registered.
   * @method
   */
  providerDescriptor(providerId: string): LlmProviderDescriptor | undefined {
    this.refreshCustomProvider();
    const entry = this.providersById.get((providerId ?? "").trim());
    return entry
      ? publicDescriptor(entry, this.providerOverrides.get(entry.id))
      : undefined;
  }

  /**
   * @description List the models available for all providers or one provider
   * @summary Refreshes the built-in `custom` catalogue from configuration
   * before reading the registered model lists.
   * @param {string} [providerId] - restrict the list to one provider id.
   * @return {string[]} the model identifiers.
   */
  models(providerId?: string): string[] {
    this.refreshCustomProvider();
    if (providerId) {
      return [...(this.providersById.get(providerId)?.models ?? [])];
    }
    return [
      ...new Set(
        [...this.providersById.values()].flatMap((entry) => entry.models)
      ),
    ];
  }

  /**
   * @description Configure the default model selection used by new agents
   * @summary An explicit selection is validated against the registered
   * providers and their declared model lists. Passing an empty selection clears
   * the default, restoring the provider's own default model. This is metadata
   * only; switching the active provider still goes through
   * {@link LlmSelector.selectProvider}.
   * @param {Object} [selection] - optional provider and/or model.
   * @return {void}
   * @throws {HarnessError} named `ConfigurationError` when the selection is invalid.
   * @method
   */
  setDefaultSelection(selection?: {
    provider?: string;
    model?: string;
  }): void {
    this.refreshCustomProvider();
    const provider = (selection?.provider ?? "").trim();
    const model = (selection?.model ?? "").trim();
    if (!provider && !model) {
      this.defaultSelection = undefined;
      return;
    }
    const providerId =
      provider || (this.ready ? this.config.provider : resolveConfiguredLlmProvider());
    const registered = this.providersById.get(providerId);
    if (!registered) {
      throw new HarnessError(
        `Unknown LLM provider "${providerId}" for the default model; available providers: ${this.providers()
          .map((entry) => entry.id)
          .join(", ")}`,
        "ConfigurationError",
        400
      );
    }
    const override = this.providerOverrides.get(providerId);
    const modelId =
      model ||
      override?.defaultModel ||
      registered.defaultModel ||
      registered.models[0] ||
      "";
    if (!modelId) {
      throw new HarnessError(
        `The default model for provider "${providerId}" is empty`,
        "ConfigurationError",
        400
      );
    }
    const problem = this.defaultSelectionProblem(providerId, modelId);
    if (problem) {
      throw new HarnessError(
        `Invalid default model selection: ${problem}`,
        "ConfigurationError",
        400
      );
    }
    this.defaultSelection = { provider: providerId, model: modelId };
  }

  /**
   * @description The configured default selection
   * @return {Object | undefined} a detached provider/model pair, if configured.
   * @method
   */
  get defaultSelectionSnapshot():
    | { provider: string; model: string }
    | undefined {
    return this.defaultSelection ? { ...this.defaultSelection } : undefined;
  }

  /**
   * @description Install the persisted default-selection store
   * @summary The providers plugin supplies a model-backed store so boot can
   * load the saved default and explicit writes can survive restart. Passing
   * `undefined` detaches persistence.
   * @param {LlmDefaultSelectionStore} [store] - the store to install.
   * @return {void}
   * @method
   */
  setDefaultSelectionStore(store?: LlmDefaultSelectionStore): void {
    this.defaultSelectionStore = store;
  }

  /**
   * @description Load and validate the persisted default selection
   * @summary Called after every provider is registered so a persisted default
   * that names a user-managed provider resolves correctly. An invalid or
   * missing stored selection leaves the default unset.
   * @return {Promise<Object>} the
   * applied selection, or `undefined` when no valid default is set.
   * @method
   */
  async loadDefaultSelection(): Promise<
    { provider: string; model: string } | undefined
  > {
    const store = this.defaultSelectionStore;
    if (!store) return this.defaultSelectionSnapshot;
    const stored = await store.load();
    if (!stored || !stored.provider || !stored.model) {
      return this.defaultSelectionSnapshot;
    }
    try {
      this.setDefaultSelection(stored);
    } catch {
      this.defaultSelection = undefined;
    }
    return this.defaultSelectionSnapshot;
  }

  /**
   * @description Apply a default selection and persist it
   * @summary Validates the selection exactly like
   * {@link LlmSelector.setDefaultSelection}, then saves the normalized result
   * through the installed store before resolving.
   * @param {Object} [selection] - provider and/or
   * model to persist; omitted clears the default.
   * @return {Promise<Object>} the
   * persisted selection, or `undefined` when cleared.
   * @method
   */
  async applyDefaultSelection(selection?: {
    provider?: string;
    model?: string;
  }): Promise<{ provider: string; model: string } | undefined> {
    this.setDefaultSelection(selection);
    const snapshot = this.defaultSelectionSnapshot;
    await this.defaultSelectionStore?.save(snapshot);
    return snapshot;
  }

  /**
   * @description Resolve a selection against the registered provider catalog
   * @summary Tries the requested selection, then the configured default, then
   * the active provider's default. An unknown provider or an undeclared model is
   * skipped instead of silently booting an unusable provider.
   * @param {Object} [requested] - an explicit provider/model request.
   * @return {Object} the resolved provider, model, and the winning layer.
   * @method
   */
  resolveSelection(requested?: {
    provider?: string;
    model?: string;
  }): { provider: string; model: string; source: "explicit" | "default" | "provider-default" } {
    this.refreshCustomProvider();
    const configuredProvider = this.ready
      ? this.config.provider
      : resolveConfiguredLlmProvider();
    const activeProvider = this.ready ? this.config.provider : undefined;
    const activeModel = this.ready
      ? (this.config.model ?? this.client.modelName ?? "").trim()
      : "";
    const attempts: Array<{
      provider?: string;
      model?: string;
      source: "explicit" | "default";
    }> = [];
    if (requested && (requested.provider || requested.model)) {
      attempts.push({ ...requested, source: "explicit" });
    }
    attempts.push(
      this.defaultSelection
        ? { ...this.defaultSelection, source: "default" }
        : { source: "default" }
    );
    for (const attempt of attempts) {
      const provider = (attempt.provider ?? configuredProvider).trim();
      if (!provider) continue;
      const registered = this.providersById.get(provider);
      if (!registered) continue;
      const useActiveModel =
        !attempt.model && activeModel.length > 0 && provider === activeProvider;
      const model = (
        attempt.model ??
        (useActiveModel ? activeModel : undefined) ??
        this.providerOverrides.get(provider)?.defaultModel ??
        registered.defaultModel ??
        registered.models[0] ??
        ""
      ).trim();
      if (!model) continue;
      const matchesActiveModel =
        activeModel.length > 0 &&
        provider === activeProvider &&
        model === activeModel;
      if (
        !useActiveModel &&
        !matchesActiveModel &&
        this.defaultSelectionProblem(provider, model)
      ) {
        continue;
      }
      return { provider, model, source: attempt.source };
    }
    const registered = this.providersById.get(configuredProvider);
    const fallbackActiveModel =
      configuredProvider === activeProvider ? activeModel : "";
    return {
      provider: configuredProvider,
      model:
        fallbackActiveModel ||
        this.providerOverrides.get(configuredProvider)?.defaultModel ||
        registered?.defaultModel ||
        registered?.models[0] ||
        "",
      source: "provider-default",
    };
  }

  /**
   * @description Validate a provider/model pair against the provider catalog
   * @param {string} provider - the provider id.
   * @param {string} model - the model id.
   * @return {string | undefined} the rejection reason, or undefined when valid.
   * @method
   */
  defaultSelectionProblem(provider: string, model: string): string | undefined {
    this.refreshCustomProvider();
    const registered = this.providersById.get(provider);
    if (!registered) {
      return `unknown LLM provider "${provider}"`;
    }
    if (
      Array.isArray(registered.models) &&
      registered.models.length > 0 &&
      !registered.models.includes(model)
    ) {
      return `model "${model}" is not offered by provider "${provider}"`;
    }
    return undefined;
  }

  /**
   * @description Select, configure, and boot the configured LLM provider
   * @summary Prefers an explicit `LlmServiceConfig` found in the contextual
   * arguments, otherwise reads the environment provider. The chosen provider
   * service is booted before being returned as the client. An unknown provider
   * id with a configured base URL falls back to
   * {@link OpenAiCompatibleLlmService}; without one it keeps the fatal
   * "no service implementation" error.
   * @param {...ContextualArgs} args - contextual arguments that may carry an explicit config.
   * @return {Promise<Object>} resolves to `{ config, client }` with the resolved
   * configuration and the booted provider service.
   * @method
   */
  async initialize(
    ...args: ContextualArgs<any>
  ): Promise<{ config: LlmServiceConfig; client: BaseLlmService }> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    const explicit = findLlmConfig(args);
    const provider: LlmProvider =
      explicit?.provider ?? resolveConfiguredLlmProvider();
    this.refreshCustomProvider();
    const registered = this.providersById.get(provider);
    const config = this.applyProviderOverride(
      provider,
      registered,
      {
        ...resolveLlmConfig(provider, explicit),
        provider,
      },
      explicit
    );
    if (!config.baseUrl) {
      config.baseUrl = registered?.baseUrl ?? "";
    }
    if (!config.model) {
      config.model =
        registered?.defaultModel ?? registered?.models?.[0] ?? "";
    }
    const service = this.createProviderService(
      provider,
      registered,
      log,
      config.baseUrl
    );
    await service.boot(config);
    log.info(`Selected ${provider} LLM provider`, {
      model: config.model,
      responses: config.responses?.length ?? 0,
    });
    return { config, client: service };
  }

  /**
   * @description Whether a runtime override (an address or a key) applies to a provider
   * @param {string} providerId - the provider id.
   * @return {boolean} true when an override is set.
   * @method
   */
  hasOverride(providerId: string): boolean {
    return this.providerOverrides.has(providerId);
  }

  /**
   * @description Whether a provider has a key or an address of its own
   * @summary True with a saved override, a key or an address from the
   * environment or the booted configuration, or a contributed provider that
   * needs no key. A built-in default address alone does not count. `mock` needs
   * neither, so it counts only when it was chosen.
   * @param {string} providerId - the provider id.
   * @return {boolean} true when the provider can be used.
   * @method
   */
  isConfigured(providerId: string): boolean {
    this.refreshCustomProvider();
    const entry = this.providersById.get((providerId ?? "").trim());
    if (!entry) return false;
    const override = this.providerOverrides.get(entry.id);
    if (override?.baseUrl || override?.apiKeyReference) return true;
    const active =
      this.ready && this.config.provider === entry.id ? this.config : undefined;
    if (entry.id === "mock") {
      return (
        !!active ||
        resolveConfiguredLlmProvider() === "mock" ||
        this.defaultSelection?.provider === "mock"
      );
    }
    const env = resolveLlmConfig(entry.id);
    if (entry.id === "custom") return !!(active?.baseUrl || env.baseUrl);
    const own = (url?: string): boolean =>
      !!url && url !== DEFAULT_LLM_BASE_URLS[entry.id];
    if (active?.apiKey || active?.responses?.length || env.apiKey) return true;
    if (own(env.baseUrl) || (!entry.create && own(active?.baseUrl))) return true;
    const needsKey = entry.settings?.fields.some(
      (field) => field.type === "secret" && field.required
    );
    return (
      !entry.create &&
      entry.id !== "deepseek" &&
      !needsKey &&
      !!(entry.baseUrl || entry.service)
    );
  }

  /**
   * @description The providers a user can run a turn on
   * @return {LlmProviderDescriptor[]} {@link LlmSelector.providers} without the
   * ones that have no key and no address.
   * @method
   */
  configuredProviders(): LlmProviderDescriptor[] {
    return this.providers().filter((provider) => this.isConfigured(provider.id));
  }

  /**
   * @description The client that serves one turn on a given provider
   * @summary Returns the active client for the active provider when no override
   * applies to it. Otherwise a separate service is booted with that provider's own
   * address and key, so one session choosing it never switches the others.
   * @param {string} providerId - the provider of the turn.
   * @param {string} model - the model of the turn.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<BaseLlmService>} the booted provider service.
   * @throws {LlmServiceError} when the provider is unknown.
   * @method
   */
  async clientFor(
    providerId: string,
    model: string,
    ...args: MaybeContextualArg<any>
  ): Promise<BaseLlmService> {
    if (providerId === this.config.provider && !this.hasOverride(providerId)) {
      return this.client;
    }
    const { log } = (await this.logCtx(args, "clientFor", true)).for(
      this.clientFor
    );
    this.refreshCustomProvider();
    const registered = this.providersById.get(providerId);
    if (!registered) {
      throw new LlmServiceError(`Unknown LLM provider "${providerId}"`);
    }
    const explicit = { provider: providerId, model } as LlmServiceConfig;
    const config = this.applyProviderOverride(
      providerId,
      registered,
      { ...resolveLlmConfig(providerId, explicit), provider: providerId },
      explicit
    );
    // A saved address wins, then the operator's own (a proxy of the key), then
    // the provider's: never the built-in default over either.
    const chosen =
      this.providerOverrides.get(providerId)?.baseUrl ||
      (config.baseUrl !== DEFAULT_LLM_BASE_URLS[providerId] && config.baseUrl);
    config.baseUrl = chosen || registered.baseUrl || config.baseUrl;
    const service = this.createProviderService(
      providerId,
      registered,
      log,
      config.baseUrl
    );
    await service.boot(config);
    return service;
  }

  /**
   * @description Switch the active provider and model at runtime
   * @summary Shuts the current provider down, boots the requested provider with
   * the optional model/configuration override, and returns its public
   * descriptor. Throws when the provider is unknown or contributed without a
   * service implementation.
   * @param {string} providerId - the provider to activate.
   * @param {Partial<LlmServiceConfig>} [options] - config/model overrides.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<LlmProviderDescriptor>} the activated provider descriptor.
   */
  async selectProvider(
    providerId: string,
    options: Partial<LlmServiceConfig> = {},
    ...args: MaybeContextualArg<any>
  ): Promise<LlmProviderDescriptor> {
    const { log } = (await this.logCtx(args, "selectProvider", true)).for(
      this.selectProvider
    );
    this.refreshCustomProvider();
    const registered = this.providersById.get(providerId);
    if (!registered) {
      throw new LlmServiceError(
        `Unknown LLM provider "${providerId}"; available providers: ${this.providers()
          .map((entry) => entry.id)
          .join(", ")}`
      );
    }
    if (this.ready) {
      try {
        await this.shutdown(...args);
      } catch (error) {
        log.warn(
          `Failed to shut down the previous LLM provider: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    const explicit = {
      provider: providerId,
      ...options,
    } as LlmServiceConfig;
    const config: LlmServiceConfig = this.applyProviderOverride(
      providerId,
      registered,
      {
        ...resolveLlmConfig(providerId, explicit),
        provider: providerId,
      },
      explicit
    );
    if (!config.baseUrl) config.baseUrl = registered.baseUrl ?? "";
    if (!config.model) {
      config.model =
        options.model ??
        this.providerOverrides.get(providerId)?.defaultModel ??
        registered.defaultModel ??
        registered.models[0] ??
        "";
    }
    await this.boot(config, ...args);
    log.info(`Switched LLM provider`, {
      provider: providerId,
      model: config.model,
    });
    return publicDescriptor(
      registered,
      this.providerOverrides.get(providerId)
    );
  }

  private applyProviderOverride(
    providerId: string,
    registered: RegisteredProvider | undefined,
    config: LlmServiceConfig,
    explicit?: Partial<LlmServiceConfig>
  ): LlmServiceConfig {
    const override = this.providerOverrides.get(providerId);
    if (!override) return config;
    const next: LlmServiceConfig = { ...config };
    if (override.baseUrl && !explicit?.baseUrl) {
      next.baseUrl = override.baseUrl;
    }
    if (override.apiKeyReference && !explicit?.apiKey) {
      next.apiKey = override.apiKeyReference;
      next.credentialProvider =
        override.credentialProvider ?? providerId;
    } else if (
      !explicit?.apiKey &&
      override.baseUrl &&
      override.baseUrl !== DEFAULT_LLM_BASE_URLS[providerId] &&
      override.baseUrl !== resolveLlmConfig(providerId).baseUrl
    ) {
      // Neither the vendor's nor the operator's address: no environment key.
      delete next.apiKey;
      next.noEnvironmentKey = true;
    }
    if (override.defaultModel && !explicit?.model) {
      next.model = override.defaultModel;
    }
    if (!next.baseUrl && registered?.baseUrl) {
      next.baseUrl = registered.baseUrl;
    }
    return next;
  }

  /**
   * @description Instantiate the service that backs a provider id
   * @summary Registered services and built-in providers win first. A
   * descriptor-only registration and an unknown provider id with a configured
   * base URL both use {@link OpenAiCompatibleLlmService}: a route is a key, an
   * endpoint, and a protocol, not a closed provider-name list. An unknown id
   * without a base URL has no route and fails the boot.
   * @param {LlmProvider} provider - the provider id being booted.
   * @param {RegisteredProvider | undefined} registered - the registered entry, if any.
   * @param {Object} log - logger exposing `warn`.
   * @param {string} [baseUrl] - the resolved provider base URL.
   * @return {BaseLlmService} the provider service instance.
   * @throws {LlmServiceError} when no service or route can serve the provider id.
   * @method
   */
  private createProviderService(
    provider: LlmProvider,
    registered: RegisteredProvider | undefined,
    log: { warn: (message: string) => void },
    baseUrl?: string
  ): BaseLlmService {
    if (registered?.service) {
      return new registered.service();
    }
    if (registered?.create) {
      return registered.create();
    }
    if (provider === "mock") return new MockLlmService();
    if (provider === "deepseek") return new DeepSeekLlmService();
    if (registered) {
      // User-managed providers register descriptor-only; the generic service
      // consumes the provider id, base URL, model, and credential reference
      // from the resolved config.
      return new OpenAiCompatibleLlmService();
    }
    if (baseUrl && baseUrl.trim().length) {
      log.warn(
        `LLM provider "${provider}" is not registered; using the OpenAI-compatible service with the configured base URL`
      );
      return new OpenAiCompatibleLlmService();
    }
    log.warn(
      `LLM provider "${provider}" has no service implementation; available providers: ${this.providers()
        .map((entry) => entry.id)
        .join(", ")}`
    );
    throw new LlmServiceError(
      `LLM provider "${provider}" has no service implementation`
    );
  }

  /**
   * @description Provider selected at boot
   * @return {LlmProvider} the active provider identifier.
   * @throws {InternalError} when the selector has not been booted.
   */
  get provider(): LlmProvider {
    return this.config.provider;
  }

  /**
   * @description Booted provider service backing this selector
   * @return {BaseLlmService} the active provider service.
   * @throws {InternalError} when the selector has not been booted.
   */
  get providerService(): BaseLlmService {
    return this.client;
  }

  /**
   * @description Model name reported by the active provider
   * @return {string} the configured model identifier.
   * @throws {InternalError} when the selector has not been booted.
   */
  get modelName(): string {
    if (
      this.defaultSelection &&
      this.ready &&
      this.defaultSelection.provider === this.config.provider
    ) {
      return this.defaultSelection.model;
    }
    return this.client.modelName;
  }

  /**
   * @description Whether both the provider client and configuration are bound
   * @return {boolean} true when the selector can stream without booting.
   */
  get ready(): boolean {
    return !!this._client && !!this._config;
  }

  /**
   * @description Boot the selector when it is not already ready
   * @summary No-op when {@link LlmSelector.ready} is true; otherwise awaits the
   * service boot, which selects and boots the provider.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   * @method
   */
  async ensureReady(...args: MaybeContextualArg<any>): Promise<void> {
    if (this.ready) return;
    await this.boot(...args);
  }

  /**
   * @description Stream a completion through the selected provider
   * @summary Logs the delegation and forwards the request, chunk callback, and
   * contextual arguments unchanged to the provider service.
   * @param {LlmRequest} request - the completion request.
   * @param {LlmChunkHandler} onChunk - callback invoked for each stream chunk.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<LlmResponse>} the finalized provider response.
   * @throws {InternalError} when the selector has not been booted.
   * @throws {LlmServiceError} when the provider rejects or fails the stream.
   * @method
   */
  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmResponse> {
    const { log } = (await this.logCtx(args, "stream", true)).for(
      this.stream
    );
    log.debug(`Delegating completion to the ${this.provider} provider`, {
      model: this.modelName,
    });
    return this.client.stream(request, onChunk, ...args);
  }

  /**
   * @description Shut down the selected provider and this service
   * @summary Closes the provider service when one is bound, then performs the
   * base shutdown that clears the client and configuration.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   * @method
   */
  override async shutdown(...args: MaybeContextualArg<any>): Promise<void> {
    if (this._client) {
      await this.client.shutdown(...args);
    }
    await super.shutdown(...args);
  }
}
