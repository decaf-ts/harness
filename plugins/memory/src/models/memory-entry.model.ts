import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type {
  MemoryEntryKind,
  MemoryImportance,
  MemoryPersistedLayer,
  MemoryTarget,
} from "../contracts.js";

/**
 * @description Persisted memory entry for the project and cross-session layers
 * @summary Decorated decaf model stored in the `harness_memory_entries` table
 * through a `ModelService` over the configured adapter (fs by default). Only
 * `id` uses `@pk()`; every other field is a `@prop()`, and the array-typed
 * `branches` field also carries `@list([String])`. The working layer never
 * persists here.
 * @param {ModelArg<MemoryEntry>} [data] - optional initial field values.
 * @class MemoryEntry
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { MemoryEntry } from "@decaf-ts/harness-memory";
 *
 * const entry = new MemoryEntry({
 *   id: "entry-1",
 *   layer: "project",
 *   target: "memory",
 *   kind: "fact",
 *   name: "",
 *   content: "Build with npm.",
 *   importance: "normal",
 *   branches: [],
 *   revision: 1,
 *   createdAt: Date.now(),
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_memory_entries")
@model()
export class MemoryEntry extends Model {
  constructor(data?: ModelArg<MemoryEntry>) {
    super(data);
  }

  /** Primary key for the entry. */
  @pk()
  id!: string;

  /** Persisted layer the entry belongs to. */
  @prop()
  layer!: MemoryPersistedLayer;

  /** Target memory file the entry projects into. */
  @prop()
  target!: MemoryTarget;

  /** Entry kind: a fact or a skill. */
  @prop()
  kind!: MemoryEntryKind;

  /** Empty for facts; kebab-case name for skills. */
  @prop()
  name!: string;

  /** Entry text. */
  @prop()
  content!: string;

  /** Ranking weight used when ordering entries. */
  @prop()
  importance!: MemoryImportance;

  /** Branch scopes the entry applies to. */
  @prop()
  @list([String])
  branches!: string[];

  /** Optimistic revision counter. */
  @prop()
  revision!: number;

  /** Epoch-millisecond creation time. */
  @prop()
  createdAt!: number;

  /** Epoch-millisecond last-update time. */
  @prop()
  updatedAt!: number;
}
