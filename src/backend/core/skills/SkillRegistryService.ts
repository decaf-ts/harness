import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { asHarnessError, HarnessError } from "../../../shared/errors";
import {
  DEFAULT_SKILL_INVOCATION_POLICY,
  SKILL_NAME_PATTERN,
  isSkillName,
  type SkillCatalogEntry,
  type SkillInvocationPolicy,
} from "../../../shared/skills";
import {
  DEFAULT_SKILL_PREFERENCES,
  type SkillPreferences,
} from "../../../shared/settings";
import { EventBus } from "../events/EventBus";

export { SKILL_NAME_PATTERN, isSkillName };

/**
 * @description Event dispatched whenever the skill catalog may have changed
 * @summary Published after provider registration or disposal, after a
 * successful save, after preferences change, and by the registry when a
 * provider fails to discover. The payload includes the current `revision`;
 * provider-discovery failures also carry `provider` and `error`. Dispatch
 * failures are ignored.
 * @const SKILLS_CHANGE_EVENT
 * @category Skills
 */
export const SKILLS_CHANGE_EVENT = "skills/change";

/**
 * @description Storage layer a skill belongs to
 * @summary `project` roots live with the workspace, `project-agents` come from
 * the project `.agents` root, `custom` roots are configured, `user` roots are
 * shared from the harness home, and `user-agents` come from `~/.agents`.
 * Lower layer ranks win when the same skill name appears more than once.
 * @typedef SkillLayer
 * @category Skills
 */
export type SkillLayer =
  | "project"
  | "project-agents"
  | "custom"
  | "user"
  | "user-agents";

/**
 * @description All skill layers in priority order
 * @summary Ordered from highest priority (`project`) to lowest (`user-agents`).
 * Used as the default layer list when a provider does not declare its own.
 * @const {Array<SkillLayer>} SKILL_LAYERS
 * @category Skills
 */
export const SKILL_LAYERS: readonly SkillLayer[] = [
  "project",
  "project-agents",
  "custom",
  "user",
  "user-agents",
];

/**
 * @description Layers a skill may be written to
 * @summary `POST /skills/:name` and `save()` only write to `project`, `custom`
 * and `user`. The `project-agents` and `user-agents` roots are read-only
 * sources.
 * @const {Array<SkillLayer>} WRITABLE_SKILL_LAYERS
 * @category Skills
 */
export const WRITABLE_SKILL_LAYERS: readonly SkillLayer[] = [
  "project",
  "custom",
  "user",
];

/**
 * @description Numeric precedence for each skill layer
 * @summary Lower ranks win during catalog resolution: project is `100`,
 * project-agents `200`, custom `300`, user `400`, and user-agents `500`. A
 * candidate may override the layer rank with its own `rank` value.
 * @const {Record<string, number>} SKILL_LAYER_RANK
 * @category Skills
 */
export const SKILL_LAYER_RANK: Record<SkillLayer, number> = {
  project: 100,
  "project-agents": 200,
  custom: 300,
  user: 400,
  "user-agents": 500,
};

/**
 * @description Type guard for a skill layer value
 * @summary Returns `true` for any of the five {@link SkillLayer} values.
 * @param {unknown} value - the value to test.
 * @return {boolean} true when the value is a {@link SkillLayer}.
 * @function isSkillLayer
 * @category Skills
 */
export function isSkillLayer(value: unknown): value is SkillLayer {
  return (
    typeof value === "string" &&
    (SKILL_LAYERS as readonly string[]).includes(value)
  );
}

/**
 * @description Type guard for a writable skill layer
 * @summary Returns `true` only for `project`, `custom` and `user`; the
 * `project-agents` and `user-agents` sources are never write targets.
 * @param {unknown} value - the value to test.
 * @return {boolean} true when the layer accepts skill writes.
 * @function isWritableSkillLayer
 * @category Skills
 */
export function isWritableSkillLayer(value: unknown): value is SkillLayer {
  return (
    typeof value === "string" &&
    (WRITABLE_SKILL_LAYERS as readonly string[]).includes(value)
  );
}

