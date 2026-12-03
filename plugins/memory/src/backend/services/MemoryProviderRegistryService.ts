import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type {
  MemoryAvailableSource,
  MemoryCompositionDiagnostic,
  MemoryProviderDefinition,
  MemoryProviderDescription,
  MemoryProviderRegistrationOptions,
  MemorySourceDefinition,
  MemorySourceDriver,
  MemorySourceFacts,
  MemorySourceManifest,
  MemoryViewRequest,
} from "../../shared/contracts.js";
import {
  asMemoryError,
  MemoryConflictError,
  MemoryValidationError,
} from "../../shared/errors.js";

/**
 * @description Pattern a provider id must satisfy (lowercase kebab-case)
 * @type {RegExp}
 */
const PROVIDER_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * @description Ensure contextual args contain a decaf `Context`
 * @summary Appends a fresh {@link Context} when the caller supplied none, so
 * synchronous registry calls still work with `logCtx`.
 * @param {any[]} args - caller-supplied contextual args.
 * @returns {any[]} args guaranteed to contain a context.
 */
function withMemoryContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

/**
 * @description Internal record for one registered source
 * @interface RegisteredSource
 */
interface RegisteredSource {
  /** Registry-assigned instance key. */
  sourceInstanceKey: string;
  /** Provider the source belongs to. */
  providerId: string;
  /** Declared manifest. */
  manifest: MemorySourceManifest;
  /** Live driver serving the source. */
  driver: MemorySourceDriver;
  /** Secret references configured for the provider. */
  secretRefs: Readonly<Record<string, string>>;
}

/**
 * @description Internal record for one registered provider
 * @interface RegisteredProvider
 */
interface RegisteredProvider {
  /** Original provider definition. */
  definition: MemoryProviderDefinition;
  /** Instance keys of the provider's sources. */
  sourceInstanceKeys: string[];
}

/**
 * @description Reversible registry of memory providers and their sources
 * @summary Registered as `harness-memory-providers`. Registration validates the
 * provider id, uniqueness, source type ids, field keys and secret references,
 * then creates one driver per source. Every registration returns a disposer
 * that removes exactly that registration, so plugin unload is reversible.
 * Secret values never enter the registry: only references are stored, and
 * `describe()` strips secret fields (binding invariant R4).
 * @class MemoryProviderRegistryService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import {
 *   LayeredMemoryService,
 *   createLocalProviderDefinition,
 *   type MemoryProviderRegistryService,
 * } from "@decaf-ts/harness-memory";
 *
 * const memory = Service.get<LayeredMemoryService>("harness-memory");
 * const registry = Service.get<MemoryProviderRegistryService>(
 *   "harness-memory-providers"
 * );
 * const dispose = registry.registerProvider(createLocalProviderDefinition(memory));
 * dispose();
 * ```
 */
@service("harness-memory-providers")
export class MemoryProviderRegistryService extends Service {
  /** Registered providers keyed by provider id. */
  private readonly providers = new Map<string, RegisteredProvider>();
  /** Registered sources keyed by instance key. */
  private readonly sources = new Map<string, RegisteredSource>();

  constructor() {
    super();
  }

