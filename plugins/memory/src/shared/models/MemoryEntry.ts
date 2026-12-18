import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { MEMORY_ENTRY_TABLE } from "../constants";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import type {
  MemoryEntryKind,
  MemoryImportance,
  MemoryPersistedLayer,
  MemoryTarget,
} from "../contracts";

/**
 * @description Persisted memory entry for the project and cross-session layers
 * @summary Decorated decaf model stored in the `harness_memory_entries` table
 * through a `ModelService` over the configured adapter (fs by default). Only
 * `id` uses `@pk()`; every other field is a `@prop()`, and the array-typed
 * `branches` field also carries `@list([String])`. The working layer never
 * persists here. Additive `@uimodel`/`@uielement` metadata lets the memory
 * surface render the entry through the shared decaf model renderer without
 * changing the persisted shape.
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
@table(MEMORY_ENTRY_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcfh-memory-entry-model" })
@model()
export class MemoryEntry extends Model {
  static readonly description =
    "Persisted memory entry stored in the project or cross-session memory layer.";

  constructor(data?: ModelArg<MemoryEntry>) {
    super(data);
  }

  /** Primary key for the entry. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  /** Persisted layer the entry belongs to. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.layer.label",
    type: "text",
  })
  layer!: MemoryPersistedLayer;

  /** Target memory file the entry projects into. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.target.label",
    type: "text",
  })
  target!: MemoryTarget;

  /** Entry kind: a fact or a skill. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.kind.label",
    type: "text",
  })
  kind!: MemoryEntryKind;

  /** Empty for facts; kebab-case name for skills. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.name.label",
    type: "text",
  })
  name!: string;

  /** Entry text. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.content.label",
    type: "textarea",
  })
  content!: string;

  /** Ranking weight used when ordering entries. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.importance.label",
    type: "text",
  })
  importance!: MemoryImportance;

  /** Branch scopes the entry applies to. */
  @prop()
  @list([String])
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.branches.label",
  })
  branches!: string[];

  /** Optimistic revision counter. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.revision.label",
    type: "number",
  })
  revision!: number;

  /** Epoch-millisecond creation time. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.createdAt.label",
    type: "number",
  })
  createdAt!: number;

  /** Epoch-millisecond last-update time. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.memory.entry.updatedAt.label",
    type: "number",
  })
  updatedAt!: number;
}
