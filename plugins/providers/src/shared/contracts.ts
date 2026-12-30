import type { CustomProvider } from "./models/CustomProvider";
import type { ProviderModelRecord } from "./models/CustomProviderModel";

/**
 * @description Bundle context passed to a plugin's `register` hook
 * @summary Provides the owning `pluginId` and `effect`, which records a disposer
 * to run when the bundle is unwound.
 * @interface HarnessBundleContext
 * @category Providers
 */
export interface HarnessBundleContext {
  readonly pluginId?: string;
  /** Global folder of the harness resolved by the host (`HARNESS__HOME`, choice or default). */
  readonly harnessHome?: string;
  effect(disposer: () => void): void;
}

/**
 * @description A named plugin bundle with a registration hook
 * @summary `register` performs the bundle's contributions and side effects
 * against the supplied context; `name` identifies the bundle in loader output.
 * @interface HarnessBundle
 * @category Providers
 */
export interface HarnessBundle {
  readonly name: string;
  register(ctx: HarnessBundleContext): void | Promise<void>;
}

/**
 * @description A persisted custom LLM provider as exposed over the API
 * @summary `credentialRef` is a reference token (`${credential:NAME}` or
 * `secretRef:NAME`), never a resolved key. `hasCredential` lets the UI show a
 * configured state without reading the reference target.
 * @interface ProviderSettingsView
 * @category Providers
 */
export interface ProviderSettingsView
  extends Pick<
    CustomProvider,
    | "id"
    | "label"
    | "baseUrl"
    | "protocol"
    | "fastModels"
    | "defaultModel"
    | "enabled"
    | "order"
    | "credentialRef"
    | "createdAt"
    | "updatedAt"
  > {
  models: ProviderModelRecord[];
  hasCredential: boolean;
}

/**
 * @description Request to add or replace a custom provider
 * @summary `credentialRef`, when supplied, must be a reference token that
 * resolves to a scoped credential binding for this provider or to an
 * operator-allowlisted environment name; an unbound reference fails closed. A
 * raw `apiKey` is accepted on write only and is stored encrypted by the
 * harness; the provider row keeps just the resulting reference, never the key.
 * An `apiKey` carrying a `${credential:NAME}` or `secretRef:NAME` token is
 * treated as that credential reference and bound instead of being stored as
 * raw key material. Supplying both `apiKey` and `credentialRef` is rejected.
 * `credentialName` applies only when `apiKey` is raw key material and is
 * reserved to the provider's derived
 * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` secret name
 * (lossless uppercase hex of the provider id's UTF-8 bytes): a caller cannot
 * rename or claim another provider's secret, and raw key material is rejected
 * as a name.
 * The server sets `defaultModel` to the first enabled model; a supplied one is only checked
 * to be in the list.
 * @interface ProviderWriteRequest
 * @category Providers
 */
export interface ProviderWriteRequest {
  /** Made from `label` when omitted; it never changes afterwards. */
  id?: string;
  label?: string;
  baseUrl: string;
  /** Protocol id; the default one when omitted. Only a protocol with a client is accepted. */
  protocol?: string;
  /** Model records; a plain id reads as `{ id }`. */
  models: ReadonlyArray<string | ProviderModelRecord>;
  defaultModel?: string;
  enabled?: boolean;
  order?: number;
  credentialRef?: string;
  /**
   * Raw API key accepted only on write; stored encrypted, never returned. A
   * `${credential:NAME}` or `secretRef:NAME` token is treated as a credential
   * reference and bound instead of being stored as key material.
   */
  apiKey?: string;
  /**
   * The address `apiKey` was typed for. The server refuses the request when the key would go to
   * another host.
   */
  apiKeyOrigin?: string;
  /**
   * Secret name for raw {@link apiKey} material, reserved to the provider's
   * derived `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name
   * (lossless uppercase hex of the provider id's UTF-8 bytes); any other name
   * (including raw key material) is rejected. Ignored when `apiKey` is a
   * credential token.
   */
  credentialName?: string;
}

/**
 * @description Structural encrypted credential store supplied by the harness
 * @summary The providers plugin persists a raw API key through this seam and
 * receives only a secret name back, never the value.
 * @interface ProviderSecretStoreLike
 * @category Providers
 */
