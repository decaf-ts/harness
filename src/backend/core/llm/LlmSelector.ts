import "reflect-metadata";
import {
  ClientBasedService,
  service,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { BaseLlmService } from "./LlmService";
import { MOCK_LLM_BASE_URL, MOCK_LLM_MODEL } from "./constants";
import { findLlmConfig, resolveConfiguredLlmProvider, resolveLlmConfig, sameAddress } from "./config";
import { type LlmChunkHandler, type LlmProvider } from "./types";
import { type LlmClient, type LlmRequest, type LlmResponse, type LlmServiceConfig } from "./interfaces";
import { MockLlmService } from "./MockLlmService";
import { HarnessError, LlmServiceError } from "../../../shared/errors";
import { REASONING_EFFORTS } from "../../../shared/llm/models";
import { containsCredentialReference } from "../credentials";
import { withHarnessContext } from "../context";
import { envCredentialNames } from "../credentials/secretStore";
import {
  LLM_PROVIDER_CONTRIBUTION_KIND,
  type LlmModelSettings,
  type LlmProviderContribution,
  type LlmProviderDescriptor,
  type LlmProviderServiceConstructor,
} from "../../../shared/llm/decorators";

interface RegisteredProvider extends LlmProviderDescriptor {
  service?: LlmProviderServiceConstructor;
  /** Context window of a model on this provider, by model id. */
  contextWindows?: Record<string, number>;
  /** Levels, parameters, output limit and vision of its models, by model id. */
  modelSettings?: Record<string, LlmModelSettings>;
  /** `mock` and `custom`: always known, never removable, listed only when chosen. */
  builtin?: boolean;
}

/** Adapter id that serves every provider without an adapter of its own. */
export const ANY_PROVIDER_ADAPTER = "*";

/** Package that owns the adapters of the user's providers. */
const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";

/**
 * Vendor-named key variables kept out of child processes. The harness never
 * reads them as a credential.
 */
const SCRUBBED_KEY_VARIABLES = ["DEEPSEEK_API_KEY", "OPENAI_API_KEY"] as const;

function originOf(address: string | undefined): string {
  try {
    return new URL(address ?? "").origin;
  } catch {
    return address ?? "";
  }
}

/**
 * @description Service bound while no adapter can serve the configured provider
 * @summary Lets the boot succeed: every turn fails with an error naming the
 * plugin that owns the adapters, and no request leaves.
 * @class UnboundLlmService
 * @category Llm
 * @extends {BaseLlmService}
 */
export class UnboundLlmService extends BaseLlmService {
  protected readonly providerId: LlmProvider = "unbound";

  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    // No key is held here: nothing is ever sent.
    return {
      ...(explicit ?? resolveLlmConfig(resolveConfiguredLlmProvider())),
      apiKey: undefined,
    };
  }

  protected createClient(config: LlmServiceConfig): LlmClient {
    return {
      provider: config.provider,
      // eslint-disable-next-line require-yield
      async *stream(): AsyncGenerator<string> {
        throw new LlmServiceError(
          `The AI provider "${config.provider}" cannot run: enable the plugin ${PROVIDERS_PLUGIN} and add the provider in Settings, AI providers, or set HARNESS__LLM__BASE_URL`
        );
      },
    };
  }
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
  return [
    {
      id: "mock",
      label: "Mock",
      models: [MOCK_LLM_MODEL],
      defaultModel: MOCK_LLM_MODEL,
      baseUrl: MOCK_LLM_BASE_URL,
      order: 1,
      builtin: true,
    },
    {
      id: "custom",
      label: "Custom",
      models: [],
      order: 2,
      builtin: true,
    },
  ];
}

/** Whether the models of a provider bring their own reasoning levels, which replace the table. */
function hasOwnLevels(entry: RegisteredProvider): boolean {
  return Object.values(entry.modelSettings ?? {}).some(
    (settings) => settings.efforts?.length
  );
}

