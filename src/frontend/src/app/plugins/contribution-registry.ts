import {
  Injectable,
  OnDestroy,
  computed,
  inject,
  signal,
} from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { SESSION_ACTIVITY_KIND } from "@decaf-ts/ui-decorators/plugin";
import type {
  FlowPhase,
  FlowStepContribution,
  LocaleNamespaceContribution,
  PageContribution,
  PanelContribution,
  PluginContribution,
  SessionActivityContribution,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type {
  HarnessContributionCatalog,
  HarnessSseFrame,
} from "../services/harness-api.client";
import {
  HarnessApiClient,
  parseSseChunk,
  resolveHarnessApiToken,
} from "../services/harness-api.client";
import { asError } from "../utils/errors";
import {
  PluginUiModuleLoader,
  type PluginComponentConstructor,
} from "./plugin-module-loader";
import { pluginSlotMatches } from "./slot-vocabulary";

/** How confidently a contribution component can be resolved for rendering. */
export type ContributionResolutionState =
  | "ready"
  | "loading"
  | "unavailable";

/** A contribution paired with the component constructor the outlet must render. */
export interface ResolvedContribution<T extends PluginContribution> {
  contribution: T;
  component?: PluginComponentConstructor;
  state: ContributionResolutionState;
  error?: Error;
}

interface LocalContribution {
  contribution: PluginContribution;
  component?: PluginComponentConstructor;
}

interface CatalogStreamState {
  status: "idle" | "connecting" | "connected" | "blocked" | "disposed";
  attempts: number;
}

type ReconnectTimer = ReturnType<typeof setTimeout>;

const EMPTY_CATALOG: HarnessContributionCatalog = {
  catalogRevision: 0,
  panels: [],
  pages: [],
  flow: [],
  theme: [],
  locales: [],
  llmProviders: [],
};

const RECONNECT_DELAYS_MS = [500, 2000, 5000, 30000];

function contributionKey(contribution: PluginContribution): string {
  return `${contribution.kind}:${contribution.id}`;
}

function ordered<T extends PluginContribution>(items: T[]): T[] {
  return [...items].sort((left, right) => {
    const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    const leftWeight =
      (left as { weight?: number }).weight ?? Number.MIN_SAFE_INTEGER;
    const rightWeight =
      (right as { weight?: number }).weight ?? Number.MIN_SAFE_INTEGER;
    if (leftWeight !== rightWeight) return rightWeight - leftWeight;
    return left.id.localeCompare(right.id);
  });
}

/**
 * @description Client-plane contribution registry.
 * @summary Fetches the revisioned catalog from `GET /plugins/ui-contributions`,
 * subscribes to the `plugin.catalog` SSE channel, reconciles by revision, and
 * exposes signal-backed views the slot/page/overlay outlets render. Local
 * (build-time) contributions are merged with dynamic plugin contributions;
 * disabling a plugin removes its entries and the outlets re-render.
 *
 * The registry owns every listener and timer it creates. `dispose()` aborts the
 * SSE stream, clears the reconnect timer, removes the visibility listener, and
 * releases the dynamic module cache, so a dynamic load/dispose cycle leaves no
 * dangling listener or timer.
 * @class ContributionRegistry
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class ContributionRegistry implements OnDestroy {
  private readonly api = inject(HarnessApiClient);
  private readonly loader = inject(PluginUiModuleLoader);
  private readonly log = Logging.for("ContributionRegistry");

  private readonly catalogSignal = signal<HarnessContributionCatalog>(EMPTY_CATALOG);
  private readonly localSignal = signal<readonly LocalContribution[]>([]);
  private readonly moduleRevisionSignal = signal(0);
  private readonly streamStateSignal = signal<CatalogStreamState>({
    status: "idle",
    attempts: 0,
  });

  private readonly knownPluginIds = new Set<string>();
  private started = false;
  private disposed = false;
  private refreshInFlight?: Promise<void>;
  private streamController?: AbortController;
  private reconnectTimer?: ReconnectTimer;
  private reconnectAttempt = 0;
  private lastEventId?: string;
  private visibilityTarget?: Document;
  private readonly onVisibilityChange = (): void => {
    if (this.visibilityTarget?.visibilityState === "visible") {
      void this.refresh("visibility");
    }
  };

  /** The last applied contribution catalog. */
  readonly catalog = this.catalogSignal.asReadonly();

  /** Current catalog revision, or `0` before the first fetch. */
  readonly catalogRevision = computed(() => this.catalogSignal().catalogRevision);

  /** Signal bumped after local registration and dynamic module state changes. */
  readonly changeTick = computed(
    () => this.localSignal().length + this.moduleRevisionSignal(),
  );

  /** Current catalog SSE stream state. */
  readonly streamState = this.streamStateSignal.asReadonly();

  private readonly changeListeners = new Set<() => void>();

  /**
   * @description Subscribes to catalog, local, and module changes.
   * @param {function(): void} listener - invoked after the registry state changes.
   * @return {function(): void} an idempotent unsubscribe function.
   * @method
   */
  onChange(listener: () => void): () => void {
    if (this.disposed) return () => undefined;
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  private notifyChanges(): void {
    for (const listener of [...this.changeListeners]) {
      try {
        listener();
      } catch (error) {
        this.log.warn(
          `Contribution listener failed: ${asError(error).message}`,
        );
      }
    }
  }

  ngOnDestroy(): void {
    this.dispose();
  }

  /**
   * @description Starts catalog loading and the `plugin.catalog` subscription.
   * @summary Safe to call more than once; the first call wins. The initial
   * catalog fetch is non-blocking so a slow or absent server never stalls the
   * Angular bootstrap.
   * @return {Promise<void>} resolves after the initial fetch settles.
   * @method
   */
  async start(): Promise<void> {
    if (this.started || this.disposed) return;
    this.started = true;
    this.attachVisibilityListener();
    this.openCatalogStream();
    await this.refresh("start");
  }

  /**
   * @description Refreshes the catalog from the server.
   * @summary Sends the current revision so an unchanged catalog answers `304`
   * and leaves the in-memory signal untouched. Concurrent calls share one
   * request.
   * @param {string} [reason] - a log-friendly reason for the refresh.
   * @return {Promise<void>} resolves when the request settles.
   * @method
   */
  refresh(reason = "manual"): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.refreshInFlight) return this.refreshInFlight;
    const current = this.catalogSignal().catalogRevision;
    this.refreshInFlight = this.api
      .uiContributions(current > 0 ? current : undefined)
      .then((catalog) => {
        if (!catalog || this.disposed) return;
        this.applyCatalog(catalog);
      })
      .catch((error: unknown) => {
        this.log.warn(
          `Contribution catalog refresh (${reason}) failed: ${
            asError(error).message
          }`,
        );
      })
      .finally(() => {
        this.refreshInFlight = undefined;
      });
    return this.refreshInFlight;
  }

  /**
   * @description Registers a build-time contribution.
   * @summary Used by compiled plugins and the sample contribution set. The
   * optional component constructor bypasses name lookup; when omitted, the
   * registry resolves the contribution's `component` name from a static or
   * dynamically loaded module.
   * @param {PluginContribution} contribution - the contribution metadata.
   * @param {PluginComponentConstructor} [component] - the bootstrapped component/model.
   * @return {function(): void} an idempotent disposer that unregisters the contribution.
   * @method
   */
  registerLocal(
    contribution: PluginContribution,
    component?: PluginComponentConstructor,
  ): () => void {
    if (this.disposed) return () => undefined;
    const entry: LocalContribution = { contribution, component };
    const key = contributionKey(contribution);
    this.localSignal.update((current) => {
      const next = current.filter(
        (item) => contributionKey(item.contribution) !== key,
      );
      next.push(entry);
      return next;
    });
    this.notifyChanges();
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.localSignal.update((current) =>
        current.filter(
          (item) =>
            !(
              contributionKey(item.contribution) === key &&
              item.contribution === contribution
            ),
        ),
      );
      this.notifyChanges();
    };
  }

  /**
   * @description Resolves panels that belong to an outlet slot.
   * @summary Merges catalog and local contributions, matches the frozen v1 slot
   * (including dotted descendants), and orders by `order`, then `weight`, then
   * id. The returned list exposes resolution state so outlets can isolate a
   * single failing contribution.
   * @param {string} slot - the outlet slot key.
   * @return {Array<ResolvedContribution<PanelContribution>>} the ordered panels.
   * @method
   */
  panelsForSlot(slot: string): ResolvedContribution<PanelContribution>[] {
    const panels = [
      ...this.catalogSignal().panels,
      ...this.localEntriesOfKind<PanelContribution>("panel"),
    ].filter((contribution) => pluginSlotMatches(contribution.slot, slot));
    return ordered(panels).map((contribution) =>
      this.resolve(contribution),
    );
  }

  /**
   * @description Resolves a contributed page by id or normalized path.
   * @param {string | undefined} target - a page id, route path, or current URL.
   * @return {Array<ResolvedContribution<PageContribution>>} matching pages.
   * @method
   */
  pagesFor(target: string | undefined): ResolvedContribution<PageContribution>[] {
    if (!target) return [];
    const normalized = normalizePagePath(target);
    const pages = [
      ...this.catalogSignal().pages,
      ...this.localEntriesOfKind<PageContribution>("page"),
    ].filter((contribution) => {
      if (contribution.id === target) return true;
      if (contribution.component === target) return true;
      return normalizePagePath(contribution.path) === normalized;
    });
    return ordered(pages).map((contribution) => this.resolve(contribution));
  }

  /**
   * @description Resolves host settings-section contributions.
   * @summary Open-kind `settingsSection` entries live in the catalog's
   * `byKind` map (they are not one of the five base contribution kinds).
   * The settings page mounts every enabled plugin's section through the same
   * contribution renderer used by pages and panels, so a contributed screen
   * such as the projects settings is reachable without a bespoke route.
   * @return {Array<ResolvedContribution<PluginContribution>>} ordered sections.
   * @method
   */
  settingsSections(): ResolvedContribution<PluginContribution>[] {
    const catalog = this.catalogSignal();
    const sections = [
      ...((catalog.byKind?.["settingsSection"] ?? []) as unknown[]),
      ...this.localSignal()
        .map((entry) => entry.contribution)
        .filter(
          (contribution) =>
            (contribution.kind as string) === "settingsSection",
        ),
    ] as PluginContribution[];
    return ordered(sections).map((contribution) =>
      this.resolve(contribution),
    );
  }

  /**
   * @description Resolves enabled `session-activity` contributions.
   * @summary The additive D6/P3-3 kind is an open kind, so its entries live in
   * the catalog's `byKind` map and in local build-time registrations. A
   * disabled plugin simply stops publishing its entry, so the result is empty
   * and the Session panel renders no Activities group; there is no placeholder.
   * Entries are keyed by `pluginId:id` (a local registration overrides a
   * catalog entry with the same key) and ordered by `order` then key.
   * @return {SessionActivityContribution[]} ordered activity contributions.
   * @method
   */
  sessionActivities(): SessionActivityContribution[] {
    const catalog = this.catalogSignal();
    const merged = new Map<string, SessionActivityContribution>();
    const add = (entry: unknown): void => {
      if (!entry || typeof entry !== "object") return;
      const contribution = entry as SessionActivityContribution;
      if (
        contribution.kind !== SESSION_ACTIVITY_KIND ||
        typeof contribution.id !== "string"
      ) {
        return;
      }
      const key = `${contribution.pluginId ?? "local"}:${contribution.id}`;
      merged.set(key, contribution);
    };
    for (const entry of catalog.byKind?.[SESSION_ACTIVITY_KIND] ?? []) {
      add(entry);
    }
    for (const entry of this.localSignal()) {
      add(entry.contribution);
    }
    return [...merged.values()].sort((left, right) => {
      const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      const leftKey = `${left.pluginId ?? "local"}:${left.id}`;
      const rightKey = `${right.pluginId ?? "local"}:${right.id}`;
      return leftKey.localeCompare(rightKey);
    });
  }

  /**
   * @description Resolves flow steps for a lifecycle phase.
   * @param {FlowPhase} phase - the lifecycle phase.
   * @return {Array<ResolvedContribution<FlowStepContribution>>} ordered steps.
   * @method
   */
  flowForPhase(
    phase: FlowPhase,
  ): ResolvedContribution<FlowStepContribution>[] {
    const steps = [
      ...this.catalogSignal().flow,
      ...this.localEntriesOfKind<FlowStepContribution>("flow"),
    ].filter((contribution) => contribution.phase === phase);
    return ordered(steps).map((contribution) => this.resolve(contribution));
  }

  /** All theme contributions from the catalog and local registrations. */
  themes(): ThemeContribution[] {
    return ordered([
      ...this.catalogSignal().theme,
      ...this.localEntriesOfKind<ThemeContribution>("theme"),
    ]);
  }

  /** All locale namespace contributions from the catalog and local registrations. */
  localeNamespaces(): LocaleNamespaceContribution[] {
    return ordered<LocaleNamespaceContribution>([
      ...this.catalogSignal().locales,
      ...this.localEntriesOfKind<LocaleNamespaceContribution>("locale"),
    ]);
  }

  /**
   * @description Resolves the renderable constructor for a contribution.
   * @param {PluginContribution} contribution - the contribution metadata.
   * @return {ResolvedContribution<PluginContribution>} the resolution result.
   * @method
   */
  resolve<T extends PluginContribution>(
    contribution: T,
  ): ResolvedContribution<T> {
    const key = contributionKey(contribution);
    const local = this.localSignal().find(
      (item) =>
        contributionKey(item.contribution) === key &&
        item.contribution === contribution,
    );
    if (local?.component) {
      return { contribution, component: local.component, state: "ready" };
    }
    const pluginId = contribution.pluginId;
    const componentName = (contribution as { component?: string }).component;
    const component = this.loader.resolve(pluginId, componentName);
    if (component) {
      return { contribution, component, state: "ready" };
    }
    if (pluginId && this.loader.isLoading(pluginId)) {
      return { contribution, state: "loading" };
    }
    const error = pluginId ? this.loader.failure(pluginId) : undefined;
    return { contribution, state: "unavailable", error };
  }

  /**
   * @description Answers whether a dynamic plugin module is still loading.
   * @param {string} pluginId - the plugin id.
   * @return {boolean} `true` while the import is in flight.
   * @method
   */
  isPluginLoading(pluginId: string | undefined): boolean {
    return !!pluginId && this.loader.isLoading(pluginId);
  }

  /**
   * @description Releases every listener, timer, local entry, and module cache.
   * @return {void}
   * @method
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.started = false;
    this.streamController?.abort();
    this.streamController = undefined;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    if (this.visibilityTarget) {
      this.visibilityTarget.removeEventListener(
        "visibilitychange",
        this.onVisibilityChange,
      );
      this.visibilityTarget = undefined;
    }
    this.knownPluginIds.clear();
    this.localSignal.set([]);
    this.loader.dispose();
    this.streamStateSignal.set({ status: "disposed", attempts: 0 });
    this.notifyChanges();
    this.changeListeners.clear();
  }

  private localEntriesOfKind<T extends PluginContribution>(
    kind: PluginContribution["kind"],
  ): T[] {
    return this.localSignal()
      .map((entry) => entry.contribution)
      .filter(
        (contribution): contribution is T => contribution.kind === kind,
      );
  }

  private applyCatalog(catalog: HarnessContributionCatalog): void {
    if (this.disposed) return;
    const current = this.catalogSignal().catalogRevision;
    if (catalog.catalogRevision < current) return;
    if (catalog.catalogRevision === current && current !== 0) {
      this.catalogSignal.set(catalog);
      this.notifyChanges();
      return;
    }
    this.catalogSignal.set(catalog);
    this.notifyChanges();
    void this.hydrateModules(catalog);
  }

  /**
   * @description Hydrates and unloads plugin modules to match the catalog.
   * @summary Collects plugin ids from the five base contribution kinds plus
   * every open-kind entry in `catalog.byKind` (e.g. `settingsSection`), so a
   * plugin that only contributes an open-kind section is still loaded and kept
   * alive. Plugins no longer referenced by any contribution are unloaded.
   * @param {HarnessContributionCatalog} catalog - the catalog revision to sync.
   * @return {Promise<void>} resolves once all required modules are loaded.
   * @method
   */
  private async hydrateModules(
    catalog: HarnessContributionCatalog,
  ): Promise<void> {
    if (this.disposed) return;
    const pluginIds = new Set<string>();
    const openContributions = Object.values(catalog.byKind ?? {}).flat();
    for (const contribution of [
      ...catalog.panels,
      ...catalog.pages,
      ...catalog.flow,
      ...catalog.theme,
      ...catalog.locales,
      ...openContributions,
    ]) {
      const pluginId = (contribution as { pluginId?: string }).pluginId;
      if (pluginId) pluginIds.add(pluginId);
    }
    for (const pluginId of [...this.knownPluginIds]) {
      if (!pluginIds.has(pluginId)) {
        this.loader.unload(pluginId);
        this.knownPluginIds.delete(pluginId);
      }
    }
    const loads = [...pluginIds].map(async (pluginId) => {
      this.knownPluginIds.add(pluginId);
      await this.loader.load(pluginId, catalog.catalogRevision);
    });
    if (loads.length) {
      await Promise.all(loads);
      if (!this.disposed) {
        this.moduleRevisionSignal.update((value) => value + 1);
      }
    }
  }

  private attachVisibilityListener(): void {
    const documentRef = (globalThis as unknown as { document?: Document }).document;
    if (!documentRef?.addEventListener) return;
    this.visibilityTarget = documentRef;
    documentRef.addEventListener("visibilitychange", this.onVisibilityChange);
  }

  private catalogStreamUrl(): string {
    return `${this.api.baseUrl}/sse/catalog/stream`;
  }

  private openCatalogStream(): void {
    if (this.disposed) return;
    const fetchImpl = (globalThis as unknown as { fetch?: typeof fetch }).fetch;
    if (!fetchImpl) {
      this.streamStateSignal.set({
        status: "blocked",
        attempts: this.reconnectAttempt,
      });
      return;
    }
    const controller = new AbortController();
    this.streamController = controller;
    this.streamStateSignal.set({
      status: "connecting",
      attempts: this.reconnectAttempt,
    });
    void this.consumeCatalogStream(fetchImpl, controller);
  }

  private async consumeCatalogStream(
    fetchImpl: typeof fetch,
    controller: AbortController,
  ): Promise<void> {
    let connected = false;
    try {
      const headers: Record<string, string> = {
        Accept: "text/event-stream",
      };
      const token = resolveHarnessApiToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      if (this.lastEventId) headers["Last-Event-Id"] = this.lastEventId;
      const response = await fetchImpl(this.catalogStreamUrl(), {
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok || !response.body) {
        throw new Error(`catalog stream status ${response.status}`);
      }
      connected = true;
      this.reconnectAttempt = 0;
      this.streamStateSignal.set({ status: "connected", attempts: 0 });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf("\n\n");
          while (boundary >= 0) {
            const chunk = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            this.handleCatalogFrame(parseSseChunk(chunk));
            boundary = buffer.indexOf("\n\n");
          }
        }
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // The stream may already be closed; releasing is best effort.
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        this.log.debug(
          `Catalog stream ${connected ? "failed" : "did not connect"}: ${
            asError(error).message
          }`,
        );
      }
    } finally {
      if (this.streamController === controller) this.streamController = undefined;
      if (!controller.signal.aborted && !this.disposed) {
        this.scheduleReconnect();
      }
    }
  }

  private handleCatalogFrame(frame: HarnessSseFrame | null): void {
    if (!frame) return;
    if (frame.id) this.lastEventId = frame.id;
    if (frame.channel !== "plugin.catalog") return;
    const revision = Number(frame.data?.["rev"]);
    if (!Number.isFinite(revision)) {
      void this.refresh("catalog-frame");
      return;
    }
    if (revision <= this.catalogSignal().catalogRevision) return;
    void this.refresh("catalog-frame");
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    const delay =
      RECONNECT_DELAYS_MS[
        Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)
      ];
    this.reconnectAttempt += 1;
    this.streamStateSignal.set({
      status: "connecting",
      attempts: this.reconnectAttempt,
    });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.openCatalogStream();
    }, delay);
  }
}

function normalizePagePath(path: string): string {
  const withoutQuery = path.split(/[?#]/)[0];
  if (!withoutQuery) return "/";
  const withLeading = withoutQuery.startsWith("/")
    ? withoutQuery
    : `/${withoutQuery}`;
  return withLeading.length > 1
    ? withLeading.replace(/\/+$/, "") || "/"
    : withLeading;
}
