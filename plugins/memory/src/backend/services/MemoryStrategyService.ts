import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type {
  MemoryAvailableSource,
  MemoryStrategyDefinition,
  MemoryViewRequest,
  MemoryViewSpec,
} from "../../shared/contracts.js";
import {
  MemoryConflictError,
  MemoryNotFoundError,
  MemoryValidationError,
} from "../../shared/errors.js";
import { DEFAULT_THREE_TIER_STRATEGY } from "../strategies/default-three-tier.js";

/**
 * @description Pattern a strategy type id must satisfy (lowercase kebab-case)
 * @type {RegExp}
 */
const STRATEGY_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * @description Ensure contextual args contain a decaf `Context`
 * @summary Appends a fresh {@link Context} when the caller supplied none.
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
 * @description Reversible registry and selector for View composition strategies
 * @summary Registered as `harness-memory-strategies`. The
 * {@link DEFAULT_THREE_TIER_STRATEGY} is pre-registered and selected. Custom
 * strategies may be registered and selected; registering returns a disposer,
 * and disposing the selected strategy falls back to the default. `compose`
 * validates the produced spec before returning it.
 * @class MemoryStrategyService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { MemoryStrategyService } from "@decaf-ts/harness-memory";
 *
 * const strategies = Service.get<MemoryStrategyService>(
 *   "harness-memory-strategies"
 * );
 * console.log(strategies.selectedTypeId());
 * ```
 */
@service("harness-memory-strategies")
export class MemoryStrategyService extends Service {
  /** Registered strategies keyed by type id. */
  private readonly strategies = new Map<string, MemoryStrategyDefinition>();
  /** Type id of the strategy used by `compose`. */
  private selected = DEFAULT_THREE_TIER_STRATEGY.manifest.typeId;

  constructor() {
    super();
    this.strategies.set(
      DEFAULT_THREE_TIER_STRATEGY.manifest.typeId,
      DEFAULT_THREE_TIER_STRATEGY
    );
  }

  /**
   * @description Register a composition strategy
   * @summary Requires a kebab-case `typeId`, a unique registration and a
   * `compose` function. Returns a disposer that removes this registration and
   * restores the default selection when it was selected.
   * @param {MemoryStrategyDefinition} definition - strategy to register.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {function(): void} a disposer for the registration.
   * @throws {MemoryValidationError} when the type id or compose function is invalid.
   * @throws {MemoryConflictError} when the type id is already registered.
   */
  registerStrategy(
    definition: MemoryStrategyDefinition,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withMemoryContext(args), this.registerStrategy);
    const manifest = definition?.manifest;
    if (!manifest || !STRATEGY_ID_PATTERN.test(manifest.typeId ?? "")) {
      throw new MemoryValidationError(
        "A memory strategy requires a kebab-case typeId"
      );
    }
    if (this.strategies.has(manifest.typeId)) {
      throw new MemoryConflictError(
        `Memory strategy "${manifest.typeId}" is already registered`
      );
    }
    if (typeof definition.compose !== "function") {
      throw new MemoryValidationError(
        `Memory strategy "${manifest.typeId}" must implement compose()`
      );
    }
    this.strategies.set(manifest.typeId, definition);
    log.info(`Registered memory strategy "${manifest.typeId}"`);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.strategies.get(manifest.typeId) !== definition) return;
      this.strategies.delete(manifest.typeId);
      if (this.selected === manifest.typeId) {
        this.selected = DEFAULT_THREE_TIER_STRATEGY.manifest.typeId;
      }
    };
  }

  /**
   * @description Select the strategy used for subsequent composition
   * @param {string} typeId - registered strategy type id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {void}
   * @throws {MemoryNotFoundError} when the strategy is not registered.
   */
  select(
    typeId: string,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withMemoryContext(args), this.select);
    if (!this.strategies.has(typeId)) {
      throw new MemoryNotFoundError(`Unknown memory strategy "${typeId}"`);
    }
    this.selected = typeId;
    log.info(`Selected memory strategy "${typeId}"`);
  }

  /**
   * @description Report the type id of the selected strategy
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {string} the selected strategy type id.
   */
  selectedTypeId(...args: MaybeContextualArg<any>): string {
    const { log } = this.logCtx(withMemoryContext(args), this.selectedTypeId);
    log.debug(`Selected memory strategy is "${this.selected}"`);
    return this.selected;
  }

  /**
   * @description Compose a View spec with the selected strategy
   * @summary Delegates to the strategy and validates that the result selects
   * only sources that were actually available, so a strategy cannot invent a
   * source.
   * @param {MemoryViewRequest} request - scope, scenario, and budget.
   * @param {readonly MemoryAvailableSource[]} sources - sources available this turn.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {MemoryViewSpec} the validated composition spec.
   * @throws {MemoryNotFoundError} when the selected strategy is missing.
   * @throws {MemoryValidationError} when the strategy returns an invalid or unknown-source spec.
   */
  compose(
    request: MemoryViewRequest,
    sources: readonly MemoryAvailableSource[],
    ...args: MaybeContextualArg<any>
  ): MemoryViewSpec {
    const { log } = this.logCtx(withMemoryContext(args), this.compose);
    const definition = this.strategies.get(this.selected);
    if (!definition) {
      throw new MemoryNotFoundError(
        `Unknown memory strategy "${this.selected}"`
      );
    }
    const spec = definition.compose(request, sources);
    if (!spec || !Array.isArray(spec.sources)) {
      throw new MemoryValidationError(
        `Memory strategy "${this.selected}" returned an invalid View spec`
      );
    }
    const available = new Set(
      sources.map((source) => source.sourceInstanceKey)
    );
    for (const entry of spec.sources) {
      if (!available.has(entry.sourceInstanceKey)) {
        throw new MemoryValidationError(
          `Memory strategy "${this.selected}" selected unknown source "${entry.sourceInstanceKey}"`
        );
      }
    }
    log.debug(`Composed memory View spec`, {
      strategy: this.selected,
      sources: spec.sources.length,
      diagnostics: spec.diagnostics?.length ?? 0,
    });
    return spec;
  }
}
