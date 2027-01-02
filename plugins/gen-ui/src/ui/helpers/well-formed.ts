/**
 * @module harness-genui/ui/helpers/well-formed
 * @description Makes every member of a parsed fence spec the kind the component registry says.
 * @summary The browser draws the fence body as written, while the server accepts it after its repair, so a
 * renderer may get `null`, a missing list or a value of another type. This fits each member of each node to
 * {@link COMPONENT_SCHEMAS} once, before any renderer reads it. It judges no meaning: enums, URLs, limits and
 * unknown node types stay as they are.
 */
import { GENUI_SPEC_SCHEMA, getComponentSchema } from "../../shared/genui/runtime/schema";
import type { ComponentFieldKind, ComponentRecordSchema } from "../../shared/genui/runtime/schema";
import type { GenuiSpec } from "./types/spec";

type Holder = Record<string, unknown>;

function isHolder(value: unknown): value is Holder {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** The value as `kind`, `undefined` when it cannot be one. */
function fit(value: unknown, kind: ComponentFieldKind): unknown {
  switch (kind) {
    case "string":
      if (typeof value === "string") return value;
      return typeof value === "number" || typeof value === "boolean" ? String(value) : undefined;
    case "string-or-null":
      return value === null || typeof value === "string" ? value : undefined;
    case "number": {
      const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
      return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
    }
    case "boolean":
      return typeof value === "boolean" ? value : undefined;
    case "nodes":
    case "array":
      return Array.isArray(value) ? value : undefined;
    case "object":
      return isHolder(value) ? value : undefined;
    default:
      return value;
  }
}

/** A required member that is absent reads as empty, so a renderer can still walk it. */
const EMPTY: Partial<Record<ComponentFieldKind, () => unknown>> = {
  string: () => "",
  nodes: () => [],
  array: () => [],
  object: () => ({}),
};

function record(source: Holder, schema: ComponentRecordSchema | ReturnType<typeof getComponentSchema> & object): Holder {
  const out: Holder = { ...source };
  for (const [field, kind] of Object.entries(schema.fields)) {
    if (out[field] === undefined) continue;
    const value = fit(out[field], kind);
    if (value === undefined) delete out[field];
    else out[field] = value;
  }
  for (const field of schema.required) {
    const kind = schema.fields[field];
    const empty = kind === undefined ? undefined : EMPTY[kind];
    if (out[field] === undefined && empty !== undefined) out[field] = empty();
  }
  for (const [field, value] of Object.entries(out)) {
    const nested = Object.hasOwn(schema.nested, field) ? schema.nested[field] : undefined;
    if (Array.isArray(value)) {
      // A `null` cell of a blocks row is an authored gap.
      if (field === "cells") continue;
      // `details[i]` belongs to row `i`: an entry keeps its place, and one that is no list opens nothing.
      if (field === "details" && source["type"] === "table") {
        out[field] = value.map((entry) => (Array.isArray(entry) ? entry.filter((item) => item !== null).map(node) : null));
        continue;
      }
      out[field] =
        nested === undefined
          ? value.filter((entry) => entry !== null).map(node)
          : value.filter(isHolder).map((entry) => record(entry, nested));
    } else if (nested !== undefined && isHolder(value)) {
      out[field] = record(value, nested);
    }
  }
  return out;
}

/** Fits an entry that names a registered node type; anything else is returned as it came. */
function node(value: unknown): unknown {
  if (!isHolder(value) || typeof value["type"] !== "string") return value;
  const schema = getComponentSchema(value["type"]);
  return schema === undefined ? value : record(value, schema);
}

/**
 * @description Fit every member of a spec to its declared kind.
 * @param {GenuiSpec} spec - The parsed spec.
 * @return {GenuiSpec} A copy no renderer fails on; the given spec is not changed.
 */
export function wellFormed(spec: GenuiSpec): GenuiSpec {
  return record(spec as unknown as Holder, GENUI_SPEC_SCHEMA) as unknown as GenuiSpec;
}
