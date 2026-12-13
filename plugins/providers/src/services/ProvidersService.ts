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
import type {
  EventBusLike,
  LlmSelectorLike,
  ProviderConnectionTestResult,
  ProviderContributionLike,
  ProviderDefaultView,
  ProviderPinnedSession,
  ProviderRemovalResult,
  ProviderSettingsSave,
  ProviderSettingsView,
  ProviderUpdateRequest,
  ProviderWriteRequest,
  SessionLogLike,
} from "../contracts";
import {
  ProviderConflictError,
  ProviderNotFoundError,
  ProviderValidationError,
  ProvidersError,
} from "../errors";
import {
  PROVIDER_ADDED_EVENT,
  PROVIDER_CATALOG_CHANGED_EVENT,
  PROVIDER_DEFAULT_CHANGED_EVENT,
  PROVIDER_REMOVED_EVENT,
  PROVIDER_TESTED_EVENT,
  PROVIDER_UPDATED_EVENT,
} from "../events";
import {
  HarnessProviderSettings,
} from "../models/provider.model";
import {
  HarnessProviderDefault,
  PROVIDER_DEFAULT_ID,
} from "../models/provider-default.model";
import { testProviderConnection } from "./connection-test";

/** Organization id used by the single-organization scoped credential store. */
const DEFAULT_ORGANIZATION_ID = "organization";
/** Reserved built-in provider ids that cannot be user-managed. */
const RESERVED_PROVIDER_IDS = new Set(["deepseek", "mock"]);
const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9_-]{1,62}$/;
const SECRET_REF_PREFIX = "secretRef:";
/**
 * Operator allowlist of environment-sourced credential names. Request-supplied
 * references can only read the environment through this list; this includes a
 * scoped credential binding's `secretRef` target, because the binding store is
 * backed by the process environment. An unlisted name must not be read.
 */
const ENV_CREDENTIAL_ALLOWLIST_ENV = "HARNESS__PROVIDERS__ENV_CREDENTIALS";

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
  registerLlmProvider?: (
    contribution: ProviderContributionLike
  ) => () => void;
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

function coerceModels(value: unknown): string[] {
  const entries = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\n,]/)
      : [];
  const seen = new Set<string>();
  const models: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== "string") {
      throw new ProviderValidationError("Provider models must be strings");
    }
    const model = entry.trim();
    if (!model) continue;
    if (/\s/.test(model) || model.length > 200) {
      throw new ProviderValidationError(
        `Provider model "${model}" is not a valid model id`
      );
    }
    if (seen.has(model)) continue;
    seen.add(model);
    models.push(model);
  }
  if (!models.length) {
    throw new ProviderValidationError(
      "A provider requires at least one model"
    );
  }
  return models;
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
 * connection test. Only credential references are persisted; resolved key
 * material is confined to the outbound LLM or connection-test call and is
 * never returned in a view, event, or log.
 * @class ProvidersService
 * @extends Service
 * @category Providers
 */
@service("harness-providers")
export class ProvidersService extends Service {
  private persistence?: ModelService<HarnessProviderSettings>;
  private defaultsPersistence?: ModelService<HarnessProviderDefault>;
  private deps: ProvidersAttachOptions = {};
  private readonly disposers = new Map<string, () => void>();

  constructor() {
    super();
  }