  /**
   * @description Register a provider and instantiate its sources
   * @summary Validates the descriptor, field keys, source type ids and that
   * every secret field has a non-empty secret reference; creates each driver;
   * and only then commits the provider and sources atomically. Returns a
   * disposer that unsets the provider and disposes its drivers.
   * @param {MemoryProviderDefinition} definition - provider to register.
   * @param {MemoryProviderRegistrationOptions} [options={}] - configuration and secret references.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {function(): void} a disposer for the registration.
   * @throws {MemoryValidationError} when the descriptor, fields, secrets, or sources are invalid.
   * @throws {MemoryConflictError} when the provider or a source instance key is already registered.
   */
  registerProvider(
    definition: MemoryProviderDefinition,
    options: MemoryProviderRegistrationOptions = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withMemoryContext(args), this.registerProvider);
    const descriptor = definition?.descriptor;
    if (!descriptor || typeof descriptor.id !== "string") {
      throw new MemoryValidationError("A memory provider requires an id");
    }
    if (!PROVIDER_ID_PATTERN.test(descriptor.id)) {
      throw new MemoryValidationError(
        `Invalid memory provider id "${descriptor.id}"`
      );
    }
    if (this.providers.has(descriptor.id)) {
      throw new MemoryConflictError(
        `Memory provider "${descriptor.id}" is already registered`
      );
    }
    if (!Array.isArray(definition.sources) || definition.sources.length === 0) {
      throw new MemoryValidationError(
        `Memory provider "${descriptor.id}" must contribute at least one source`
      );
    }
    const fields = Array.isArray(descriptor.fields) ? descriptor.fields : [];
    const fieldKeys = new Set<string>();
    const secretKeys = new Set<string>();
    for (const field of fields) {
      if (!field || typeof field.key !== "string" || field.key === "") {
        throw new MemoryValidationError(
          `Memory provider "${descriptor.id}" has a field without a key`
        );
      }
      if (fieldKeys.has(field.key)) {
        throw new MemoryValidationError(
          `Memory provider "${descriptor.id}" repeats field "${field.key}"`
        );
      }
      fieldKeys.add(field.key);
      if (field.secret === true || field.input === "secret") {
        secretKeys.add(field.key);
      }
    }
    const secretRefs = options.secretRefs ?? {};
    for (const [key, reference] of Object.entries(secretRefs)) {
      if (!secretKeys.has(key)) {
        throw new MemoryValidationError(
          `Memory provider "${descriptor.id}" has a secret reference for unknown field "${key}"`
        );
      }
      if (typeof reference !== "string" || reference.trim() === "") {
        throw new MemoryValidationError(
          `Memory provider "${descriptor.id}" has an invalid secret reference for "${key}"`
        );
      }
    }
    for (const key of secretKeys) {
      if (secretRefs[key] === undefined) {
        throw new MemoryValidationError(
          `Memory provider "${descriptor.id}" requires a secret reference for "${key}"`
        );
      }
    }
    const typeIds = new Set<string>();
    const prepared: RegisteredSource[] = [];
    for (const source of definition.sources as MemorySourceDefinition[]) {
      const manifest = source?.manifest;
      if (!manifest || typeof manifest.typeId !== "string") {
        throw new MemoryValidationError(
          `Memory provider "${descriptor.id}" has a source without a typeId`
        );
      }
      if (typeIds.has(manifest.typeId)) {
        throw new MemoryValidationError(
          `Memory provider "${descriptor.id}" repeats source "${manifest.typeId}"`
        );
      }
      typeIds.add(manifest.typeId);
      const sourceInstanceKey = `source:${descriptor.id}:${manifest.typeId}`;
      if (this.sources.has(sourceInstanceKey)) {
        throw new MemoryConflictError(
          `Memory source "${sourceInstanceKey}" is already registered`
        );
      }
      let driver: MemorySourceDriver;
      try {
        driver = source.create({
          sourceInstanceKey,
          providerId: descriptor.id,
          configuration: options.configuration,
          resolveSecret: options.resolveSecret,
        });
      } catch (error: unknown) {
        throw asMemoryError(
          error,
          `Failed to create memory source "${sourceInstanceKey}"`,
          "MemoryProviderError"
        );
      }
      prepared.push({
        sourceInstanceKey,
        providerId: descriptor.id,
        manifest,
        driver,
        secretRefs: Object.freeze({ ...secretRefs }),
      });
    }
    for (const entry of prepared) {
      this.sources.set(entry.sourceInstanceKey, entry);
    }
    this.providers.set(descriptor.id, {
      definition,
      sourceInstanceKeys: prepared.map((entry) => entry.sourceInstanceKey),
    });
    log.info(`Registered memory provider "${descriptor.id}"`, {
      sources: prepared.map((entry) => entry.manifest.typeId),
      secrets: secretKeys.size,
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const current = this.providers.get(descriptor.id);
      if (!current || current.definition !== definition) return;
      this.providers.delete(descriptor.id);
      for (const key of current.sourceInstanceKeys) {
        const entry = this.sources.get(key);
        this.sources.delete(key);
        void Promise.resolve(entry?.driver.dispose?.()).catch(() => undefined);
      }
    };
  }

  /**
   * @description Describe registered providers with secrets stripped
   * @summary Drops every field flagged `secret` and reports only `hasSecrets`,
   * so configuration surfaces can be rendered without exposing secret metadata.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {MemoryProviderDescription[]} sanitized provider descriptions.
   */
  describe(...args: MaybeContextualArg<any>): MemoryProviderDescription[] {
    const { log } = this.logCtx(withMemoryContext(args), this.describe);
    const descriptions = [...this.providers.values()].map(
      ({ definition, sourceInstanceKeys }) => {
        const descriptor = definition.descriptor;
        const fields = (descriptor.fields ?? []).filter(
          (field) => field.secret !== true && field.input !== "secret"
        );
        return {
          id: descriptor.id,
          label: descriptor.label,
          kind: descriptor.kind,
          summary: descriptor.summary,
          capabilities: [...descriptor.capabilities],
          fields: fields.map((field) => ({
            ...field,
            ...(field.options
              ? { options: field.options.map((option) => ({ ...option })) }
              : {}),
          })),
          hasSecrets: (descriptor.fields ?? []).some(
            (field) => field.secret === true || field.input === "secret"
          ),
          sourceInstanceKeys: [...sourceInstanceKeys],
        };
      }
    );
    log.debug(`Describing ${descriptions.length} memory provider(s)`);
    return descriptions;
  }