/**
 * @description Error raised by skill registry and provider operations
 * @summary Extends {@link HarnessError}; carries the decaf HTTP status code and
 * a stable error name. Registry lookups and saves use `SKILL_NOT_FOUND` (404),
 * `SKILL_NOT_MODEL_INVOCABLE` (403) and `SKILL_SAVE_UNAVAILABLE` (501), while
 * validation failures default to a 500 code.
 * @class SkillError
 * @category Skills
 * @extends HarnessError
 * @example
 * ```typescript
 * throw new SkillError("Skill \"missing\" is unknown", "SKILL_NOT_FOUND", 404);
 * ```
 */
export class SkillError extends HarnessError {
  /**
   * @description Create a skill error
   * @param {string} msg - the human-readable failure message.
   * @param {string} [name] - stable error name; defaults to `SkillError`.
   * @param {number} [code] - HTTP status code; defaults to `500`.
   * @category Skills
   */
  constructor(msg: string, name = "SkillError", code = 500) {
    super(msg, name, code);
  }
}

/**
 * @description Catalog entry describing an available skill
 * @summary Carries the identity, description, owning layer, optional source
 * path, and invocation policy. Catalog results are de-duplicated winners, one
 * entry per skill name.
 * @interface SkillSummary
 * @category Skills
 * @extends SkillCatalogEntry
 */
export interface SkillSummary extends SkillCatalogEntry {
  /** Layer that won catalog resolution for this name. */
  source: SkillLayer;
  /** Who may invoke the skill. */
  invocation: SkillInvocationPolicy;
}

/**
 * @description Skill discovered by a provider before catalog resolution
 * @summary Extends {@link SkillSummary} with an optional explicit rank and an
 * optional invocation policy. A lower rank wins; when `rank` is omitted the
 * registry uses {@link SKILL_LAYER_RANK} for the candidate's `source` layer.
 * A missing invocation policy reads as model- and user-invocable.
 * @interface SkillCandidate
 * @category Skills
 */
export interface SkillCandidate extends Omit<SkillSummary, "invocation"> {
  /** Optional precedence override; lower values win. */
  rank?: number;
  /** Optional invocation policy; omitted keys default to invocable. */
  invocation?: SkillInvocationPolicy;
}

/**
 * @description Full skill content returned by a provider load
 * @summary Extends {@link SkillSummary} with the skill body. The registry
 * returns the winning provider's content unchanged.
 * @interface SkillContent
 * @category Skills
 * @extends SkillSummary
 */
export interface SkillContent extends SkillSummary {
  /** The full skill instructions. */
  content: string;
}

/**
 * @description Result of one provider discovery pass
 * @summary `complete` is `false` when the provider could not check every root.
 * Incomplete results are not cached, so the next read retries.
 * @interface SkillDiscoveryResult
 * @category Skills
 */
export interface SkillDiscoveryResult {
  /** Discovered candidates. */
  skills: SkillCandidate[];
  /** Whether every root could be checked. */
  complete: boolean;
}

/**
 * @description Merged catalog snapshot returned by the registry
 * @summary `skills` holds the de-duplicated winners, sorted by name, with
 * `excludedSkills` applied. `complete` is false when any provider or root
 * failed discovery.
 * @interface SkillCatalogSnapshot
 * @category Skills
 */
export interface SkillCatalogSnapshot {
  /** Sorted, de-duplicated catalog entries. */
  skills: SkillSummary[];
  /** Whether every provider and root reported complete discovery. */
  complete: boolean;
}

/**
 * @description Contract implemented by skill sources
 * @summary A provider supplies catalog candidates and can load full content.
 * `discover()` may return a bare candidate array (read as complete) or a
 * `{ skills, complete }` result. Providers that support self-updates expose
 * `save`, providers backed by changing storage may expose `watch` to invalidate
 * the registry catalog, and providers accepting live preferences may expose
 * `configure`. Every registered provider must have a non-empty `name`,
 * `discover`, and `load`.
 * @interface SkillProvider
 * @category Skills
 */
export interface SkillProvider {
  /** Unique provider name used for registration and duplicate detection. */
  readonly name: string;
  // Layers this provider can serve; defaults to all {@link SKILL_LAYERS}.
  readonly layers?: readonly SkillLayer[];
  /** Discover the provider's current skill candidates. */
  discover(): Promise<SkillCandidate[] | SkillDiscoveryResult>;
  /** Load one skill by name, or return `undefined` when it is unavailable. */
  load(name: string): Promise<SkillContent | undefined>;
  /** Optional write support for one layer of this provider. */
  save?(name: string, content: string, layer: SkillLayer): Promise<void>;
  /** Optional change subscription returning a disposer that stops watching; an async disposer is awaited at unload. */
  watch?(onChange: () => void): () => void | Promise<void>;
  /** Optional live preferences update (custom roots, watching). */
  configure?(preferences: SkillPreferences): void;
}