export interface ProviderSecretStoreLike {
  /**
   * Store or replace a named secret.
   * @param {string} name - the secret name.
   * @param {string} value - the secret value.
   * @returns {Promise<void>} resolves once the value is persisted.
   */
  store(name: string, value: string): Promise<void>;
  /**
   * Retrieve a named secret.
   * @param {string} name - the secret name.
   * @returns {Promise<string>} the stored value.
   */
  retrieve(name: string): Promise<string>;
  /**
   * Report whether a named secret exists.
   * @param {string} name - the secret name.
   * @returns {Promise<boolean>} true when the secret exists.
   */
  exists(name: string): Promise<boolean>;
  /**
   * Delete a named secret.
   * @param {string} name - the secret name.
   * @returns {Promise<void>} resolves when the secret is gone or was absent.
   */
  delete(name: string): Promise<void>;
}

/**
 * @description Partial update request for a custom provider
 * @summary Only the supplied fields change. A supplied `credentialRef` must
 * resolve to a scoped credential binding for this provider or to an
 * operator-allowlisted environment name; an unbound reference fails closed.
 * An `apiKey` carrying a `${credential:NAME}` or `secretRef:NAME` token is
 * treated as that credential reference and bound; any other non-empty value is
 * stored encrypted as raw key material. Supplying both `apiKey` and
 * `credentialRef` is rejected. Credential validation runs before the row is
 * persisted, so a rejected reference leaves the stored credential unchanged.
 * `credentialName` applies only when `apiKey` is raw key material and is
 * reserved to the provider's derived
 * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` secret name
 * (lossless uppercase hex of the provider id's UTF-8 bytes): a caller cannot
 * rename or claim another provider's secret, and raw key material is rejected
 * as a name.
 * @interface ProviderUpdateRequest
 * @category Providers
 */
export interface ProviderUpdateRequest {
  label?: string;
  baseUrl?: string;
  protocol?: string;
  models?: ReadonlyArray<string | ProviderModelRecord>;
  defaultModel?: string;
  enabled?: boolean;
  order?: number;
  credentialRef?: string;
  /**
   * Raw API key accepted only on write; stored encrypted, never returned. A
   * `${credential:NAME}` or `secretRef:NAME` token is treated as a credential
   * reference and bound instead of being stored as key material.
   */
  apiKey?: string;
  /**
   * The address `apiKey` was typed for. The server refuses the request when the key would go to
   * another host.
   */
  apiKeyOrigin?: string;
  /**
   * Secret name for raw {@link apiKey} material, reserved to the provider's
   * derived `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name
   * (lossless uppercase hex of the provider id's UTF-8 bytes); any other name
   * (including raw key material) is rejected. Ignored when `apiKey` is a
   * credential token.
   */
  credentialName?: string;
}

/**
 * @description Settings-form save payload emitted by the providers page
 * @summary `values` is the raw field map; a `credential:NAME` token is stored
 * as the reference, while a raw `apiKey` is provisioned into the encrypted
 * secret store and only its generated reference is persisted. An empty or
 * omitted `apiKey` clears the credential. A supplied `credentialRef` must
 * resolve to a scoped binding for this provider or an allowlisted environment
 * name, or it fails closed. A `credentialName` applies only to raw key
 * material and is reserved to the provider's derived
 * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` secret name
 * (lossless uppercase hex of the provider id's UTF-8 bytes); a caller cannot
 * rename or claim another provider's secret, and raw key material is rejected
 * as a name.
 * @interface ProviderSettingsSave
 * @category Providers
 */
export interface ProviderSettingsSave {
  providerId: string;
  values: Record<string, unknown>;
}

/**
 * @description Persisted default provider/model selection
 * @interface ProviderDefaultView
 * @category Providers
 */
export interface ProviderDefaultView {
  provider: string;
  model: string;
  updatedAt: number;
}

/**
 * @description A session whose model is pinned to a removed provider
 * @interface ProviderPinnedSession
 * @category Providers
 */
export interface ProviderPinnedSession {
  sessionId: string;
  title: string;
  model: string;
}

/**
 * @description Result of removing a custom provider
 * @interface ProviderRemovalResult
 * @category Providers
 */
export interface ProviderRemovalResult {
  deleted: true;
  providerId: string;
  sessionsPinned: ProviderPinnedSession[];
}

/**
 * @description Secret-safe connection-test result
 * @summary Names what happened (status, latency, model count) without ever
 * returning the authorization value or a raw provider body.
 * @interface ProviderConnectionTestResult
 * @category Providers
 */
