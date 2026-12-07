import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import {
  PresetConflictError,
  PresetNoDefaultError,
  PresetNotFoundError,
} from "./errors";
import {
  assertValidPresetDefinition,
  cloneComposition,
  entryListProblem,
  normalizePersona,
  normalizePresetId,
} from "./validate";
import type {
  PresetDefinition,
  PresetRegistryConfig,
  PresetRoster,
  PresetRow,
  ResolvedPreset,
} from "./types";

interface Registration {
  definition: PresetDefinition;
  broken?: string;
  disposer: () => void;
}

function cloneDefinition(definition: PresetDefinition): PresetDefinition {
  return {
    ...definition,
    ...(definition.persona === undefined
      ? {}
      : { persona: { ...definition.persona } }),
    ...(definition.plugins === undefined
      ? {}
      : { plugins: cloneComposition(definition.plugins) }),
  };
}

/**
 * @description Registry of declarative agent presets
 * @summary Resolves and validates preset definitions without mounting a
 * plugin tree. A preset is a stable id plus optional display metadata, persona
 * and child composition rows. Registration validates the definition, rejects
 * duplicate ids and duplicate defaults, and reports unusable definitions in the
 * roster as `broken` instead of hiding them. Resolution falls back to the
 * selected default, then the configured default, and fails loudly when neither
 * exists.
 * @class PresetRegistry
 * @extends Service
 * @category Preset
 */
@service("harness-presets")
export class PresetRegistry extends Service {
  private readonly registrations = new Map<string, Registration>();
  private configuredDefault?: string;
  private selectedDefault?: string;
  private disposers: Array<() => void> = [];

  constructor() {
    super();
  }

  /**
   * Register the initial roster and defaults.
   */
  initialize(
    config: PresetRegistryConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.dispose();
    for (const definition of config.presets ?? []) {
      this.disposers.push(this.register(definition, ...args));
    }
    if (config.default !== undefined) this.setDefault(config.default);
    if (config.selectedDefault !== undefined) {
      this.setSelectedDefault(config.selectedDefault);
    }
    log.info("Initialized the harness preset registry", {
      presets: this.registrations.size,
      default: this.defaultId,
    });
    return () => this.dispose();
  }

