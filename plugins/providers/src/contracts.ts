/**
 * @description Minimal shape of a plugin contribution consumed by a bundle
 * @summary A contribution carries its `kind` (for example `page`) and a unique
 * `id`, plus any kind-specific fields the contribution registry understands.
 * @interface PluginContributionLike
 * @category Providers
 */
export interface PluginContributionLike {
  kind: string;
  id: string;
  [key: string]: unknown;
}

/**
 * @description Registry that accepts plugin contributions
 * @summary Exposes `register`, which adds a contribution (optionally attributed
 * to a `pluginId`) and returns a disposer that unregisters it.
 * @interface ContributionRegistryLike
 * @category Providers
 */
export interface ContributionRegistryLike {
  register(
    contribution: PluginContributionLike,
    options?: { pluginId?: string }
  ): () => void;
}

/**
 * @description Bundle context passed to a plugin's `register` hook
 * @summary Provides the owning `pluginId`, contribution registration (either a
 * direct `registerContribution` or a shared `contributions` registry), and
 * `effect`, which records a disposer to run when the bundle is unwound.
 * @interface HarnessBundleContext
 * @category Providers
 */
export interface HarnessBundleContext {
  readonly pluginId?: string;
  readonly contributions?: ContributionRegistryLike;
  registerContribution?(contribution: PluginContributionLike): () => void;
  registerPage?(contribution: PluginContributionLike): () => void;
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
export interface ProviderSettingsView {
  id: string;
  label: string;
  baseUrl: string;
  models: string[];
  defaultModel: string;
  enabled: boolean;
  order?: number;
  credentialRef?: string;
  hasCredential: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Request to add or replace a custom provider
 * @summary `credentialRef`, when supplied, must be a reference token. Raw key
 * material is rejected: secrets belong to the scoped credentials surface.
 * @interface ProviderWriteRequest
 * @category Providers
 */
export interface ProviderWriteRequest {
  id: string;
  label?: string;
  baseUrl: string;
  models: string[];
  defaultModel?: string;
  enabled?: boolean;
  order?: number;
  credentialRef?: string;
}

/**
 * @description Partial update request for a custom provider
 * @interface ProviderUpdateRequest
 * @category Providers
 */
export interface ProviderUpdateRequest {
  label?: string;
  baseUrl?: string;
  models?: string[];
  defaultModel?: string;
  enabled?: boolean;
  order?: number;
  credentialRef?: string;
}

/**
 * @description Settings-form save payload emitted by the providers page
 * @summary `values` is the raw field map; the backend maps `apiKey` to a
 * credential reference only when it already is one and rejects raw keys.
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
  reason?: string;
  timedOut?: boolean;
}

/**
 * @description Structural provider descriptor understood by the selector
 * @interface ProviderDescriptorLike
 * @category Providers
 */
export interface ProviderDescriptorLike {
  id: string;
  models: string[];
  label?: string;
  defaultModel?: string;
  baseUrl?: string;
  order?: number;
  pluginId?: string;
  settings?: { fields: unknown[] };
}

/**
 * @description Structural LLM provider contribution for plugin registration
 * @interface ProviderContributionLike
 * @category Providers
 */
export interface ProviderContributionLike extends ProviderDescriptorLike {
  kind: "llm-provider";
  service?: new (...args: any[]) => unknown;
}

/**
 * @description Structural view of the harness LLM selector used by the plugin
 * @summary Kept narrow so the plugin package does not import the harness core.
 * @interface LlmSelectorLike
 * @category Providers
 */
export interface LlmSelectorLike {
  providers(): ProviderDescriptorLike[];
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
  readonly sessions?: SessionLogLike;
  readonly registerPage?: (contribution: PluginContributionLike) => () => void;
  registerModel?(model: unknown): () => void;
  registerController?(controller: unknown): () => void;
  registerLlmProvider?(
    contribution: ProviderContributionLike
  ): () => void;
}