  /**
   * @description List every registered source with its manifest
   * @summary Returns copies of the secret references so callers cannot mutate
   * registry state.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {Array<{ sourceInstanceKey: string, providerId: string, manifest: MemorySourceManifest, secretRefs: Readonly<Record<string, string>> }>} the registered sources.
   */
  listSources(...args: MaybeContextualArg<any>): Array<{
    sourceInstanceKey: string;
    providerId: string;
    manifest: MemorySourceManifest;
    secretRefs: Readonly<Record<string, string>>;
  }> {
    const { log } = this.logCtx(withMemoryContext(args), this.listSources);
    const entries = [...this.sources.values()].map((entry) => ({
      sourceInstanceKey: entry.sourceInstanceKey,
      providerId: entry.providerId,
      manifest: entry.manifest,
      secretRefs: { ...entry.secretRefs },
    }));
    log.debug(`Listing ${entries.length} memory source(s)`);
    return entries;
  }

  /**
   * @description Resolve one registered source by instance key
   * @param {string} sourceInstanceKey - instance key to resolve.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {{ manifest: MemorySourceManifest, driver: MemorySourceDriver } | undefined} the source, or `undefined` when not registered.
   */
  getSource(
    sourceInstanceKey: string,
    ...args: MaybeContextualArg<any>
  ): {
    manifest: MemorySourceManifest;
    driver: MemorySourceDriver;
  } | undefined {
    const { log } = this.logCtx(withMemoryContext(args), this.getSource);
    const entry = this.sources.get(sourceInstanceKey);
    log.debug(
      `Resolving memory source "${sourceInstanceKey}" (${
        entry ? "found" : "missing"
      })`
    );
    return entry
      ? { manifest: entry.manifest, driver: entry.driver }
      : undefined;
  }

  /**
   * @description Probe every registered source for a View composition
   * @summary Calls `facts()` on each driver, reports failures as
   * `source-unavailable` diagnostics instead of failing the View, skips drivers
   * that self-report `unavailable`, and reconciles each source's reported route
   * and action ids with its manifest.
   * @param {MemoryViewRequest} request - scope, scenario, and budget.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {Promise<{ sources: MemoryAvailableSource[], diagnostics: MemoryCompositionDiagnostic[] }>} available sources and diagnostics.
   */
  async available(
    request: MemoryViewRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{
    sources: MemoryAvailableSource[];
    diagnostics: MemoryCompositionDiagnostic[];
  }> {
    const { log } = (await this.logCtx(args, "available", true)).for(
      this.available
    );
    const sources: MemoryAvailableSource[] = [];
    const diagnostics: MemoryCompositionDiagnostic[] = [];
    for (const entry of this.sources.values()) {
      let facts: MemorySourceFacts;
      try {
        facts = await entry.driver.facts(request);
      } catch (error: unknown) {
        const failure = asMemoryError(
          error,
          `Memory source "${entry.sourceInstanceKey}" is unavailable`,
          "MemorySourceUnavailable"
        );
        diagnostics.push({
          code: "source-unavailable",
          message: failure.message,
          contributionInstanceKey: entry.sourceInstanceKey,
        });
        continue;
      }
      if (facts.availability === "unavailable") continue;
      const routeIds = new Set(facts.routeIds ?? []);
      const actionIds = new Set(facts.actionIds ?? []);
      sources.push({
        ...facts,
        sourceInstanceKey: entry.sourceInstanceKey,
        sourceTypeId: entry.manifest.typeId,
        role: entry.manifest.role,
        capabilities: [...entry.manifest.capabilities],
        routeIds: [...routeIds],
        actionIds: [...actionIds],
        routes: entry.manifest.routes.filter((route) => routeIds.has(route.id)),
        actions: entry.manifest.actions.filter((action) =>
          actionIds.has(action.id)
        ),
      });
    }
    log.debug(`Resolved ${sources.length} available memory source(s)`, {
      diagnostics: diagnostics.length,
    });
    return { sources, diagnostics };
  }
}
