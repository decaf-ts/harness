import "reflect-metadata";
import {
  ClientBasedService,
  service,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  BaseLlmService,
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
import { HarnessError, LlmServiceError } from "../errors";
import {
  LLM_PROVIDER_CONTRIBUTION_KIND,
  type LlmProviderContribution,
  type LlmProviderDescriptor,
  type LlmProviderServiceConstructor,
} from "./decorators";

interface RegisteredProvider extends LlmProviderDescriptor {
  service?: LlmProviderServiceConstructor;
  create?: () => BaseLlmService;
}

function builtinProviders(): RegisteredProvider[] {
  return [
    {
      id: "deepseek",
      label: "DeepSeek",
      models: [DEFAULT_LLM_MODELS.deepseek],
      defaultModel: DEFAULT_LLM_MODELS.deepseek,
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
  ];
}

function publicDescriptor(entry: RegisteredProvider): LlmProviderDescriptor {
  return {
    id: entry.id,
    models: [...entry.models],
    ...(entry.label ? { label: entry.label } : {}),
    ...(entry.defaultModel ? { defaultModel: entry.defaultModel } : {}),
    ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}),
    ...(typeof entry.order === "number" ? { order: entry.order } : {}),
    ...(entry.pluginId ? { pluginId: entry.pluginId } : {}),
    ...(entry.settings ? { settings: entry.settings } : {}),
  };
}

function orderedProviders(
  entries: Iterable<RegisteredProvider>
): LlmProviderDescriptor[] {
  return [...entries]
    .sort((left, right) => {
      const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return left.id.localeCompare(right.id);
    })
    .map(publicDescriptor);
}


/**
 * @description LLM provider selector and delegation service
 * @summary Decaf service `harness-llm`. At boot it resolves the provider from
 * explicit configuration or `harness.llm.provider`, instantiates the matching
 * {@link MockLlmService} or {@link DeepSeekLlmService}, boots it, and keeps it
 * as its client. Streaming and model selection then delegate to that provider.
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
  private defaultSelection?: { provider: string; model: string };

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
    const previous = this.providersById.get(id);
    const entry: RegisteredProvider = {
      id,
      models: [...new Set(models)],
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
    this.providersById.set(id, entry);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.providersById.get(id) !== entry) return;
      if (previous) this.providersById.set(id, previous);
      else this.providersById.delete(id);
    };
  }

  /**
   * @description List selectable providers and their models
   * @summary Built-in `deepseek` and `mock` are always present; contributed
   * providers are added by plugin activation and removed on unload.
   * @return {LlmProviderDescriptor[]} the available provider descriptors.
   */
  providers(): LlmProviderDescriptor[] {
    return orderedProviders(this.providersById.values());
  }

  /**
   * @description List the models available for all providers or one provider
   * @param {string} [providerId] - restrict the list to one provider id.
   * @return {string[]} the model identifiers.
   */
  models(providerId?: string): string[] {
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
    const modelId =
      model || registered.defaultModel || registered.models[0] || "";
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
    const configuredProvider = this.ready
      ? this.config.provider
      : resolveConfiguredLlmProvider();
    const attempts: Array<{
      provider?: string;
      model?: string;
      source: "explicit" | "default";
    }> = [
      { ...requested, source: "explicit" },
      { ...this.defaultSelection, source: "default" },
    ];
    for (const attempt of attempts) {
      const provider = (
        attempt.provider ??
        this.defaultSelection?.provider ??
        configuredProvider
      ).trim();
      if (!provider) continue;
      const registered = this.providersById.get(provider);
      if (!registered) continue;
      const model = (
        attempt.model ??
        registered.defaultModel ??
        registered.models[0] ??
        ""
      ).trim();
      if (!model) continue;
      if (this.defaultSelectionProblem(provider, model)) continue;
      return { provider, model, source: attempt.source };
    }
    const registered = this.providersById.get(configuredProvider);
    return {
      provider: configuredProvider,
      model: registered?.defaultModel ?? registered?.models[0] ?? "",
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
   * service is booted before being returned as the client.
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
    const registered = this.providersById.get(provider);
    const config = {
      ...resolveLlmConfig(provider, explicit),
      provider,
    };
    if (!config.baseUrl) {
      config.baseUrl = registered?.baseUrl ?? "";
    }
    if (!config.model) {
      config.model =
        registered?.defaultModel ?? registered?.models?.[0] ?? "";
    }
    const service = this.createProviderService(provider, registered, log);
    await service.boot(config);
    log.info(`Selected ${provider} LLM provider`, {
      model: config.model,
      responses: config.responses?.length ?? 0,
    });
    return { config, client: service };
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
    const config: LlmServiceConfig = {
      ...resolveLlmConfig(providerId, {
        provider: providerId,
        ...options,
      } as LlmServiceConfig),
      provider: providerId,
    };
    if (!config.baseUrl) config.baseUrl = registered.baseUrl ?? "";
    if (!config.model) {
      config.model =
        options.model ??
        registered.defaultModel ??
        registered.models[0] ??
        "";
    }
    await this.boot(config, ...args);
    log.info(`Switched LLM provider`, {
      provider: providerId,
      model: config.model,
    });
    return publicDescriptor(registered);
  }

  private createProviderService(
    provider: LlmProvider,
    registered: RegisteredProvider | undefined,
    log: { warn: (message: string) => void }
  ): BaseLlmService {
    if (registered?.service) {
      return new registered.service();
    }
    if (registered?.create) {
      return registered.create();
    }
    if (provider === "mock") return new MockLlmService();
    if (provider === "deepseek") return new DeepSeekLlmService();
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