interface WinningSkill {
  candidate: SkillCandidate;
  provider: SkillProvider;
  rank: number;
  order: number;
}

interface ResolvedWinners {
  winners: Map<string, WinningSkill>;
  complete: boolean;
}

/**
 * @description Normalize an invocation policy, defaulting omitted keys
 * @summary Boolean keys are kept; omitted or non-boolean values read as
 * model- and user-invocable.
 * @param {Partial<SkillInvocationPolicy>} [policy] - raw policy.
 * @return {SkillInvocationPolicy} the complete invocation policy.
 * @function normalizeSkillInvocation
 * @category Skills
 */
export function normalizeSkillInvocation(
  policy?: Partial<SkillInvocationPolicy>
): SkillInvocationPolicy {
  return {
    modelInvocable:
      typeof policy?.modelInvocable === "boolean"
        ? policy.modelInvocable
        : DEFAULT_SKILL_INVOCATION_POLICY.modelInvocable,
    userInvocable:
      typeof policy?.userInvocable === "boolean"
        ? policy.userInvocable
        : DEFAULT_SKILL_INVOCATION_POLICY.userInvocable,
  };
}

/**
 * @description Merged skill catalog over reversible provider registrations
 * @summary Aggregates every registered {@link SkillProvider} into one catalog
 * where each skill name resolves to a single winner. A lower rank wins (project
 * over project-agents over custom over user over user-agents); equal ranks keep
 * the provider registered first. The resolved catalog is cached until
 * invalidated by registration, disposal, save, preferences or a provider's
 * watch callback, each of which increments the revision and publishes
 * `skills/change`. An incomplete discovery result is never cached, so the next
 * read retries.
 *
 * Provider discovery failures are not thrown: the failing provider contributes
 * nothing to the catalog, the snapshot reports `complete: false`, and the
 * failure is published on `skills/change`. Loading and saving are strict and
 * throw {@link SkillError}. `excludedSkills` from the configured preferences
 * removes a skill from the catalog and makes loading it behave as unknown.
 * @class SkillRegistryService
 * @category Skills
 * @example
 * ```typescript
 * const skills = new SkillRegistryService();
 * const dispose = skills.registerProvider(new SkillFsProvider({ watch: false }));
 * const snapshot = await skills.snapshot();
 * const skill = await skills.load("review-pr");
 * dispose();
 * ```
 */
@service("harness-skills")
export class SkillRegistryService extends Service {
  /**
   * @description Event bus used to publish catalog changes
   * @type {EventBus}
   * @category Skills
   */
  @service("harness-event-bus")
  protected bus!: EventBus;

  private readonly providers = new Map<
    string,
    { provider: SkillProvider; disposeWatch?: () => void | Promise<void> }
  >();
  private cached?: ResolvedWinners;
  private revision = 0;
  private currentPreferences?: SkillPreferences;

  /**
   * @description Create an empty skill registry
   * @summary No providers are registered; the first
   * {@link registerProvider} call populates the catalog.
   * @category Skills
   */
  constructor() {
    super();
  }