export interface ProviderConnectionTestResult {
  ok: boolean;
  providerId: string;
  url: string;
  status?: number;
  latencyMs: number;
  models?: number;
  /** Model ids from the `/models` listing that advertise a fast service tier. */
  fastModels?: string[];
  reason?: string;
  timedOut?: boolean;
}

/**
 * @description Secret-safe result of the test of one model
 * @summary Never carries the key or a provider body.
 * @interface ProviderModelTestResult
 * @category Providers
 */
export interface ProviderModelTestResult {
  ok: boolean;
  providerId: string;
  model: string;
  status?: number;
  latencyMs: number;
  reason?: string;
  timedOut?: boolean;
}

/**
 * @description Request to list the models of a provider, saved or not
 * @summary The address, protocol and key are the ones of the form. `id` names a
 * saved provider, whose stored credential is used only while `baseUrl` is the
 * address it was saved with.
 * @interface ProviderModelsRequest
 * @category Providers
 */
export interface ProviderModelsRequest {
  baseUrl: string;
  protocol?: string;
  id?: string;
  /** Key typed in the form; used for this one request and never kept. */
  apiKey?: string;
  credentialRef?: string;
}

/**
 * @description Request to send one minimal message to a model with the values of the form
 * @summary The address, protocol and key are the ones typed in the form, saved or not. `id` names
 * a saved provider, whose stored credential is used only while `baseUrl` is the address it was
 * saved with. Nothing is stored.
 * @interface ProviderModelTestRequest
 * @category Providers
 */
export interface ProviderModelTestRequest {
  model: string;
  baseUrl: string;
  protocol?: string;
  id?: string;
  /** Key typed in the form; used for this one request and never kept. */
  apiKey?: string;
  /** Address `apiKey` was typed for. */
  apiKeyOrigin?: string;
  credentialRef?: string;
}

/**
 * @description The models a provider lists
 * @summary `supported` is false when the provider has no listing. A refused key
 * or a provider that does not answer gives no models and the `reason`. `status`
 * is the HTTP status of the answer, and `timedOut` is true when none came in
 * time; both are absent when the address was not reached.
 * @interface ProviderModelsResult
 * @category Providers
 */
export interface ProviderModelsResult {
  supported: boolean;
  models: ProviderModelRecord[];
  /** HTTP status of the listing answer, when the provider answered. */
  status?: number;
  /** True when the provider did not answer in time. */
  timedOut?: boolean;
  reason?: string;
}

/**
 * @description Structural provider descriptor understood by the selector
 * @interface ProviderDescriptorLike
 * @category Providers
 */
interface ProviderDescriptorLike {
  id: string;
  models: string[];
  /** Model ids that advertise a faster service tier. */
  fastModels?: string[];
  label?: string;
  defaultModel?: string;
  baseUrl?: string;
  order?: number;
  pluginId?: string;
  /** True for a program of this computer that runs its own tools. */
  ownTools?: boolean;
  /** True for a program of this computer that can call tools of the harness in the same process. */
  hostTools?: boolean;
  settings?: { fields: unknown[] };
}

/**
 * @description Structural LLM provider contribution for plugin registration
 * @interface ProviderContributionLike
 * @category Providers
 */
export interface ProviderContributionLike extends ProviderDescriptorLike {
  kind: "llm-provider";
  /** Context window of the models that declare one, by model id. */
  contextWindows?: Record<string, number>;
  /** Levels, parameters, output limit and vision of the models that declare them, by model id. */
  modelSettings?: Record<
    string,
    Pick<ProviderModelRecord, "maxTokens" | "vision" | "reasoningParameters"> & {
      efforts?: string[];
    }
  >;
  service?: new (...args: any[]) => unknown;
}

/**
 * @description Structural view of the harness LLM selector used by the plugin
 * @summary Kept narrow so the plugin package does not import the harness core.
 * @interface LlmSelectorLike
 * @category Providers
 */