function publicDescriptor(
  entry: RegisteredProvider,
  override?: LlmProviderOverride
): LlmProviderDescriptor {
  const baseUrl = override?.baseUrl ?? entry.baseUrl;
  const defaultModel = override?.defaultModel ?? entry.defaultModel;
  const efforts = hasOwnLevels(entry) ? undefined : REASONING_EFFORTS[entry.id];
  const capabilities = entry.models.flatMap((model) => {
    const { efforts: levels, vision } = entry.modelSettings?.[model] ?? {};
    const contextWindow = entry.contextWindows?.[model];
    const declared = {
      ...(levels?.length ? { efforts: [...levels] } : {}),
      ...(vision !== undefined ? { vision } : {}),
      ...(contextWindow !== undefined ? { contextWindow } : {}),
    };
    return Object.keys(declared).length ? [[model, declared]] : [];
  });
  return {
    id: entry.id,
    models: [...entry.models],
    ...(efforts ? { efforts: [...efforts] } : {}),
    ...(capabilities.length
      ? { modelCapabilities: Object.fromEntries(capabilities) }
      : {}),
    ...(entry.fastModels ? { fastModels: [...entry.fastModels] } : {}),
    ...(entry.label ? { label: entry.label } : {}),
    ...(defaultModel ? { defaultModel } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(typeof entry.order === "number" ? { order: entry.order } : {}),
    ...(entry.pluginId ? { pluginId: entry.pluginId } : {}),
    ...(entry.ownTools === true ? { ownTools: true } : {}),
    ...(entry.hostTools === true ? { hostTools: true } : {}),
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
 * explicit configuration or `harness.llm.provider`, instantiates the service of
 * a contribution, {@link MockLlmService}, or the adapter a plugin registered
 * with {@link LlmSelector.registerAdapter}, boots it, and keeps it as its client.
 * Without any of them it binds {@link UnboundLlmService}, so the boot succeeds
 * and {@link LlmSelector.rebind} binds the provider once its adapter arrives.
 * Streaming and model selection then delegate to that provider.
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
  private readonly adapters = new Map<string, LlmProviderServiceConstructor>();
  /** Address of each stored provider, on or off, as the plugin that stores them says. */
  private readonly storedAddresses = new Map<string, string>();
  /** Explicit configuration of the boot; `undefined` means the environment. */
  private bootConfig?: LlmServiceConfig;
  /** Configurations made by {@link LlmSelector.selectProvider}, which are not the boot's. */
  private readonly selected = new WeakSet<object>();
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
   * @description Register the service that serves a provider id, without listing it
   * @summary The adapter runs a registered provider, or the one configured with a
   * base URL, when no contribution brings its own service. `"*"` serves every id
   * without an adapter of its own. Nothing is added to
   * {@link LlmSelector.providers}. When the adapter that is in use is disposed the
   * selector goes back to the boot configuration, unbound.
   * @param {string} providerId - the provider id, or `"*"`.
   * @param {LlmProviderServiceConstructor} adapter - constructor of a `BaseLlmService`.
   * @return {function(): void} an idempotent disposer.
   * @throws {LlmServiceError} when the id is empty or the adapter is not a constructor.
   * @method
   */
  registerAdapter(
    providerId: string,
    adapter: LlmProviderServiceConstructor
  ): () => void {
    const id = (providerId ?? "").trim();
    if (!id || typeof adapter !== "function") {
      throw new LlmServiceError(
        "An LLM adapter requires a provider id and a service constructor"
      );
    }
    const previous = this.adapters.get(id);
    this.adapters.set(id, adapter);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.adapters.get(id) === adapter) {
        if (previous) this.adapters.set(id, previous);
        else this.adapters.delete(id);
      }
      if (this._client instanceof adapter) this.unbind();
    };
  }

  /**
   * @description Bind the boot provider when it has none bound
   * @summary Called after a plugin registered its adapters. A selector that
   * already has a provider, or that was never booted, is left as it is.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   * @method
   */
  async rebind(...args: MaybeContextualArg<any>): Promise<void> {
    if (!this.ready || this.bound) return;
    const { config, client } = await this.initialize(
      ...([...(this.bootConfig ? [this.bootConfig] : []), ...args] as any)
    );
    this._config = config;
    this._client = client;
  }

  /**
   * @description Whether a provider that can run a turn is bound
   * @return {boolean} false before the boot and while no adapter serves the provider.
   */
  get bound(): boolean {
    return this.ready && !(this._client instanceof UnboundLlmService);
  }

  private unbind(): void {
    const provider =
      this.bootConfig?.provider ?? resolveConfiguredLlmProvider();
    const config = this.configFor(provider, this.bootConfig);
    const service = new UnboundLlmService();
    this._config = config;
    this._client = service;
    // The service has nothing to connect to; booting only gives it its config.
    void service.boot(config);
  }

  /**
   * @description Say where a stored provider is, or that it is gone
   * @summary A stored provider at the address of the environment one replaces it, turned on or
   * off: the environment provider is then not listed, and a selection that names it reads as the
   * stored one (see {@link LlmSelector.replacedSelection}).
   * @param {string} providerId - the stored provider.
   * @param {string} [baseUrl] - its address; none forgets it.
   * @return {void}
   * @method
   */
  setStoredAddress(providerId: string, baseUrl?: string): void {
    if (baseUrl) this.storedAddresses.set(providerId, baseUrl);
    else this.storedAddresses.delete(providerId);
  }

  /**
   * @description A selection as it reads today
   * @summary One that names a replaced environment provider reads as the stored provider at its
   * address, with the same model when that one offers it, else its first. With that stored
   * provider off, or for any other selection, it is returned as it is. Nothing is stored.
   * @param {Object} selection - the `{ provider, model }` named.
   * @return {Object} the `{ provider, model }` to use.
   * @method
   */
  replacedSelection<T extends { provider?: string; model?: string }>(
    selection: T
  ): T {
    const entry = this.replacements(selection.provider)
      .map((id) => this.providersById.get(id))
      .find(Boolean);
    if (!entry) return selection;
    const model =
      selection.model && entry.models.includes(selection.model)
        ? selection.model
        : entry.defaultModel ?? entry.models[0];
    return { ...selection, provider: entry.id, model };
  }

  /** The stored providers that replace this one: none unless it is the environment's. */
  private replacements(providerId?: string): string[] {
    const id = (providerId ?? "").trim();
    if (!this.storedAddresses.size || id !== resolveConfiguredLlmProvider()) return [];
    // A contribution under the same id is that provider, not the environment's.
    const registered = this.providersById.get(id);
    if (registered && !registered.builtin) return [];
    const { baseUrl } = resolveLlmConfig(id);
    if (!baseUrl) return [];
    const plain = (value: string): string => {
      try {
        return new URL(value).href;
      } catch {
        return value;
      }
    };
    return [...this.storedAddresses]
      .filter(([, address]) => sameAddress(plain(address), plain(baseUrl)))
      .map(([stored]) => stored);
  }

  /**
   * @description The entry of a provider: a registered one, or the one the environment configures
   * @summary The environment names a provider with `HARNESS__LLM__PROVIDER`,
   * `HARNESS__LLM__BASE_URL` and `HARNESS__LLM__MODEL`; it needs all of them.
   */
  private entryOf(providerId: string): RegisteredProvider | undefined {
    const id = (providerId ?? "").trim();
    if (this.replacements(id).length) return undefined;
    return (
      this.providersById.get(id) ??
      this.entries().find((entry) => entry.id === id)
    );
  }

  private entries(): RegisteredProvider[] {
    this.refreshCustomProvider();
    const id = resolveConfiguredLlmProvider();
    const replaced = this.replacements(id).length > 0;
    const entries = [...this.providersById.values()].filter(
      (entry) => !replaced || entry.id !== id
    );
    if (replaced || this.providersById.has(id)) return entries;
    const { baseUrl, model } = resolveLlmConfig(id);
    if (!baseUrl || !model) return entries;
    return [
      ...entries,
      { id, label: id, models: [model], defaultModel: model, baseUrl, order: 3 },
    ];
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
   * @summary Built-in `custom` and `mock` providers cannot be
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
    if (current.builtin) {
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
   * boot. `baseUrl` must be an http or https URL and `apiKeyReference` must be a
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
    if (!this.entryOf(id)) {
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
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new LlmServiceError("Provider base URLs must use http or https");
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
      ...(contribution.contextWindows
        ? { contextWindows: { ...contribution.contextWindows } }
        : {}),
      ...(contribution.modelSettings
        ? { modelSettings: { ...contribution.modelSettings } }
        : {}),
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
      ...(contribution.ownTools === true ? { ownTools: true } : {}),
      ...(contribution.hostTools === true ? { hostTools: true } : {}),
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
    if (!entry?.builtin) return;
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
   * @summary Built-in `custom` and `mock` are always present, and so is the
   * provider the environment fully configures;
   * contributed providers are added by plugin activation and removed on unload.
   * The built-in `custom` catalogue is refreshed from configuration before the
   * list is built, and the active provider descriptor carries `active: true`
   * while every other descriptor omits it.
   * @return {LlmProviderDescriptor[]} the available provider descriptors.
   */
  providers(): LlmProviderDescriptor[] {
    const activeProvider = this.ready
      ? this.config.provider
      : resolveConfiguredLlmProvider();
    return orderedProviders(
      this.entries(),
      this.providerOverrides
    ).map((descriptor) =>
      descriptor.id === activeProvider
        ? { ...descriptor, active: true }
        : descriptor
    );
  }

  /**
   * @description The environment variables the configuration names as credentials, right now
   * @summary The names in `HARNESS__PROVIDERS__ENV_CREDENTIALS`, the two vendor-named key
   * variables the harness never reads, and for each registered provider its conventional `<ID>_API_KEY` and every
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
      ...SCRUBBED_KEY_VARIABLES,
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
    return !!this.entryOf(providerId);
  }

  /**
   * @description Read one public provider descriptor
   * @param {string} providerId - the provider id.
   * @return {LlmProviderDescriptor | undefined} the descriptor, if registered.
   * @method
   */
  providerDescriptor(providerId: string): LlmProviderDescriptor | undefined {
    this.refreshCustomProvider();
    const entry = this.entryOf(providerId);
    return entry
      ? publicDescriptor(entry, this.providerOverrides.get(entry.id))
      : undefined;
  }

  /**
   * @description Context window of a model on one provider
   * @param {string} providerId - the provider id.
   * @param {string} model - the model id.
   * @return {number | undefined} the window its provider declares, in tokens.
   * @method
   */
  contextWindow(providerId: string, model: string): number | undefined {
    return this.providersById.get(providerId)?.contextWindows?.[model];
  }

  /**
   * @description Reasoning efforts one model of a provider accepts
   * @summary The levels of the model when the provider's models bring their own; else the table
   * of the provider id.
   * @param {string} providerId - the provider id.
   * @param {string} model - the model id.
   * @return {string[]} the levels, empty when it takes none.
   * @method
   */
  effortsOf(providerId: string, model: string): string[] {
    const entry = this.entryOf(providerId);
    if (!entry) return [];
    if (!hasOwnLevels(entry)) return [...(REASONING_EFFORTS[entry.id] ?? [])];
    const settings = entry.modelSettings ?? {};
    return Object.prototype.hasOwnProperty.call(settings, model)
      ? [...(settings[model].efforts ?? [])]
      : [];
  }

  /**
   * @description Whether one model of a provider advertises a fast service tier
   * @summary Source of truth for the server-side gate: a fast request is sent
   * only when the provider's descriptor lists this model in `fastModels`. An
   * unknown provider or model answers `false`.
   * @param {string} providerId - the provider id.
   * @param {string} model - the model id.
   * @return {boolean} true when the model may use the fast tier.
   * @method
   */
  supportsFast(providerId: string, model: string): boolean {
    const entry = this.entryOf(providerId);
    return !!entry?.fastModels?.includes(model);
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
    if (providerId) return [...(this.entryOf(providerId)?.models ?? [])];
    return [...new Set(this.entries().flatMap((entry) => entry.models))];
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
    // Kept as named, so that it comes back with the environment provider.
    if (this.replacements(providerId).length) {
      this.defaultSelection = { provider: providerId, model };
      return;
    }
    const registered = this.entryOf(providerId);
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
    return this.defaultSelection
      ? this.replacedSelection({ ...this.defaultSelection })
      : undefined;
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
      const asked = (attempt.provider ?? configuredProvider).trim();
      if (!asked) continue;
      const read = this.replacedSelection({
        provider: asked,
        model:
          attempt.model ??
          (asked === activeProvider ? activeModel || undefined : undefined),
      });
      const provider = read.provider;
      const named = provider === asked ? attempt.model : read.model;
      const registered = this.entryOf(provider);
      if (!registered) continue;
      const useActiveModel =
        !named && activeModel.length > 0 && provider === activeProvider;
      const model = (
        named ??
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
    const replacement = this.replacedSelection({
      provider: configuredProvider,
      model: activeModel || undefined,
    });
    if (replacement.provider !== configuredProvider) {
      return {
        provider: replacement.provider,
        model: replacement.model ?? "",
        source: "provider-default",
      };
    }
    const registered = this.entryOf(configuredProvider);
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
    const registered = this.entryOf(provider);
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
   * service is booted before being returned as the client. Without an adapter or
   * an address for it the client is an {@link UnboundLlmService}: the boot
   * succeeds and the turns fail.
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
    if (!explicit || !this.selected.has(explicit)) this.bootConfig = explicit;
    const provider: LlmProvider =
      explicit?.provider ?? resolveConfiguredLlmProvider();
    const config = this.configFor(provider, explicit);
    const client = this.createProviderService(provider, log, config.baseUrl);
    await client.boot(config);
    log.info(`Selected ${provider} LLM provider`, {
      model: config.model,
      responses: config.responses?.length ?? 0,
    });
    return { config, client };
  }

  /**
   * @description The configuration one provider runs with
   * @summary The address is settled first, because the environment key may go
   * only to the environment's own address: the explicit one, the saved one, the
   * operator's, then the one the contribution declares. A saved address never
   * receives the environment key. An explicit key wins over the saved reference.
   * @param {LlmProvider} provider - the provider id.
   * @param {Partial<LlmServiceConfig>} [explicit] - values chosen by the caller.
   * @return {LlmServiceConfig} the configuration.
   */
  private configFor(
    provider: LlmProvider,
    explicit?: Partial<LlmServiceConfig>
  ): LlmServiceConfig {
    const registered = this.entryOf(provider);
    const override = this.providerOverrides.get(provider);
    const saved = !explicit?.apiKey && override?.apiKeyReference;
    const config = resolveLlmConfig(provider, {
      ...explicit,
      baseUrl:
        explicit?.baseUrl ||
        override?.baseUrl ||
        resolveLlmConfig(provider).baseUrl ||
        registered?.baseUrl ||
        "",
      model: explicit?.model || override?.defaultModel || "",
      modelSettings: registered?.modelSettings,
      ...(override?.baseUrl ? { noEnvironmentKey: true } : {}),
      ...(override?.baseUrl && !explicit?.baseUrl && override.apiKeyReference
        ? { addressCurrent: () => this.keyStillGoesTo(provider, override.baseUrl as string) }
        : {}),
      ...(saved
        ? {
            apiKey: saved,
            credentialProvider: override.credentialProvider ?? provider,
          }
        : {}),
    });
    if (!config.model) {
      config.model = registered?.defaultModel ?? registered?.models[0] ?? "";
    }
    return config;
  }

  /**
   * Whether the saved provider still sends its key to this host. While a save moves it, the row
   * holds no key reference, and that answers no too.
   */
  private keyStillGoesTo(providerId: string, baseUrl: string): boolean {
    const override = this.providerOverrides.get(providerId);
    return !!override?.apiKeyReference && originOf(override.baseUrl) === originOf(baseUrl);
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
   * @summary True with a saved override, for the provider the environment names
   * with an address and a model, for one booted with a key, and for a contributed
   * provider that needs no key. A vendor-named key variable never counts. `mock`
   * needs neither, so it counts only when it was chosen.
   * @param {string} providerId - the provider id.
   * @return {boolean} true when the provider can be used.
   * @method
   */
  isConfigured(providerId: string): boolean {
    this.refreshCustomProvider();
    const entry = this.entryOf(providerId);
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
    if (entry.id === "custom") {
      return entry.models.length > 0 && !!(active?.baseUrl || env.baseUrl);
    }
    if (active?.apiKey || active?.responses?.length || env.baseUrl) return true;
    const needsKey = entry.settings?.fields.some(
      (field) => field.type === "secret" && field.required
    );
    return !needsKey && !!(entry.baseUrl || entry.service);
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
    ({ provider: providerId, model = model } = this.replacedSelection({
      provider: providerId,
      model,
    }) as { provider: string; model: string });
    if (providerId === this.config.provider && !this.hasOverride(providerId)) {
      return this.client;
    }
    const { log } = (await this.logCtx(args, "clientFor", true)).for(
      this.clientFor
    );
    if (!this.entryOf(providerId)) {
      throw new LlmServiceError(`Unknown LLM provider "${providerId}"`);
    }
    const config = this.configFor(providerId, { model });
    const service = this.createProviderService(providerId, log, config.baseUrl);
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
    const registered = this.entryOf(providerId);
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
    const config = this.configFor(providerId, options);
    this.selected.add(config);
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

  /**
   * @description Instantiate the service that backs a provider id
   * @summary In order: the service of a contribution, `mock`, the adapter
   * registered for the id, the adapter for any id, and {@link UnboundLlmService}.
   * An adapter needs an address, since it has no default one.
   * @param {LlmProvider} provider - the provider id being booted.
   * @param {Object} log - logger exposing `warn`.
   * @param {string} baseUrl - the resolved provider address.
   * @return {BaseLlmService} the provider service instance.
   * @method
   */
  private createProviderService(
    provider: LlmProvider,
    log: { warn: (message: string) => void },
    baseUrl: string
  ): BaseLlmService {
    const service = this.providersById.get(provider)?.service;
    if (service) return new service();
    if (provider === "mock") return new MockLlmService();
    const adapter =
      this.adapters.get(provider) ?? this.adapters.get(ANY_PROVIDER_ADAPTER);
    if (adapter && baseUrl.trim()) return new adapter();
    log.warn(
      `LLM provider "${provider}" has ${adapter ? "no address" : "no adapter"} yet; its turns fail until it is configured`
    );
    return new UnboundLlmService();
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