  private repo(): ModelService<HarnessProviderSettings> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        HarnessProviderSettings,
        ModelService<HarnessProviderSettings>
      >(HarnessProviderSettings);
    }
    return this.persistence;
  }

  private defaultsRepo(): ModelService<HarnessProviderDefault> {
    if (!this.defaultsPersistence) {
      this.defaultsPersistence = ModelService.forModel<
        HarnessProviderDefault,
        ModelService<HarnessProviderDefault>
      >(HarnessProviderDefault);
    }
    return this.defaultsPersistence;
  }

  /**
   * @description Bind runtime dependencies and replay persisted providers
   * @summary Installs the default-selection persistence store, registers every
   * enabled custom provider with the selector/catalog, then loads the persisted
   * default. Called once by the plugin bundle; `dispose()` unwinds it.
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
    this.deps.llm?.setDefaultSelectionStore?.({
      load: () => this.readDefaultSelection(),
      save: (selection) => this.writeDefaultSelection(selection),
    });
    const rows = await this.listRows(...args);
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
    await this.deps.llm?.loadDefaultSelection?.();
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
   * persistence store. Persisted rows are retained.
   * @return {void}
   * @method
   */
  dispose(): void {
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
   * @description Add a custom provider
   * @summary Validates the descriptor, rejects built-in/duplicate ids and raw
   * key material, persists the row, and registers it when enabled.
   * @param {ProviderWriteRequest} request - the provider descriptor.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView>} the created provider.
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
    const id = this.normalizeId(request.id);
    if (RESERVED_PROVIDER_IDS.has(id)) {
      throw new ProviderConflictError(
        `"${id}" is a built-in provider and cannot be user-managed`
      );
    }
    if (this.deps.llm?.providers?.().some((entry) => entry.id === id)) {
      throw new ProviderConflictError(`LLM provider "${id}" already exists`);
    }
    const now = Date.now();
    const models = coerceModels(request.models);
    const defaultModel = this.normalizeDefaultModel(
      request.defaultModel,
      models
    );
    const credentialRef = normalizeCredentialReference(request.credentialRef);
    const credentialBindingId = await this.bindProviderCredential(
      credentialRef,
      id
    );
    const row = new HarnessProviderSettings({
      id,
      label:
        typeof request.label === "string" && request.label.trim()
          ? request.label.trim()
          : id,
      baseUrl: this.normalizeBaseUrl(request.baseUrl),
      models,
      defaultModel,
      enabled: request.enabled === undefined ? true : coerceBoolean(request.enabled, "enabled"),
      order: coerceOrder(request.order),
      credentialRef,
      credentialBindingId,
      createdAt: now,
      updatedAt: now,
    });
    const created = await this.repo().create(row, ...args);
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
   * @summary Merges only the supplied fields, revalidates the descriptor,
   * re-registers the provider when enabled, and clears a now-invalid persisted
   * default.
   * @param {string} providerId - the provider to update.
   * @param {ProviderUpdateRequest} patch - the fields to replace.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView>} the updated provider.
   * @method
   */
  async update(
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
    const defaultModel = this.normalizeDefaultModel(
      "defaultModel" in patch ? patch.defaultModel : current.defaultModel,
      models
    );
    const credentialRef =
      "credentialRef" in patch
        ? normalizeCredentialReference(patch.credentialRef)
        : current.credentialRef;
    const credentialBindingId =
      "credentialRef" in patch
        ? await this.bindProviderCredential(credentialRef, current.id)
        : current.credentialBindingId;
    const next = new HarnessProviderSettings({
      id: current.id,
      label:
        "label" in patch && patch.label !== undefined
          ? this.normalizeLabel(patch.label)
          : current.label,
      baseUrl:
        "baseUrl" in patch && patch.baseUrl !== undefined
          ? this.normalizeBaseUrl(patch.baseUrl)
          : current.baseUrl,
      models,
      defaultModel,
      enabled:
        "enabled" in patch && patch.enabled !== undefined
          ? coerceBoolean(patch.enabled, "enabled")
          : current.enabled,
      order:
        "order" in patch
          ? coerceOrder(patch.order)
          : current.order,
      credentialRef,
      credentialBindingId,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
    });
    const updated = await this.repo().update(next, ...args);
    this.unregister(updated.id);
    if (updated.enabled) this.register(updated);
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
   * @summary Deletes the row, unregisters the provider, clears a default that
   * pointed at it, and returns the sessions whose model was pinned to it.
   * @param {string} providerId - the provider to remove.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderRemovalResult>} deletion result plus pinned sessions.
   * @method
   */
  async remove(
    providerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderRemovalResult> {
    const { log } = (await this.logCtx(args, "remove", true)).for(this.remove);
    const current = await this.requireRow(providerId, ...args);
    const sessionsPinned = await this.pinnedSessions(current, ...args);
    await this.repo().delete(current.id, ...args);
    this.unregister(current.id);
    const snapshot = this.deps.llm?.defaultSelectionSnapshot;
    if (snapshot?.provider === current.id) {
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
   * A raw API key is never persisted: the payload must already be a credential
   * reference.
   * @param {ProviderSettingsSave} save - the provider id and form values.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<ProviderSettingsView>} the updated provider.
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
    if ("apiKey" in values) {
      const apiKey = values.apiKey;
      if (apiKey === undefined || apiKey === null || apiKey === "") {
        patch.credentialRef = undefined;
      } else if (typeof apiKey === "string" && isCredentialToken(apiKey)) {
        patch.credentialRef = apiKey;
      } else {
        throw new ProviderValidationError(
          "API keys must be stored through the scoped credentials surface; supply a ${credential:NAME} reference instead of a raw key"
        );
      }
    }
    return this.update(save.providerId, patch, ...args);
  }

  /**
   * @description Persist and apply a validated default provider/model
   * @summary The selection is validated against the registered catalog, then
   * saved through the selector's persistence store so it survives restart.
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
    return row
      ? this.defaultView(row.provider, row.model, row.updatedAt)
      : undefined;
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
    const result = await testProviderConnection({
      providerId: row.id,
      baseUrl: row.baseUrl,
      credentialRef: row.credentialRef,
      resolveCredential: (reference) =>
        this.resolveCredential(reference, row.id, row.credentialBindingId),
    });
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

  private register(row: HarnessProviderSettings): void {
    const llm = this.deps.llm;
    if (!llm) return;
    this.unregister(row.id);
    const contribution: ProviderContributionLike = {
      kind: "llm-provider",
      id: row.id,
      label: row.label,
      models: [...row.models],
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

  private unregister(providerId: string): void {
    const dispose = this.disposers.get(providerId);
    if (dispose) {
      dispose();
      this.disposers.delete(providerId);
    }
    this.deps.llm?.clearProviderOverride?.(providerId);
  }

  private async alignDefaultSelection(
    provider: HarnessProviderSettings
  ): Promise<void> {
    const snapshot = this.deps.llm?.defaultSelectionSnapshot;
    if (!snapshot || snapshot.provider !== provider.id) return;
    if (!provider.enabled || !provider.models.includes(snapshot.model)) {
      await this.deps.llm?.applyDefaultSelection?.(undefined);
    }
  }

  private async pinnedSessions(
    provider: HarnessProviderSettings,
    ...args: MaybeContextualArg<any>
  ): Promise<ProviderPinnedSession[]> {
    const sessions = this.deps.sessions;
    if (!sessions) return [];
    const rows = await sessions.listSessions(...args);
    const models = new Set(provider.models);
    return rows
      .filter(
        (session) =>
          typeof session.model === "string" && models.has(session.model)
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
        "A provider id must start with a letter and contain only lowercase letters, digits, hyphens, or underscores (2-63 characters)"
      );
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

  private normalizeBaseUrl(value: unknown): string {
    const baseUrl = typeof value === "string" ? value.trim() : "";
    if (!baseUrl) {
      throw new ProviderValidationError("A provider base URL is required");
    }
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new ProviderValidationError(
        `Provider base URL "${baseUrl}" is not a valid URL`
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
    return baseUrl;
  }

  private normalizeDefaultModel(
    value: unknown,
    models: string[]
  ): string {
    const model = typeof value === "string" ? value.trim() : "";
    if (!model) return models[0];
    if (!models.includes(model)) {
      throw new ProviderValidationError(
        `Default model "${model}" must be one of the provider models`
      );
    }
    return model;
  }

  private view(row: HarnessProviderSettings): ProviderSettingsView {
    return {
      id: row.id,
      label: row.label,
      baseUrl: row.baseUrl,
      models: [...row.models],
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
  ): Promise<HarnessProviderSettings[]> {
    return (await this.repo().select().execute(...args)) as HarnessProviderSettings[];
  }

  private async requireRow(
    providerId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<HarnessProviderSettings> {
    const id = typeof providerId === "string" ? providerId.trim() : "";
    if (!id) {
      throw new ProviderValidationError("A provider id is required");
    }
    try {
      return await this.repo().read(id, ...args);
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
  ): Promise<HarnessProviderDefault | undefined> {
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
    const row = new HarnessProviderDefault({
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

  private credentialStore(): CredentialReferenceStore {
    return {
      retrieve: async <T = string>(name: string): Promise<T> => {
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

  private async resolveCredentialName(
    name: string,
    providerId: string,
    resolver: CredentialResolver,
    expectedBindingId?: string
  ): Promise<string> {
    const effective = this.effectiveBindings();
    if (effective) {
      let binding: EffectiveCredentialBindingLike | undefined;
      try {
        binding = await effective.resolveCredential(
          { organizationId: DEFAULT_ORGANIZATION_ID },
          name
        );
      } catch {
        binding = undefined;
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
    if (bound && bound.toLowerCase() !== providerId.toLowerCase()) {
      throw new ProviderValidationError(
        `Credential "${name}" is bound to a different provider`
      );
    }
  }

  private async bindProviderCredential(
    reference: string | undefined,
    providerId: string
  ): Promise<string | undefined> {
    if (!reference) return undefined;
    const references = extractCredentialReferences(reference);
    if (!references.length) return undefined;
    const effective = this.effectiveBindings();
    if (!effective) return undefined;
    let binding: EffectiveCredentialBindingLike;
    try {
      binding = await effective.resolveCredential(
        { organizationId: DEFAULT_ORGANIZATION_ID },
        references[0]
      );
    } catch {
      return undefined;
    }
    this.assertBindingProvider(binding, references[0], providerId);
    return binding.binding?.id;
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