  /**
   * @description Register a skill provider and start its watcher
   * @summary Validates the provider contract, applies the currently configured
   * preferences when the provider implements `configure`, subscribes to its
   * optional `watch` callback, stores it, invalidates the catalog, and returns
   * an idempotent disposer. Disposing removes the provider only if it is still
   * the registered instance, stops the watcher, and invalidates the catalog
   * again.
   * @param {SkillProvider} provider - the provider to register.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer that unregisters the provider.
   * @throws {SkillError} when the name is missing, `discover` or `load` is not a function, or the name is already registered.
   * @throws {BaseError} when the provider's watcher cannot start (a HarnessError for non-decaf failures).
   * @category Skills
   */
  registerProvider(
    provider: SkillProvider,
    ...args: MaybeContextualArg<any>
  ): () => void | Promise<void> {
    const { log } = this.logCtx(withHarnessContext(args), this.registerProvider);
    if (!provider || typeof provider.name !== "string" || !provider.name) {
      throw new SkillError("A skill provider requires a non-empty name");
    }
    if (typeof provider.discover !== "function") {
      throw new SkillError(
        `Skill provider "${provider.name}" must implement discover()`
      );
    }
    if (typeof provider.load !== "function") {
      throw new SkillError(
        `Skill provider "${provider.name}" must implement load()`
      );
    }
    if (this.providers.has(provider.name)) {
      throw new SkillError(
        `Skill provider "${provider.name}" is already registered`
      );
    }

    if (this.currentPreferences && typeof provider.configure === "function") {
      try {
        provider.configure({ ...this.currentPreferences });
      } catch (error: unknown) {
        throw asHarnessError(
          error,
          `Failed to configure skill provider "${provider.name}"`,
          "SkillProviderError"
        );
      }
    }

    let disposeWatch: (() => void | Promise<void>) | undefined;
    if (provider.watch) {
      try {
        disposeWatch = provider.watch(() => this.invalidate());
      } catch (error: unknown) {
        throw asHarnessError(
          error,
          `Failed to start the watcher for skill provider "${provider.name}"`,
          "SkillProviderError"
        );
      }
    }

    this.providers.set(provider.name, { provider, disposeWatch });
    this.invalidate();
    log.info(`Registered skill provider "${provider.name}"`, {
      layers: provider.layers ?? SKILL_LAYERS,
      watch: !!provider.watch,
    });

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const current = this.providers.get(provider.name);
      if (current?.provider !== provider) return;
      this.providers.delete(provider.name);
      const stopped = current.disposeWatch?.();
      this.invalidate();
      return stopped;
    };
  }

  /**
   * @description Apply the skills preferences to the registry and its providers
   * @summary Keeps the normalized preferences, forwards them to every
   * registered provider that implements `configure`, and invalidates the
   * catalog. Providers registered later receive the same preferences in
   * {@link registerProvider}.
   * @param {SkillPreferences} preferences - the validated skills group.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @category Skills
   */
  configure(
    preferences: SkillPreferences,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.configure);
    this.currentPreferences = {
      catalogDescriptionMaxLength: preferences.catalogDescriptionMaxLength,
      excludedSkills: [...preferences.excludedSkills],
      customRoots: [...preferences.customRoots],
      watch: preferences.watch,
    };
    for (const { provider } of this.providers.values()) {
      if (typeof provider.configure !== "function") continue;
      try {
        provider.configure({ ...this.currentPreferences });
      } catch (error: unknown) {
        log.warn(
          `Failed to configure skill provider "${provider.name}"`,
          asHarnessError(
            error,
            `Failed to configure skill provider "${provider.name}"`,
            "SkillProviderError"
          )
        );
      }
    }
    this.invalidate();
    log.info("Configured skill preferences", {
      customRoots: this.currentPreferences.customRoots.length,
      excludedSkills: this.currentPreferences.excludedSkills.length,
      watch: this.currentPreferences.watch,
    });
  }

  /**
   * @description Read the active skills preferences
   * @summary Returns a detached copy of the configured preferences, or the
   * defaults when {@link configure} has not been called.
   * @return {SkillPreferences} the active preferences.
   * @category Skills
   */
  preferences(): SkillPreferences {
    const current = this.currentPreferences ?? DEFAULT_SKILL_PREFERENCES;
    return {
      catalogDescriptionMaxLength: current.catalogDescriptionMaxLength,
      excludedSkills: [...current.excludedSkills],
      customRoots: [...current.customRoots],
      watch: current.watch,
    };
  }

  /**
   * @description Whether a skill name is excluded by the active preferences
   * @param {string} name - the skill name.
   * @return {boolean} true when the name is listed in `excludedSkills`.
   * @category Skills
   */
  isExcluded(name: string): boolean {
    return (this.currentPreferences?.excludedSkills ?? []).includes(name);
  }

  /**
   * @description Resolve the merged catalog snapshot
   * @summary Resolves winners from all providers, applies `excludedSkills`,
   * projects each winner onto a {@link SkillSummary} with its invocation
   * policy, and sorts by name. `complete` is false when any provider failed or
   * reported incomplete discovery; an incomplete result is not cached so the
   * next call retries. Provider discovery errors are published on
   * `skills/change` and do not reject this call.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SkillCatalogSnapshot>} the sorted catalog and completeness flag.
   * @category Skills
   */
  async snapshot(
    ...args: MaybeContextualArg<any>
  ): Promise<SkillCatalogSnapshot> {
    const { log } = (await this.logCtx(args, "snapshot", true)).for(
      this.snapshot
    );
    const resolved = await this.resolveWinners();
    const excluded = new Set(this.preferences().excludedSkills);
    const skills = [...resolved.winners.values()]
      .filter(({ candidate }) => !excluded.has(candidate.name))
      .map(({ candidate }) => this.summary(candidate))
      .sort((a, b) => a.name.localeCompare(b.name));
    log.debug(`Skill catalog holds ${skills.length} skill(s)`, {
      revision: this.revision,
      complete: resolved.complete,
    });
    return { skills, complete: resolved.complete };
  }

  /**
   * @description List the merged, de-duplicated skill catalog
   * @summary Returns the `skills` list of {@link snapshot}, with excluded
   * skills removed and invocation policies included.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Array<SkillSummary>>} the sorted catalog summaries.
   * @category Skills
   */
  async catalog(...args: MaybeContextualArg<any>): Promise<SkillSummary[]> {
    const snapshot = await this.snapshot(...args);
    return snapshot.skills;
  }

  /**
   * @description Load the winning provider's content for one skill
   * @summary Validates the kebab-case name, treats excluded names as unknown,
   * resolves the current catalog winner, and delegates to that provider's
   * `load`. Throws when the skill is absent from the catalog or disappears
   * between resolution and loading.
   * @param {string} name - the kebab-case skill name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SkillContent>} the loaded skill and its content.
   * @throws {SkillError} when the name is not kebab-case, or with `SKILL_NOT_FOUND` (404) when the skill is unknown, excluded, or the provider returns no content.
   * @category Skills
   */
  async load(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillContent> {
    return this.loadInternal(name, true, ...args);
  }

  /**
   * @description Load one skill ignoring the excluded-skills preference
   * @summary Used to answer a save for a name that is excluded from the
   * catalog; otherwise identical to {@link load}.
   * @param {string} name - the kebab-case skill name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SkillContent>} the loaded skill and its content.
   * @throws {SkillError} when the name is not kebab-case or the skill is unknown (`SKILL_NOT_FOUND`, 404).
   * @category Skills
   */
  async loadUnexcluded(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillContent> {
    return this.loadInternal(name, false, ...args);
  }

  private async loadInternal(
    name: string,
    applyExclusion: boolean,
    ...args: MaybeContextualArg<any>[]
  ): Promise<SkillContent> {
    const { log } = (await this.logCtx(args, "load", true)).for(this.load);
    this.assertName(name);
    if (applyExclusion && this.isExcluded(name)) {
      throw new SkillError(
        `Skill "${name}" is unknown or no longer available`,
        "SKILL_NOT_FOUND",
        404
      );
    }
    const { winners } = await this.resolveWinners();
    const winning = winners.get(name);
    if (!winning) {
      throw new SkillError(
        `Skill "${name}" is unknown or no longer available`,
        "SKILL_NOT_FOUND",
        404
      );
    }
    const content = await winning.provider.load(name);
    if (!content) {
      throw new SkillError(
        `Skill "${name}" disappeared while loading`,
        "SKILL_NOT_FOUND",
        404
      );
    }
    const result: SkillContent = {
      name,
      description: content.description ?? winning.candidate.description ?? "",
      source: winning.candidate.source,
      ...(winning.candidate.path ? { path: winning.candidate.path } : {}),
      invocation: normalizeSkillInvocation(
        winning.candidate.invocation ?? content.invocation
      ),
      content: content.content,
    };
    log.info(`Loaded skill "${name}"`, {
      source: result.source,
      provider: winning.provider.name,
    });
    return result;
  }

  /**
   * @description Write a skill through the first provider that supports the layer
   * @summary Validates the name, content type, and writable layer, then finds
   * the first registered provider whose `save` exists and whose declared layers
   * include the requested layer. After the provider writes, the catalog is
   * invalidated; a higher-priority skill of the same name may still win the
   * next catalog.
   * @param {string} name - the kebab-case skill name.
   * @param {string} content - the raw skill content to persist.
   * @param {SkillLayer} layer - the target storage layer (`project`, `custom` or `user`).
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves after the provider write and invalidation.
   * @throws {SkillError} when the name is invalid, the content is not a string, the layer is not writable or unknown, or no provider can write to the layer (`SKILL_SAVE_UNAVAILABLE`, 501).
   * @category Skills
   */
  async save(
    name: string,
    content: string,
    layer: SkillLayer,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "save", true)).for(this.save);
    this.assertName(name);
    if (typeof content !== "string") {
      throw new SkillError(`Skill "${name}" content must be a string`);
    }
    if (!isWritableSkillLayer(layer)) {
      throw new SkillError(
        `Unknown skill layer "${String(layer)}"; expected project, custom or user`
      );
    }
    const provider = [...this.providers.values()]
      .map((entry) => entry.provider)
      .find(
        (candidate) =>
          typeof candidate.save === "function" &&
          (candidate.layers ?? SKILL_LAYERS).includes(layer)
      );
    if (!provider?.save) {
      throw new SkillError(
        `No registered skill provider can write to the "${layer}" layer`,
        "SKILL_SAVE_UNAVAILABLE",
        501
      );
    }
    await provider.save(name, content, layer);
    this.invalidate();
    log.info(`Saved skill "${name}" to the ${layer} layer`, {
      provider: provider.name,
    });
  }

  /**
   * @description Read the current catalog revision
   * @summary The revision starts at zero and increments on every invalidation,
   * including provider registration, disposal, successful saves, preference
   * updates, and provider watch callbacks. Consumers can compare revisions to
   * detect catalog changes without re-reading it.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {number} the current revision counter.
   * @category Skills
   */
  revisionNumber(...args: MaybeContextualArg<any>): number {
    const { log } = this.logCtx(withHarnessContext(args), this.revisionNumber);
    log.debug(`Skill registry revision is ${this.revision}`);
    return this.revision;
  }

  private async resolveWinners(): Promise<ResolvedWinners> {
    if (this.cached) return this.cached;
    const winners = new Map<string, WinningSkill>();
    let complete = true;
    let order = 0;
    for (const { provider } of this.providers.values()) {
      try {
        const discovered = await provider.discover();
        const result: SkillDiscoveryResult = Array.isArray(discovered)
          ? { skills: discovered, complete: true }
          : {
              skills: discovered?.skills ?? [],
              complete: discovered?.complete !== false,
            };
        if (!result.complete) complete = false;
        for (const candidate of result.skills) {
          if (!isSkillName(candidate.name)) continue;
          const layer = isSkillLayer(candidate.source)
            ? candidate.source
            : "custom";
          const rank = candidate.rank ?? SKILL_LAYER_RANK[layer];
          const normalized: SkillCandidate = {
            ...candidate,
            source: layer,
            invocation: normalizeSkillInvocation(candidate.invocation),
          };
          const current = winners.get(candidate.name);
          if (!current || rank < current.rank) {
            winners.set(candidate.name, {
              candidate: normalized,
              provider,
              rank,
              order: order++,
            });
          }
        }
      } catch (error: unknown) {
        complete = false;
        const failure = asHarnessError(
          error,
          `Skill provider "${provider.name}" failed to discover skills`,
          "SkillProviderError"
        );
        void this.bus
          .dispatch(SKILLS_CHANGE_EVENT, {
            revision: this.revision,
            provider: provider.name,
            error: failure.message,
          })
          .catch(() => undefined);
      }
    }
    const resolved: ResolvedWinners = { winners, complete };
    if (complete) this.cached = resolved;
    return resolved;
  }

  private summary(candidate: SkillCandidate): SkillSummary {
    return {
      name: candidate.name,
      description: candidate.description ?? "",
      source: candidate.source,
      ...(candidate.path ? { path: candidate.path } : {}),
      invocation: normalizeSkillInvocation(candidate.invocation),
    };
  }

  /**
   * @description Drop the cached catalog after the skill folders changed
   * @summary Used when the harness itself wrote a root, without waiting for the watcher.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   */
  rescan(...args: MaybeContextualArg<any>): void {
    this.logCtx(withHarnessContext(args), this.rescan).log.debug(
      "Rescanning skill roots"
    );
    this.invalidate();
  }

  private invalidate(): void {
    this.cached = undefined;
    this.revision += 1;
    if (this.bus) {
      void this.bus
        .dispatch(SKILLS_CHANGE_EVENT, {
          revision: this.revision,
          providers: [...this.providers.keys()],
        })
        .catch(() => undefined);
    }
  }

  private assertName(name: string): void {
    if (!isSkillName(name)) {
      throw new SkillError(
        `Invalid skill name "${String(name)}"; expected kebab-case`
      );
    }
  }
}