  /**
   * Register one preset definition and return an idempotent disposer.
   */
  register(
    definition: PresetDefinition,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.register);
    assertValidPresetDefinition(definition);
    const id = normalizePresetId(definition.id);
    if (this.registrations.has(id)) {
      throw new PresetConflictError(`Duplicate preset id "${id}"`);
    }
    if (
      definition.default === true &&
      this.configuredDefault !== undefined &&
      this.configuredDefault !== id
    ) {
      throw new PresetConflictError(
        `Preset "${id}" cannot be the default; "${this.configuredDefault}" is already the default`
      );
    }
    const stored = cloneDefinition({ ...definition, id });
    const problem = entryListProblem(stored.plugins ?? []);
    const registration: Registration = {
      definition: stored,
      ...(problem === undefined ? {} : { broken: problem }),
      disposer: () => undefined,
    };
    const disposer = () => {
      if (this.registrations.get(id) !== registration) return;
      this.registrations.delete(id);
      if (this.configuredDefault === id) this.configuredDefault = undefined;
      if (this.selectedDefault === id) this.selectedDefault = undefined;
    };
    registration.disposer = disposer;
    this.registrations.set(id, registration);
    if (definition.default === true) this.configuredDefault = id;
    log.debug(`Registered preset "${id}"`, {
      default: this.configuredDefault === id,
      broken: registration.broken,
    });
    return disposer;
  }

  /**
   * Remove one preset registration by id.
   */
  unregister(id: string): boolean {
    const registration = this.registrations.get(id);
    if (!registration) return false;
    registration.disposer();
    return true;
  }

  /**
   * Whether a preset id is registered.
   */
  has(id: string): boolean {
    return this.registrations.has(id);
  }

  /**
   * The current default preset id: the selected default wins over the configured one.
   */
  get defaultId(): string | undefined {
    return this.selectedDefault ?? this.configuredDefault;
  }

  /**
   * Set the deployment default, or clear it with `undefined`.
   */
  setDefault(id: string | undefined): void {
    if (id === undefined) {
      this.configuredDefault = undefined;
      return;
    }
    const normalized = normalizePresetId(id);
    if (!this.registrations.has(normalized)) {
      throw new PresetNotFoundError(
        `Unknown preset "${normalized}" (known: ${this.ids().join(", ") || "none"})`
      );
    }
    this.configuredDefault = normalized;
  }

  /**
   * Set the user-selected default, or clear it with `undefined`.
   */
  setSelectedDefault(id: string | undefined): void {
    if (id === undefined) {
      this.selectedDefault = undefined;
      return;
    }
    const normalized = normalizePresetId(id);
    if (!this.registrations.has(normalized)) {
      throw new PresetNotFoundError(
        `Unknown preset "${normalized}" (known: ${this.ids().join(", ") || "none"})`
      );
    }
    this.selectedDefault = normalized;
  }

  /**
   * Every registered preset id, in registration order.
   */
  ids(): string[] {
    return [...this.registrations.keys()];
  }

  /**
   * List the roster in order.
   */
  list(): PresetRow[] {
    return [...this.registrations.values()]
      .map((registration) => this.rowOf(registration))
      .sort(
        (a, b) =>
          (a.order ?? Infinity) - (b.order ?? Infinity) ||
          a.id.localeCompare(b.id)
      );
  }

  /**
   * Read the roster with the current default id.
   */
  roster(): PresetRoster {
    const defaultId = this.defaultId;
    return {
      presets: this.list(),
      ...(defaultId === undefined ? {} : { default: defaultId }),
    };
  }

  /**
   * Resolve a preset by id, or the default when the id is omitted.
   * @throws {PresetNoDefaultError} when no id is given and no default is configured.
   * @throws {PresetNotFoundError} when the id is unknown.
   */
  resolve(id?: string, ...args: MaybeContextualArg<any>): ResolvedPreset {
    const { log } = this.logCtx(withHarnessContext(args), this.resolve);
    const wanted = id === undefined ? this.defaultId : normalizePresetId(id);
    if (wanted === undefined) {
      throw new PresetNoDefaultError(
        `No default preset is configured and no preset was requested (known: ${
          this.ids().join(", ") || "none"
        })`
      );
    }
    const registration = this.registrations.get(wanted);
    if (!registration) {
      throw new PresetNotFoundError(
        `Unknown preset "${wanted}" (known: ${this.ids().join(", ") || "none"})`
      );
    }
    const definition = registration.definition;
    const persona = normalizePersona(definition.persona);
    log.debug(`Resolved preset "${wanted}"`, {
      broken: registration.broken,
    });
    return {
      ...this.rowOf(registration),
      ...(persona === undefined ? {} : { persona }),
      plugins: cloneComposition(definition.plugins),
    };
  }

  /**
   * Validate one registered preset, returning its error or `undefined`.
   */
  validate(id: string): string | undefined {
    const registration = this.registrations.get(id);
    if (!registration) {
      throw new PresetNotFoundError(
        `Unknown preset "${id}" (known: ${this.ids().join(", ") || "none"})`
      );
    }
    return registration.broken;
  }

  /**
   * Read a detached copy of one registered definition.
   */
  definitionOf(id: string): PresetDefinition | undefined {
    const registration = this.registrations.get(id);
    return registration === undefined
      ? undefined
      : cloneDefinition(registration.definition);
  }

  /**
   * Dispose every registration created through {@link initialize}.
   */
  dispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
  }

  private rowOf(registration: Registration): PresetRow {
    const definition = registration.definition;
    return {
      id: definition.id,
      isDefault: definition.id === this.defaultId,
      ...(definition.name === undefined ? {} : { name: definition.name }),
      ...(definition.description === undefined
        ? {}
        : { description: definition.description }),
      ...(definition.order === undefined ? {} : { order: definition.order }),
      ...(definition.readOnly === undefined
        ? {}
        : { readOnly: definition.readOnly }),
      ...(registration.broken === undefined
        ? {}
        : { broken: registration.broken }),
    };
  }
}
