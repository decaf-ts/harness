import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { MEMORY_SKILL_ALIAS_TABLE } from "../constants";

/**
 * @description Persisted alias from a retired skill name to its survivor
 * @summary Stored in `harness_memory_skill_aliases`; the lifecycle service
 * writes one row whenever a skill is renamed or merged away so the old name
 * still resolves. The alias itself is the primary key, so a reused name updates
 * the mapping in place.
 * @param {ModelArg<MemorySkillAlias>} [data] - optional initial field values.
 * @class MemorySkillAlias
 * @extends Model
 * @category Plugins
 * @memberOf module:harness-memory
 * @example
 * ```typescript
 * const alias = new MemorySkillAlias({
 *   alias: "old-name",
 *   name: "new-name",
 *   createdAt: Date.now(),
 * });
 * ```
 */
@table(MEMORY_SKILL_ALIAS_TABLE)
@model()
export class MemorySkillAlias extends Model {
  static readonly description =
    "Persisted alias mapping a retired memory skill name to its surviving skill.";

  constructor(data?: ModelArg<MemorySkillAlias>) {
    super(data);
  }

  /** Retired skill name. */
  @pk()
  alias!: string;

  /** Current skill name the alias resolves to. */
  @prop()
  name!: string;

  /** Creation timestamp in epoch milliseconds. */
  @prop()
  createdAt!: number;
}
