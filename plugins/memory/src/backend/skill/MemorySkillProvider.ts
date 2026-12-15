import type {
  MemoryPersistedLayer,
  MemoryRecord,
  MemorySkillProviderContract,
} from "../../shared/contracts";
import { MEMORY_NAME_PATTERN } from "../../shared/defaults";
import { MemoryValidationError } from "../../shared/errors";
import { LayeredMemoryService } from "../services/LayeredMemoryService";

/**
 * @description Provider name published to the harness skill registry
 * @const MEMORY_SKILL_PROVIDER_NAME
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_SKILL_PROVIDER_NAME = "harness-memory-skills";

/**
 * @description Map a persisted memory layer to the catalog source it exposes
 * @type {Record<MemoryPersistedLayer, "project" | "user">}
 */
const LAYER_SOURCE: Record<MemoryPersistedLayer, "project" | "user"> = {
  project: "project",
  "cross-session": "user",
};

/**
 * @description Map a catalog source back to the layer a save targets
 * @type {Record<string, MemoryPersistedLayer>}
 */
const SOURCE_LAYER: Record<string, MemoryPersistedLayer> = {
  project: "project",
  user: "cross-session",
  custom: "project",
};

/**
 * @description Validate a skill name supplied to the provider
 * @param {string} name - candidate name.
 * @returns {string} the validated name.
 * @throws {MemoryValidationError} when the name is not kebab-case.
 */
function skillName(name: string): string {
  if (typeof name !== "string" || !MEMORY_NAME_PATTERN.test(name)) {
    throw new MemoryValidationError(
      `Invalid skill name "${String(name)}"; expected kebab-case`
    );
  }
  return name;
}

/**
 * @description Derive a short description from a skill body
 * @summary Uses the first non-empty, non-heading line, capped at 240
 * characters.
 * @param {MemoryRecord} record - skill record.
 * @returns {string} the derived description, or `""`.
 */
function describe(record: MemoryRecord): string {
  const first = record.content
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => line !== "" && !line.startsWith("#"));
  return first === undefined ? "" : first.slice(0, 240);
}

/**
 * @description Exposes memory-stored skills to the harness skill registry
 * @summary Registered as `harness-memory-skills`. Skills live only in the
 * persisted `project` and `cross-session` layers and are offered under the
 * `project` and `user` catalog sources. Discovery ranks project skills ahead of
 * cross-session ones, names are validated as kebab-case, and saves are routed
 * back to the layer the catalog source maps to.
 * @param {LayeredMemoryService} memory - layered memory service holding skill records.
 * @class MemorySkillProvider
 * @implements MemorySkillProviderContract
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import {
 *   LayeredMemoryService,
 *   MemorySkillProvider,
 * } from "@decaf-ts/harness-memory";
 *
 * const memory = Service.get<LayeredMemoryService>("harness-memory");
 * const provider = new MemorySkillProvider(memory);
 * const skills = await provider.discover();
 * ```
 */
export class MemorySkillProvider implements MemorySkillProviderContract {
  /** Provider name published to the skill registry. */
  readonly name = MEMORY_SKILL_PROVIDER_NAME;
  /** Description surfaced in the plugin catalogue. */
  readonly description =
    "Provider exposing skills stored in the project and cross-session memory layers.";
  /** Catalog layers this provider serves. */
  readonly layers = ["project", "user"] as const;

  constructor(private readonly memory: LayeredMemoryService) {}

  /**
   * @description List skills stored in memory
   * @summary Reads both persisted layers, filters to valid skill names, and
   * publishes project skills with rank 100 and cross-session skills with
   * rank 300.
   * @returns {Promise<Array<{ name: string, description: string, source: string, path?: string, rank?: number }>>} the skill catalog.
   */
  async discover(): Promise<
    Array<{
      name: string;
      description: string;
      source: string;
      path?: string;
      rank?: number;
    }>
  > {
    const entries = [
      ...(await this.memory.skillEntries("project")),
      ...(await this.memory.skillEntries("cross-session")),
    ];
    return entries
      .filter((entry) => MEMORY_NAME_PATTERN.test(entry.name))
      .map((entry) => ({
        name: entry.name,
        description: describe(entry),
        source: LAYER_SOURCE[entry.layer as MemoryPersistedLayer],
        path: `memory://${entry.layer}/${entry.name}`,
        rank: entry.layer === "project" ? 100 : 300,
      }));
  }

  /**
   * @description Load one skill by name
   * @summary Searches the project layer before the cross-session layer.
   * @param {string} name - kebab-case skill name.
   * @returns {Promise<{ name: string, description: string, content: string, source: string, path?: string } | undefined>} the skill, or `undefined` when absent.
   * @throws {MemoryValidationError} when the name is not kebab-case.
   */
  async load(name: string): Promise<
    | {
        name: string;
        description: string;
        content: string;
        source: string;
        path?: string;
      }
    | undefined
  > {
    const value = skillName(name);
    for (const layer of ["project", "cross-session"] as const) {
      const entry = (await this.memory.skillEntries(layer)).find(
        (candidate) => candidate.name === value
      );
      if (entry) {
        return {
          name: entry.name,
          description: describe(entry),
          content: entry.content,
          source: LAYER_SOURCE[layer],
          path: `memory://${entry.layer}/${entry.name}`,
        };
      }
    }
    return undefined;
  }

  /**
   * @description Persist a skill body into the layer a catalog source maps to
   * @param {string} name - kebab-case skill name.
   * @param {string} content - skill body.
   * @param {string} layer - catalog source: `project`, `user`, or `custom`.
   * @returns {Promise<void>} completion.
   * @throws {MemoryValidationError} when the name or layer is invalid.
   */
  async save(name: string, content: string, layer: string): Promise<void> {
    const value = skillName(name);
    const target = SOURCE_LAYER[layer];
    if (target === undefined) {
      throw new MemoryValidationError(
        `Unknown skill layer "${layer}"; memory skills live in project or user`
      );
    }
    await this.memory.saveSkill(value, content, target);
  }
}
