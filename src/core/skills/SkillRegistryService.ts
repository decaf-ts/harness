import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { asHarnessError, HarnessError } from "../../shared/errors";
import { EventBus } from "../events/EventBus";

/**
 * @description Event dispatched whenever the skill catalog may have changed
 * @summary Published after provider registration or disposal, after a
 * successful save, and by the registry when a provider fails to discover. The
 * payload includes the current `revision`; provider-discovery failures also
 * carry `provider` and `error`. Dispatch failures are ignored.
 * @const SKILLS_CHANGE_EVENT
 * @category Skills
 */
export const SKILLS_CHANGE_EVENT = "skills/change";

/**
 * @description Storage layer a skill belongs to
 * @summary `project` skills live with the workspace, `custom` skills come from
 * configured roots, and `user` skills are shared across workspaces. Lower layer
 * ranks win when the same skill name appears more than once.
 * @typedef SkillLayer
 * @category Skills
 */
export type SkillLayer = "project" | "custom" | "user";

/**
 * @description All skill layers in priority order
 * @summary Ordered from highest priority (`project`) to lowest (`user`). Used
 * as the default layer list when a provider does not declare its own.
 * @const {Array<SkillLayer>} SKILL_LAYERS
 * @category Skills
 */
export const SKILL_LAYERS: readonly SkillLayer[] = ["project", "custom", "user"];

/**
 * @description Numeric precedence for each skill layer
 * @summary Lower ranks win during catalog resolution: project is `100`, custom
 * is `200`, and user is `300`. A candidate may override the layer rank with its
 * own `rank` value.
 * @const {Record<string, number>} SKILL_LAYER_RANK
 * @category Skills
 */
export const SKILL_LAYER_RANK: Record<SkillLayer, number> = {
  project: 100,
  custom: 200,
  user: 300,
};

/**
 * @description Validation pattern for skill names
 * @summary Kebab-case only: one or more lowercase alphanumeric segments
 * separated by single hyphens. Names must match this pattern to be catalogued,
 * loaded, saved, or accepted by the skill tool.
 * @const SKILL_NAME_PATTERN
 * @category Skills
 */
export const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * @description Type guard for a skill layer value
 * @summary Returns `true` only for the strings `project`, `custom`, or `user`.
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
 * @description Type guard for a kebab-case skill name
 * @summary Returns `true` when the value is a string matching
 * {@link SKILL_NAME_PATTERN}.
 * @param {unknown} value - the value to test.
 * @return {boolean} true when the value is a valid skill name.
 * @function isSkillName
 * @category Skills
 */
export function isSkillName(value: unknown): value is string {
  return typeof value === "string" && SKILL_NAME_PATTERN.test(value);
}

/**
 * @description Error raised by skill registry and provider operations
 * @summary Extends {@link HarnessError}; carries the decaf HTTP status code and
 * a stable error name. Registry lookups and saves use `SKILL_NOT_FOUND` (404)
 * and `SKILL_SAVE_UNAVAILABLE` (501), while validation failures default to a
 * 500 code.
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
 * @summary Carries the identity, description, owning layer, and optional source
 * path. Catalog results are de-duplicated winners, one entry per skill name.
 * @interface SkillSummary
 * @category Skills
 */
export interface SkillSummary {
  /** Validated kebab-case skill name. */
  name: string;
  /** Short description supplied by the provider, or an empty string. */
  description: string;
  /** Layer that won catalog resolution for this name. */
  source: SkillLayer;
  /** Optional filesystem or provider-specific source path. */
  path?: string;
}

/**
 * @description Skill discovered by a provider before catalog resolution
 * @summary Extends {@link SkillSummary} with an optional explicit rank. A lower
 * rank wins; when `rank` is omitted the registry uses
 * {@link SKILL_LAYER_RANK} for the candidate's `source` layer.
 * @interface SkillCandidate
 * @category Skills
 * @extends SkillSummary
 */
