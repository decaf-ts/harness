import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import { BoardSourceError } from "../task/errors";
import type { BoardSourceDescriptor } from "../task/types";
import type { BoardIntakeScope, BoardSourceProvider } from "./types";

/**
 * @description Registry of board-source intake providers.
 * @summary Plugins register a {@link BoardSourceProvider} at bundle activation
 * and push the returned disposer through `ctx.effect`, so disabling the plugin
 * removes exactly that source. The registry is framework-free state; the
 * board service reads it to aggregate columns and import external items.
 * @class BoardSourceRegistry
 * @extends Service
 * @category Board
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const sources = Service.get<BoardSourceRegistry>("harness-board-sources");
 * const dispose = sources.register(jiraProvider);
 * dispose(); // removes only the jira intake
 * ```
 */
@service("harness-board-sources")
export class BoardSourceRegistry extends Service {
  private readonly providers = new Map<string, BoardSourceProvider>();
  private readonly listeners = new Set<() => void>();

  constructor() {
    super();
  }

  /**
   * @description Listen when a source is registered or removed
   * @param {function(): void} listener - called after each registration and removal.
   * @returns {function(): void} stops listening.
   */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private changed(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // A listener that throws never breaks the registration.
      }
    }
  }

  /**
   * @description Register a board-source provider.
   * @param {BoardSourceProvider} provider - the provider to register.
   * @returns {function(): void} disposer that restores the previous provider.
   * @throws {BoardSourceError} when the provider is malformed or claims a different id.
   */
  register(provider: BoardSourceProvider): () => void {
    if (!provider || typeof provider !== "object") {
      throw new BoardSourceError("A board source provider is required");
    }
    const id = typeof provider.id === "string" ? provider.id.trim() : "";
    if (!id) {
      throw new BoardSourceError(
        "A board source provider requires a non-empty id"
      );
    }
    if (typeof provider.intake !== "function") {
      throw new BoardSourceError(
        `Board source "${id}" must implement intake()`
      );
    }
    // Preserve the provider's prototype so class-based providers keep methods
    // such as intake(), which live on the prototype rather than as own props
    // (a plain spread would drop them).
    const normalized: BoardSourceProvider = Object.assign(
      Object.create(Object.getPrototypeOf(provider)),
      provider,
      { id }
    );
    const previous = this.providers.get(id);
    this.providers.set(id, normalized);
    this.changed();
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.providers.get(id) !== normalized) return;
      if (previous) this.providers.set(id, previous);
      else this.providers.delete(id);
      this.changed();
    };
  }

  /**
   * @description Look up a provider by source id.
   * @param {string} id - source id.
   * @returns {BoardSourceProvider | undefined} the provider, if registered.
   */
  get(id: string): BoardSourceProvider | undefined {
    return this.providers.get(id);
  }

  /**
   * @description List registered providers as public descriptors.
   * @returns {BoardSourceDescriptor[]} descriptors sorted by id.
   */
  list(): BoardSourceDescriptor[] {
    return [...this.providers.values()]
      .map((provider) => ({
        id: provider.id,
        title: provider.title,
        provider: provider.provider,
        pluginId: provider.pluginId,
      }))
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  /**
   * @description Run one provider's intake pull.
   * @param {string} id - source id.
   * @param {BoardIntakeScope} [scope] - resolved scope bindings handed to the provider.
   * @returns {Promise<ExternalTaskInput[]>} imported external rows.
   * @throws {BoardSourceError} when the source is not registered or fails.
   */
  async intake(id: string, scope?: BoardIntakeScope) {
    const provider = this.providers.get(id);
    if (!provider) {
      throw new BoardSourceError(`Unknown board source "${id}"`);
    }
    try {
      return await provider.intake(scope);
    } catch (error: unknown) {
      if (error instanceof BoardSourceError) throw error;
      throw new BoardSourceError(
        `Board source "${id}" intake failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
}
