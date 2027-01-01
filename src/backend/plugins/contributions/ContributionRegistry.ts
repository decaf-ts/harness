import "reflect-metadata";
import type {
  AnyPluginContribution,
  FlowStepContribution,
  GeneratorContribution,
  LocaleNamespaceContribution,
  OpenContribution,
  PageContribution,
  PanelContribution,
  PluginContribution,
  PluginContributionKind,
  PluginContributionOfKind,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type { ContributionCatalog as SharedContributionCatalog } from "@decaf-ts/integrations/plugins/sdk";
import type {
  LlmProviderContribution,
  LlmProviderDescriptor,
} from "../../../shared/llm/decorators";
import type { EventBus } from "../../core/events/EventBus";
import { HarnessError } from "../../../shared/errors";

/**
 * @description Event channel that broadcasts revisioned catalog changes
 * @const PLUGIN_CATALOG_CHANNEL
 * @category Plugins
 */
export const PLUGIN_CATALOG_CHANNEL = "plugin.catalog";

/**
 * @description Revisioned snapshot of every plugin contribution
 * @summary Built-in and plugin contributions share this catalog; each entry
 * retains the `pluginId` that registered it so clients can partition by owner.
 * @interface ContributionCatalog
 * @category Plugins
 */
export interface ContributionCatalog extends SharedContributionCatalog {
  llmProviders: LlmProviderDescriptor[];
  surfaces: PluginSurfaceEntry[];
}

/**
 * One non-catalog surface a plugin registers. Tools, skills, prompts, agents,
 * services, controllers, routes, models, event handlers, commands, settings
 * tabs, and widgets are recorded here so the plugin README can enumerate them
 * without the plugin maintaining a duplicate list.
 */
export interface PluginSurfaceEntry {
  surface: string;
  id: string;
  pluginId?: string;
  label?: string;
  description?: string;
  location?: string;
  type?: string;
  order?: number;
  data?: Record<string, unknown>;
}

export interface PluginSurfaceRegistrationOptions {
  pluginId?: string;
}

interface SurfaceEntry {
  entry: PluginSurfaceEntry;
  pluginId?: string;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length ? value : undefined;
}

function deriveSurface(entry: PluginSurfaceEntry): PluginSurfaceEntry {
  const data = asRecord(entry.data) ?? {};
  const label =
    nonEmpty(entry.label) ??
    nonEmpty(entry.data?.["label"]) ??
    nonEmpty(entry.data?.["title"]) ??
    nonEmpty(data["title"]) ??
    nonEmpty(data["name"]) ??
    entry.id;
  const description =
    nonEmpty(entry.description) ??
    nonEmpty(entry.data?.["description"]) ??
    nonEmpty(data["description"]) ??
    nonEmpty(data["summary"]);
  const location =
    nonEmpty(entry.location) ??
    nonEmpty(entry.data?.["location"]) ??
    nonEmpty(data["location"]) ??
    nonEmpty(data["path"]) ??
    nonEmpty(data["route"]) ??
    nonEmpty(data["href"]);
  return {
    ...entry,
    label,
    ...(description ? { description } : {}),
    ...(location ? { location } : {}),
    type: nonEmpty(entry.type) ?? entry.surface,
  };
}

function surfaceKey(entry: PluginSurfaceEntry, pluginId?: string): string {
  return `${pluginId ?? entry.pluginId ?? ""}:${entry.surface}:${entry.id}`;
}

/**
 * @description Keys added, updated, or removed in a catalog revision
 * @interface ContributionCatalogChangeIds
 * @category Plugins
 */
export interface ContributionCatalogChangeIds {
  added: string[];
  updated: string[];
  removed: string[];
}

/**
 * @description One revisioned catalog delta emitted on the bus
 * @interface ContributionCatalogChange
 * @category Plugins
 */
export interface ContributionCatalogChange {
  id: string;
  rev: number;
  ids: ContributionCatalogChangeIds;
  ts: number;
}

/**
 * @description Owning plugin supplied at registration time
 * @summary When set, a contribution that declares a different `pluginId` is
 * rejected with `ContributionOwnershipError`; when omitted, the contribution's
 * own `pluginId` (if any) is used as the owner.
 * @interface ContributionRegistrationOptions
 * @category Plugins
 */
export interface ContributionRegistrationOptions {
  pluginId?: string;
}

interface ContributionEntry {
  contribution: AnyPluginContribution;
  pluginId?: string;
}

const CATALOG_KEYS: Record<PluginContributionKind, keyof ContributionCatalog> = {
  panel: "panels",
  page: "pages",
  flow: "flow",
  theme: "theme",
  locale: "locales",
  generator: "generators",
};

function contributionKey(
  contribution: AnyPluginContribution,
  pluginId?: string
): string {
  return `${pluginId ?? contribution.pluginId ?? ""}:${contribution.kind}:${contribution.id}`;
}

function isBaseContribution(
  contribution: AnyPluginContribution
): contribution is PluginContribution {
  return contribution.kind in CATALOG_KEYS;
}

function ordered(
  contributions: AnyPluginContribution[]
): AnyPluginContribution[] {
  return [...contributions].sort((left, right) => {
    const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return left.id.localeCompare(right.id);
  });
}

function publicLlmProvider(
  contribution: LlmProviderContribution
): LlmProviderDescriptor {
  const { service, ...descriptor } = contribution;
  void service;
  return {
    ...descriptor,
    models: [...descriptor.models],
  };
}

/**
 * @description Catalog of panel, page, flow, theme, locale, and LLM-provider contributions
 * @summary Catalog keys are partitioned by plugin id, so two plugins may
 * register the same `kind:id` without colliding. A registration that supplies
 * `options.pluginId` pins the owner; if the contribution object also declares
 * a different `pluginId`, registration fails with `ContributionOwnershipError`
 * (HTTP 403) instead of silently re-attributing the contribution. Every
 * mutation bumps `catalogRevision` and publishes a delta on
 * {@link PLUGIN_CATALOG_CHANNEL}. Register methods return an idempotent
 * disposer that removes only the exact entry it replaced.
 * @class ContributionRegistry
 * @category Plugins
 * @example
 * ```typescript
 * const registry = new ContributionRegistry(bus);
 * const dispose = registry.registerPanel(panel, { pluginId: "my-plugin" });
 * registry.catalog(); // panels tagged with pluginId "my-plugin"
 * dispose();
 * ```
 */
export class ContributionRegistry {
  private readonly entries = new Map<string, ContributionEntry>();
  private readonly surfaceEntries = new Map<string, SurfaceEntry>();
  private readonly llmProviderEntries = new Map<string, LlmProviderContribution>();
  private revision = 0;
  private lastChange?: ContributionCatalogChange;
  private readonly listeners = new Set<
    (change: ContributionCatalogChange, catalog: ContributionCatalog) => void
  >();

  /**
   * @description Create a registry that optionally publishes catalog deltas
   * @param {EventBus} [bus] - bus that receives {@link PLUGIN_CATALOG_CHANNEL}.
   */
  constructor(private readonly bus?: EventBus) {}

  /**
   * @description Monotonic catalog revision
   * @return {number} the current revision, bumped on every mutation.
   */
  get catalogRevision(): number {
    return this.revision;
  }

  /**
   * @description Most recent catalog delta
   * @return {ContributionCatalogChange | undefined} the last change, if any.
   */
  get lastCatalogChange(): ContributionCatalogChange | undefined {
    return this.lastChange;
  }

  /**
   * @description Subscribe to every catalog change
   * @summary Listeners receive the published delta and the current catalog
   * snapshot synchronously after the revision is bumped. Registration,
   * update, removal, `touch()` and `clear()` all notify. Returns a disposer.
   * @param {Function} listener - callback receiving the change and catalog.
   * @return {function(): void} disposer removing the listener.
   * @function onChange
   */
  onChange(
    listener: (
      change: ContributionCatalogChange,
      catalog: ContributionCatalog
    ) => void
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Register any plugin contribution kind
   * @param {AnyPluginContribution} contribution - the contribution to store.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} disposer that removes this exact entry.
   * @throws {HarnessError} `ContributionOwnershipError` when the declared
   * `pluginId` conflicts with `options.pluginId`.
   * @method
   * @memberOf ContributionRegistry
   */
  register(
    contribution: AnyPluginContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  /**
   * @description Register a panel contribution
   * @param {PanelContribution} contribution - the panel.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} the entry disposer.
   * @method
   * @memberOf ContributionRegistry
   */
  registerPanel(
    contribution: PanelContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  /**
   * @description Register a page contribution
   * @param {PageContribution} contribution - the page.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} the entry disposer.
   * @method
   * @memberOf ContributionRegistry
   */
  registerPage(
    contribution: PageContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  /**
   * @description Register a flow-step contribution
   * @param {FlowStepContribution} contribution - the flow step.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} the entry disposer.
   * @method
   * @memberOf ContributionRegistry
   */
  registerFlowStep(
    contribution: FlowStepContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  /**
   * @description Register a theme contribution
   * @param {ThemeContribution} contribution - the theme.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} the entry disposer.
   * @method
   * @memberOf ContributionRegistry
   */
  registerTheme(
    contribution: ThemeContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  /**
   * @description Register a locale-namespace contribution
   * @param {LocaleNamespaceContribution} contribution - the locale namespace.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} the entry disposer.
   * @method
   * @memberOf ContributionRegistry
   */
  registerLocaleNamespace(
    contribution: LocaleNamespaceContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  /**
   * @description Register a build-time generator contribution
   * @param {GeneratorContribution} contribution - the generator.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} the entry disposer.
   * @method
   * @memberOf ContributionRegistry
   */
  registerGenerator(
    contribution: GeneratorContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  registerSurface(
    entry: PluginSurfaceEntry,
    options: PluginSurfaceRegistrationOptions = {}
  ): () => void {
    if (!entry || typeof entry !== "object") {
      throw new HarnessError(
        "A plugin surface entry object is required",
        "ContributionValidationError",
        400
      );
    }
    const surface = nonEmpty(entry.surface);
    const id = nonEmpty(entry.id);
    if (!surface) {
      throw new HarnessError(
        "A plugin surface entry requires a non-empty surface",
        "ContributionValidationError",
        400
      );
    }
    if (!id) {
      throw new HarnessError(
        "A plugin surface entry requires a non-empty id",
        "ContributionValidationError",
        400
      );
    }
    const declaredPluginId = nonEmpty(entry.pluginId);
    if (
      options.pluginId &&
      declaredPluginId &&
      declaredPluginId !== options.pluginId
    ) {
      throw new HarnessError(
        `Surface "${surface}:${id}" claims pluginId "${declaredPluginId}" but was registered by "${options.pluginId}"`,
        "ContributionOwnershipError",
        403
      );
    }
    const owner = options.pluginId ?? declaredPluginId;
    const derived = deriveSurface({
      ...entry,
      surface,
      id,
      ...(owner ? { pluginId: owner } : {}),
    });
    const key = surfaceKey(derived, owner);
    const existing = this.surfaceEntries.get(key);
    const normalized =
      existing &&
      !derived.description &&
      existing.entry.description
        ? { ...derived, description: existing.entry.description }
        : derived;
    if (
      existing &&
      JSON.stringify(existing.entry) === JSON.stringify(normalized)
    ) {
      return () => undefined;
    }
    const stored: SurfaceEntry = { entry: normalized, pluginId: normalized.pluginId };
    this.surfaceEntries.set(key, stored);
    this.publish(existing ? [] : [key], existing ? [key] : [], []);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.surfaceEntries.get(key) !== stored) return;
      this.surfaceEntries.delete(key);
      this.publish([], [], [key]);
    };
  }

  surfaces(pluginId?: string): PluginSurfaceEntry[] {
    return [...this.surfaceEntries.values()]
      .filter((stored) => !pluginId || stored.pluginId === pluginId)
      .map((stored) => stored.entry)
      .sort((left, right) => {
        const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
        const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        if (left.surface !== right.surface) {
          return left.surface.localeCompare(right.surface);
        }
        return left.id.localeCompare(right.id);
      });
  }

  /**
   * @description Register an LLM provider contribution
   * @summary Provider ids are unique across plugins; re-registering the same
   * provider with an identical public descriptor is a no-op. A contribution
   * that declares a different `pluginId` than the registering plugin fails with
   * `ContributionOwnershipError`.
   * @param {LlmProviderContribution} contribution - the provider to register.
   * @param {ContributionRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} disposer that restores the prior provider.
   * @throws {HarnessError} `ContributionOwnershipError` on an ownership conflict.
   * @method
   * @memberOf ContributionRegistry
   */
  registerLlmProvider(
    contribution: LlmProviderContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    if (!contribution || typeof contribution !== "object") {
      throw new Error("An LLM provider contribution object is required");
    }
    const id = typeof contribution.id === "string" ? contribution.id.trim() : "";
    if (!id) {
      throw new Error("An LLM provider contribution requires a non-empty id");
    }
    if (!Array.isArray(contribution.models) || !contribution.models.length) {
      throw new Error(
        `LLM provider contribution "${id}" requires at least one model`
      );
    }
    const declaredPluginId =
      typeof contribution.pluginId === "string" && contribution.pluginId.length
        ? contribution.pluginId
        : undefined;
    if (
      options.pluginId &&
      declaredPluginId &&
      declaredPluginId !== options.pluginId
    ) {
      throw new HarnessError(
        `LLM provider "${id}" claims pluginId "${declaredPluginId}" but was registered by "${options.pluginId}"`,
        "ContributionOwnershipError",
        403
      );
    }
    const owner = options.pluginId ?? declaredPluginId;
    const normalized: LlmProviderContribution = {
      ...contribution,
      id,
      models: [...new Set(contribution.models)],
      ...(owner ? { pluginId: owner } : {}),
    };
    const existing = this.llmProviderEntries.get(id);
    if (
      existing &&
      existing.pluginId === normalized.pluginId &&
      JSON.stringify(publicLlmProvider(existing)) ===
        JSON.stringify(publicLlmProvider(normalized))
    ) {
      return () => undefined;
    }
    const key = `llm-provider:${id}`;
    this.llmProviderEntries.set(id, normalized);
    if (existing) {
      this.publish([], [key], []);
    } else {
      this.publish([key], [], []);
    }
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.llmProviderEntries.get(id) !== normalized) return;
      if (existing) this.llmProviderEntries.set(id, existing);
      else this.llmProviderEntries.delete(id);
      this.publish([], [], [key]);
    };
  }

  /**
   * @description Public LLM provider descriptors, optionally scoped to one plugin
   * @param {string} [pluginId] - only return providers owned by this plugin.
   * @return {LlmProviderDescriptor[]} descriptors sorted by order then id.
   */
  llmProviders(pluginId?: string): LlmProviderDescriptor[] {
    return [...this.llmProviderEntries.values()]
      .filter((entry) => !pluginId || entry.pluginId === pluginId)
      .sort((left, right) => {
        const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
        const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        return left.id.localeCompare(right.id);
      })
      .map(publicLlmProvider);
  }

  /**
   * @description Every contribution, optionally scoped to one plugin
   * @param {string} [pluginId] - only return contributions owned by this plugin.
   * @return {AnyPluginContribution[]} contributions sorted by order then id.
   */
  contributions(pluginId?: string): AnyPluginContribution[] {
    const list = [...this.entries.values()]
      .filter((entry) => !pluginId || entry.pluginId === pluginId)
      .map((entry) => entry.contribution);
    return ordered(list);
  }

  /**
   * @description Every contribution of one kind across all plugins
   * @summary Base kinds resolve to their typed array; any other string is an
   * open kind and resolves through {@link ContributionCatalog.byKind}.
   * @param {string} kind - the contribution kind to select.
   * @return {AnyPluginContribution[]} matching contributions.
   */
  contributionsOfKind<K extends PluginContributionKind>(
    kind: K
  ): PluginContributionOfKind<K>[];
  contributionsOfKind(kind: string): OpenContribution[];
  contributionsOfKind(kind: string): AnyPluginContribution[] {
    return this.contributions().filter((entry) => entry.kind === kind);
  }

  /**
   * @description Full revisioned catalog snapshot
   * @return {ContributionCatalog} contributions grouped by kind plus the revision.
   */
  catalog(): ContributionCatalog {
    const list = this.contributions();
    const base = list.filter(isBaseContribution);
    const byKind: Record<string, OpenContribution[]> = {};
    for (const entry of list) {
      if (isBaseContribution(entry)) continue;
      const bucket = (byKind[entry.kind] ??= []);
      bucket.push(entry as OpenContribution);
    }
    return {
      catalogRevision: this.revision,
      panels: base.filter(
        (entry): entry is PanelContribution => entry.kind === "panel"
      ),
      pages: base.filter(
        (entry): entry is PageContribution => entry.kind === "page"
      ),
      flow: base.filter(
        (entry): entry is FlowStepContribution => entry.kind === "flow"
      ),
      theme: base.filter(
        (entry): entry is ThemeContribution => entry.kind === "theme"
      ),
      locales: base.filter(
        (entry): entry is LocaleNamespaceContribution => entry.kind === "locale"
      ),
      generators: base.filter(
        (entry): entry is GeneratorContribution => entry.kind === "generator"
      ),
      byKind,
      llmProviders: this.llmProviders(),
      surfaces: this.surfaces(),
    };
  }

  /**
   * @description Select one contribution kind from a catalog snapshot
   * @summary Base kinds read their typed array; any other string reads the
   * open {@link ContributionCatalog.byKind} map.
   * @param {ContributionCatalog} catalog - the snapshot to read.
   * @param {string} kind - the contribution kind to select.
   * @return {AnyPluginContribution[]} the matching entries.
   */
  catalogOfKind<K extends PluginContributionKind>(
    catalog: ContributionCatalog,
    kind: K
  ): PluginContributionOfKind<K>[];
  catalogOfKind(
    catalog: ContributionCatalog,
    kind: string
  ): OpenContribution[];
  catalogOfKind(
    catalog: ContributionCatalog,
    kind: string
  ): AnyPluginContribution[] {
    if (kind in CATALOG_KEYS) {
      return catalog[CATALOG_KEYS[kind as PluginContributionKind]] as
        | PluginContributionOfKind<PluginContributionKind>[]
        | AnyPluginContribution[];
    }
    return catalog.byKind[kind] ?? [];
  }

  /**
   * @description Remove every contribution and publish one removal delta
   */
  clear(): void {
    const removed = [...this.entries.keys()];
    const removedSurfaces = [...this.surfaceEntries.keys()];
    const removedProviders = [...this.llmProviderEntries.keys()].map(
      (id) => `llm-provider:${id}`
    );
    if (
      !removed.length &&
      !removedSurfaces.length &&
      !removedProviders.length
    ) {
      return;
    }
    this.entries.clear();
    this.surfaceEntries.clear();
    this.llmProviderEntries.clear();
    this.publish([...removed, ...removedSurfaces, ...removedProviders], [], []);
  }

  /**
   * @description Clear the catalog and forget the last published delta
   */
  dispose(): void {
    this.clear();
    this.lastChange = undefined;
  }

  /**
   * @description Shared registration path for every contribution kind
   * @summary Validates the contribution, enforces `pluginId` ownership,
   * partitions the catalog key by owner, and publishes the delta. Re-registering
   * an identical entry is a no-op.
   * @param {AnyPluginContribution} contribution - the contribution to store.
   * @param {string} [pluginId] - the registering plugin id.
   * @return {function(): void} the entry disposer.
   * @throws {HarnessError} `ContributionOwnershipError` on an ownership conflict.
   */
  private store(
    contribution: AnyPluginContribution,
    pluginId?: string
  ): () => void {
    if (!contribution || typeof contribution !== "object") {
      throw new Error("A plugin contribution object is required");
    }
    if (typeof contribution.id !== "string" || !contribution.id.length) {
      throw new Error("A plugin contribution requires a non-empty id");
    }
    if (
      typeof contribution.kind !== "string" ||
      !contribution.kind.length
    ) {
      throw new Error("A plugin contribution requires a non-empty kind");
    }
    const declaredPluginId =
      typeof contribution.pluginId === "string" && contribution.pluginId.length
        ? contribution.pluginId
        : undefined;
    if (pluginId && declaredPluginId && declaredPluginId !== pluginId) {
      throw new HarnessError(
        `Contribution "${contribution.kind}:${contribution.id}" claims pluginId "${declaredPluginId}" but was registered by "${pluginId}"`,
        "ContributionOwnershipError",
        403
      );
    }
    const owner = pluginId ?? declaredPluginId;
    const normalized: AnyPluginContribution = {
      ...contribution,
      ...(owner ? { pluginId: owner } : {}),
    };
    const key = contributionKey(normalized, owner);
    const existing = this.entries.get(key);
    if (
      existing &&
      existing.pluginId === normalized.pluginId &&
      JSON.stringify(existing.contribution) === JSON.stringify(normalized)
    ) {
      return () => undefined;
    }
    const entry: ContributionEntry = {
      contribution: normalized,
      pluginId: normalized.pluginId,
    };
    this.entries.set(key, entry);
    if (existing) {
      this.publish([], [key], []);
    } else {
      this.publish([key], [], []);
    }
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.entries.get(key) !== entry) return;
      this.entries.delete(key);
      this.publish([], [], [key]);
    };
  }

  /**
   * @description Announce a catalogue change with no contribution added or removed
   * @summary Open command menus reload on it, for commands that live outside
   * the registry (command files).
   * @return {void}
   */
  touch(): void {
    this.publish([], [], []);
  }

  private publish(added: string[], updated: string[], removed: string[]): void {
    this.revision += 1;
    const change: ContributionCatalogChange = {
      id: `catalog:${this.revision}`,
      rev: this.revision,
      ids: { added, updated, removed },
      ts: Date.now(),
    };
    this.lastChange = change;
    for (const listener of [...this.listeners]) {
      try {
        listener(change, this.catalog());
      } catch {
        // a listener must not break catalog publication
      }
    }
    if (!this.bus) return;
    void this.bus
      .dispatch<ContributionCatalogChange>(PLUGIN_CATALOG_CHANNEL, change)
      .catch(() => undefined);
  }
}