export interface SkillCandidate extends SkillSummary {
  /** Optional precedence override; lower values win. */
  rank?: number;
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
 * @description Contract implemented by skill sources
 * @summary A provider supplies catalog candidates and can load full content.
 * Providers that support self-updates also expose `save`, and providers backed
 * by changing storage may expose `watch` to invalidate the registry catalog.
 * Every registered provider must have a non-empty `name`, `discover`, and
 * `load`.
 * @interface SkillProvider
 * @category Skills
 */
export interface SkillProvider {
  /** Unique provider name used for registration and duplicate detection. */
  readonly name: string;
  // Layers this provider can serve; defaults to all {@link SKILL_LAYERS}.
  readonly layers?: readonly SkillLayer[];
  /** Discover the provider's current skill candidates. */
  discover(): Promise<SkillCandidate[]>;
  /** Load one skill by name, or return `undefined` when it is unavailable. */
  load(name: string): Promise<SkillContent | undefined>;
  /** Optional write support for one layer of this provider. */
  save?(name: string, content: string, layer: SkillLayer): Promise<void>;
  /** Optional change subscription returning a disposer that stops watching. */
  watch?(onChange: () => void): () => void;
}

interface WinningSkill {
  candidate: SkillCandidate;
  provider: SkillProvider;
  rank: number;
  order: number;
}

/**
 * @description Merged skill catalog over reversible provider registrations
 * @summary Aggregates every registered {@link SkillProvider} into one catalog
 * where each skill name resolves to a single winner. A lower rank wins
 * (project over custom over user); equal ranks keep the provider registered
 * first. The resolved catalog is cached and invalidated by registration,
 * disposal, save, or a provider's watch callback, each of which increments the
 * revision and publishes `skills/change`.
 *
 * Provider discovery failures are not thrown: the failing provider contributes
 * nothing to the catalog and the failure is published on `skills/change`.
 * Loading and saving are strict and throw {@link SkillError}.
 * @class SkillRegistryService
 * @category Skills
 * @example
 * ```typescript
 * const skills = new SkillRegistryService();
 * const dispose = skills.registerProvider(new SkillFsProvider({ watch: false }));
 * const catalog = await skills.catalog();
 * const skill = await skills.load(catalog[0].name);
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
    { provider: SkillProvider; disposeWatch?: () => void }
  >();
  private winners?: Map<string, WinningSkill>;
  private revision = 0;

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
   * @summary Validates the provider contract, subscribes to its optional
   * `watch` callback, stores it, invalidates the catalog, and returns an
   * idempotent disposer. Disposing removes the provider only if it is still the
   * registered instance, stops the watcher, and invalidates the catalog again.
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
  ): () => void {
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

    let disposeWatch: (() => void) | undefined;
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
      current.disposeWatch?.();
      this.invalidate();
    };
  }

  /**
   * @description List the merged, de-duplicated skill catalog
   * @summary Resolves winners from all providers, projects each winner onto a
   * {@link SkillSummary}, and sorts by name. The result is cached until the
   * catalog is invalidated; provider discovery errors are published on
   * `skills/change` and do not reject this call.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Array<SkillSummary>>} the sorted catalog summaries.
   * @category Skills
   */
  async catalog(...args: MaybeContextualArg<any>): Promise<SkillSummary[]> {
    const { log } = (await this.logCtx(args, "catalog", true)).for(
      this.catalog
    );
    const winners = await this.resolveWinners();
    const summaries = [...winners.values()]
      .map(({ candidate }) => this.summary(candidate))
      .sort((a, b) => a.name.localeCompare(b.name));
    log.debug(`Skill catalog holds ${summaries.length} skill(s)`, {
      revision: this.revision,
    });
    return summaries;
  }

  /**
   * @description Load the winning provider's content for one skill
   * @summary Validates the kebab-case name, resolves the current catalog
   * winner, and delegates to that provider's `load`. Throws when the skill is
   * absent from the catalog or disappears between resolution and loading.
   * @param {string} name - the kebab-case skill name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SkillContent>} the loaded skill and its content.
   * @throws {SkillError} when the name is not kebab-case, or with `SKILL_NOT_FOUND` (404) when the skill is unknown or the provider returns no content.
   * @category Skills
   */
  async load(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SkillContent> {
    const { log } = (await this.logCtx(args, "load", true)).for(this.load);
    this.assertName(name);
    const winners = await this.resolveWinners();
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
    log.info(`Loaded skill "${name}"`, {
      source: content.source,
      provider: winning.provider.name,
    });
    return content;
  }

  /**
   * @description Write a skill through the first provider that supports the layer
   * @summary Validates the name, content type, and layer, then finds the first
   * registered provider whose `save` exists and whose declared layers include
   * the requested layer. After the provider writes, the catalog is invalidated;
   * a higher-priority skill of the same name may still win the next catalog.
   * @param {string} name - the kebab-case skill name.
   * @param {string} content - the raw skill content to persist.
   * @param {SkillLayer} layer - the target storage layer.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves after the provider write and invalidation.
   * @throws {SkillError} when the name is invalid, the content is not a string, the layer is unknown, or no provider can write to the layer (`SKILL_SAVE_UNAVAILABLE`, 501).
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
    if (!isSkillLayer(layer)) {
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
   * including provider registration, disposal, successful saves, and provider
   * watch callbacks. Consumers can compare revisions to detect catalog changes
   * without re-reading it.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {number} the current revision counter.
   * @category Skills
   */
  revisionNumber(...args: MaybeContextualArg<any>): number {
    const { log } = this.logCtx(withHarnessContext(args), this.revisionNumber);
    log.debug(`Skill registry revision is ${this.revision}`);
    return this.revision;
  }

  private async resolveWinners(): Promise<Map<string, WinningSkill>> {
    if (this.winners) return this.winners;
    const winners = new Map<string, WinningSkill>();
    let order = 0;
    for (const { provider } of this.providers.values()) {
      try {
        const candidates = await provider.discover();
        for (const candidate of candidates) {
          if (!isSkillName(candidate.name)) continue;
          const layer = isSkillLayer(candidate.source)
            ? candidate.source
            : "custom";
          const rank = candidate.rank ?? SKILL_LAYER_RANK[layer];
          const normalized: SkillCandidate = {
            ...candidate,
            source: layer,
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
        const failure = asHarnessError(
          error,
          `Skill provider "${provider.name}" failed to discover skills`,
          "SkillProviderError"
        );
        void this.bus
          .dispatch(
            SKILLS_CHANGE_EVENT,
            { revision: this.revision, provider: provider.name, error: failure.message }
          )
          .catch(() => undefined);
      }
    }
    this.winners = winners;
    return winners;
  }

  private summary(candidate: SkillCandidate): SkillSummary {
    return {
      name: candidate.name,
      description: candidate.description ?? "",
      source: candidate.source,
      ...(candidate.path ? { path: candidate.path } : {}),
    };
  }

  private invalidate(): void {
    this.winners = undefined;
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
