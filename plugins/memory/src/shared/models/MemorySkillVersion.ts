import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { MEMORY_SKILL_VERSION_TABLE } from "../constants";

/**
 * @description Why a skill version row was recorded
 * @summary `original` is the state a rename or merge captured for a source,
 * `edit` is a body change, `rename` is the predecessor body of a renamed skill
 * and `merge` is a body absorbed by a survivor.
 * @typedef {string} MemorySkillVersionReason
 * @category Plugins
 * @memberOf module:harness-memory
 */
export type MemorySkillVersionReason =
  | "original"
  | "edit"
  | "rename"
  | "merge";

/**
 * @description Persisted version of one memory-backed skill body
 * @summary Stored in `harness_memory_skill_versions`; the ledger appends one row
 * per captured body and migrates rows to the survivor on rename or merge. Rows
 * are append-only in normal use and keyed by a generated id.
 * @param {ModelArg<MemorySkillVersion>} [data] - optional initial field values.
 * @class MemorySkillVersion
 * @extends Model
 * @category Plugins
 * @memberOf module:harness-memory
 * @example
 * ```typescript
 * const version = new MemorySkillVersion({
 *   id: "v1",
 *   skillName: "deploy-guide",
 *   content: "# Deploy",
 *   revision: 1,
 *   reason: "original",
 *   createdAt: Date.now(),
 * });
 * ```
 */
@table(MEMORY_SKILL_VERSION_TABLE)
@model()
export class MemorySkillVersion extends Model {
  static readonly description =
    "Persisted version history of a memory-backed skill body.";

  constructor(data?: ModelArg<MemorySkillVersion>) {
    super(data);
  }

  /** Generated row id. */
  @pk()
  id!: string;

  /** Skill name the body belonged to. */
  @prop()
  skillName!: string;

  /** Captured skill body. */
  @prop()
  content!: string;

  /** Revision counter of the captured body. */
  @prop()
  revision!: number;

  /** Why the version was recorded. */
  @prop()
  reason!: MemorySkillVersionReason;

  /** Optional note (former name or merge source). */
  @prop()
  note?: string;

  /** Capture timestamp in epoch milliseconds. */
  @prop()
  createdAt!: number;
}