export interface LlmSelectorLike {
  setStoredAddress?(providerId: string, baseUrl?: string): void;
  replacedSelection?(selection: {
    provider?: string;
    model?: string;
  }): { provider?: string; model?: string };
  providers(): ProviderDescriptorLike[];
  /** Registers the service that runs a provider id (`"*"`: any), listing nothing. */
  registerAdapter?(
    providerId: string,
    adapter: new (...args: any[]) => unknown
  ): () => void;
  /** Binds the boot provider when it had no adapter until now. */
  rebind?(...args: any[]): Promise<void>;
  registerProvider(contribution: ProviderContributionLike): () => void;
  addProvider?(contribution: ProviderContributionLike): () => void;
  removeProvider?(providerId: string): void;
  setProviderOverride?(
    providerId: string,
    override: {
      baseUrl?: string;
      defaultModel?: string;
      apiKeyReference?: string;
      credentialProvider?: string;
    }
  ): void;
  clearProviderOverride?(providerId: string): void;
  setDefaultSelection(selection?: { provider?: string; model?: string }): void;
  applyDefaultSelection?(
    selection?: { provider?: string; model?: string }
  ): Promise<{ provider: string; model: string } | undefined>;
  loadDefaultSelection?(): Promise<
    { provider: string; model: string } | undefined
  >;
  setDefaultSelectionStore?(store?: {
    load(): Promise<{ provider: string; model: string } | undefined>;
    save(
      selection: { provider: string; model: string } | undefined
    ): Promise<void>;
  }): void;
  defaultSelectionProblem?(provider: string, model: string): string | undefined;
  defaultSelectionSnapshot?: { provider: string; model: string } | undefined;
  resolveSelection?(requested?: {
    provider?: string;
    model?: string;
  }): { provider: string; model: string; source: string };
  readonly provider?: string;
  readonly modelName?: string;
  readonly ready?: boolean;
  selectProvider?(
    providerId: string,
    options?: { model?: string },
    ...args: any[]
  ): Promise<ProviderDescriptorLike>;
}

/**
 * @description Structural session row used to report pinned sessions
 * @interface SessionLike
 * @category Providers
 */
export interface SessionLike {
  sessionId: string;
  title?: string;
  provider?: string;
  model?: string;
}

/**
 * @description Structural session-log surface used by the plugin
 * @interface SessionLogLike
 * @category Providers
 */
export interface SessionLogLike {
  listSessions(...args: any[]): Promise<SessionLike[]>;
}

/**
 * @description Structural event-bus surface used by the plugin
 * @interface EventBusLike
 * @category Providers
 */
export interface EventBusLike {
  dispatch<C>(channel: string, payload: C, ...args: any[]): Promise<C>;
}

/**
 * @description Bundle context extended with the backend registration surface
 * @summary The providers plugin registers a model, controller, LLM providers,
 * and uses the bus/session services from this context.
 * @interface ProvidersBundleContext
 * @category Providers
 */
export interface ProvidersBundleContext extends HarnessBundleContext {
  readonly context?: unknown;
  readonly bus?: EventBusLike;
  readonly llm?: LlmSelectorLike;
  /** The host's LLM core module, the base of the plugin's adapters. */
  readonly llmCore?: unknown;
  readonly sessions?: SessionLogLike;
  /** Encrypted secret store used to provision raw provider credentials. */
  readonly secrets?: ProviderSecretStoreLike;
  registerModel?(model: unknown): () => void;
  registerController?(controller: unknown): () => void;
  registerLlmProvider?(
    contribution: ProviderContributionLike
  ): () => void;
}

/**
 * @description Published when a user-managed provider is added
 * @const PROVIDER_ADDED_EVENT
 * @category Providers
 */
export const PROVIDER_ADDED_EVENT = "provider/added";

/**
 * @description Published when a user-managed provider is updated
 * @const PROVIDER_UPDATED_EVENT
 * @category Providers
 */
export const PROVIDER_UPDATED_EVENT = "provider/updated";

/**
 * @description Published when a user-managed provider is removed
 * @summary The payload carries the provider id and the sessions that were
 * pinned to it; it never carries credential material.
 * @const PROVIDER_REMOVED_EVENT
 * @category Providers
 */
export const PROVIDER_REMOVED_EVENT = "provider/removed";

/**
 * @description Published when the default provider/model selection changes
 * @const PROVIDER_DEFAULT_CHANGED_EVENT
 * @category Providers
 */
export const PROVIDER_DEFAULT_CHANGED_EVENT = "provider/default-changed";

/**
 * @description Published after a provider connection test
 * @summary The payload is secret-safe: id, ok, status, latency, and optional
 * model count only.
 * @const PROVIDER_TESTED_EVENT
 * @category Providers
 */
export const PROVIDER_TESTED_EVENT = "provider/tested";

/**
 * @description Published when the provider catalog changes for any reason
 * @summary A single coarse signal UI consumers can subscribe to without
 * understanding each lifecycle event.
 * @const PROVIDER_CATALOG_CHANGED_EVENT
 * @category Providers
 */
export const PROVIDER_CATALOG_CHANGED_EVENT = "provider/catalog-changed";
