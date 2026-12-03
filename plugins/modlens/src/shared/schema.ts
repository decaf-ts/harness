import type { VisionResult } from "./contracts.js";
import { ModlensProviderError } from "./errors.js";

/**
 * @description Minimal JSON Schema node used by the vision contract
 * @interface JsonSchemaNode
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface JsonSchemaNode {
  type?: string;
  properties?: Record<string, JsonSchemaNode>;
  required?: readonly string[];
  items?: JsonSchemaNode;
  enum?: readonly string[];
  description?: string;
  anyOf?: JsonSchemaNode[];
  additionalProperties?: boolean;
}

/**
 * @description JSON Schema for a validated {@link VisionResult}
 * @summary Shared with every provider: inline APIs send it as a structured
 * output schema and CLI providers send its JSON form. `visual` is listed as
 * required by the schema while the TypeScript type marks it optional; the
 * normalizer fills or drops empty optionals before validation.
 * @const {object}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const VISION_RESULT_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    ocr: {
      type: "object",
      properties: {
        full_text: { type: "string" },
        lines: {
          type: "array",
          items: {
            type: "object",
            properties: {
              text: { type: "string" },
              language: { type: "string" },
            },
            required: ["text"],
          },
        },
      },
      required: ["full_text", "lines"],
    },
    layout: {
      type: "object",
      properties: {
        regions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              type: {
                type: "string",
                description:
                  "A short kind for this region. Prefer a common one where it fits: title, heading, paragraph, list, table, chart, form, code, image, icon, link, nav, button, search. Any other short label is fine when none of those describe it.",
              },
              reading_order: { type: "number" },
              text: { type: "string" },
            },
            required: ["type", "reading_order", "text"],
          },
        },
      },
      required: ["regions"],
    },
    semantics: {
      type: "object",
      properties: {
        scene: { type: "string" },
        intent: { type: "string" },
        entities: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              type: { type: "string" },
              evidence: { type: "string" },
            },
            required: ["name", "type"],
          },
        },
        relations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              subject: { type: "string" },
              predicate: { type: "string" },
              object: { type: "string" },
            },
            required: ["subject", "predicate", "object"],
          },
        },
      },
      required: ["scene", "entities"],
    },
    visual: {
      type: "object",
      properties: {
        dominant_colors: { type: "array", items: { type: "string" } },
        style: { type: "string" },
        notes: { type: "array", items: { type: "string" } },
      },
    },
    uncertainty: { type: "array", items: { type: "string" } },
  },
  required: [
    "summary",
    "ocr",
    "layout",
    "semantics",
    "visual",
    "uncertainty",
  ],
} as const;

/**
 * @description Convert a schema to a provider-strict object schema
 * @summary Recursively makes every object property required, represents
 * optional properties as `anyOf: [schema, null]`, and sets
 * `additionalProperties: false` so strict structured-output modes accept it.
 * @param {JsonSchemaNode} node - schema to convert.
 * @returns {JsonSchemaNode} the strict schema.
 * @function strictSchema
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function strictSchema(node: JsonSchemaNode): JsonSchemaNode {
  if (node.type === "object") {
    const properties: Record<string, JsonSchemaNode> = {};
    const required = node.required ?? [];
    for (const [key, child] of Object.entries(node.properties ?? {})) {
      const strict = strictSchema(child);
      properties[key] = required.includes(key)
        ? strict
        : { anyOf: [strict, { type: "null" }] };
    }
    return {
      type: "object",
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    };
  }
  if (node.type === "array" && node.items) {
    return { ...node, items: strictSchema(node.items) };
  }
  return node;
}

/**
 * @description Build an OpenAI-compatible structured response format
 * @summary Wraps the strict vision schema as a named `json_schema` response
 * format for gateways that support `response_format`.
 * @returns {Record<string, unknown>} the `response_format` body fragment.
 * @function visionResponseFormat
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function visionResponseFormat(): Record<string, unknown> {
  return {
    type: "json_schema",
    json_schema: {
      name: "vision_result",
      strict: true,
      schema: strictSchema(VISION_RESULT_SCHEMA as JsonSchemaNode),
    },
  };
}

/**
 * @description Serialize the vision schema for CLI providers
 * @returns {string} the schema as compact JSON.
 * @function visionResultSchemaJson
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function visionResultSchemaJson(): string {
  return JSON.stringify(VISION_RESULT_SCHEMA);
}

/**
 * @description List schema violations in a candidate result
 * @summary Returns dotted paths for missing required fields and wrong types,
 * used to fail one provider and continue failover.
 * @param {unknown} result - candidate result.
 * @returns {string[]} violating field paths; empty when valid.
 * @function missingSchemaFields
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function missingSchemaFields(result: unknown): string[] {
  return schemaViolations(
    VISION_RESULT_SCHEMA as JsonSchemaNode,
    result,
    ""
  );
}

/**
 * @description Drop `null` values from non-required optional fields
 * @summary Providers that fill optional properties with `null` are normalized
 * to the contract by removing those values recursively.
 * @param {unknown} value - candidate value.
 * @param {JsonSchemaNode} schema - schema describing the value.
 * @returns {unknown} the cleaned value.
 * @function withoutEmptyOptionals
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function withoutEmptyOptionals(
  value: unknown,
  schema: JsonSchemaNode
): unknown {
  if (schema.type === "object") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return value;
    }
    const record = value as Record<string, unknown>;
    const cleaned: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(record)) {
      const childSchema = schema.properties?.[key];
      const isRequired = schema.required?.includes(key) ?? false;
      if (entry === null && !isRequired) {
        continue;
      }
      cleaned[key] = childSchema
        ? withoutEmptyOptionals(entry, childSchema)
        : entry;
    }
    return cleaned;
  }
  if (schema.type === "array" && schema.items && Array.isArray(value)) {
    const itemSchema = schema.items;
    return value.map((item) => withoutEmptyOptionals(item, itemSchema));
  }
  return value;
}

/**
 * @description Normalize a provider result to the vision contract
 * @summary Applies {@link withoutEmptyOptionals} against the vision schema.
 * @param {unknown} result - candidate provider result.
 * @returns {unknown} the normalized result.
 * @function normalizeVisionResult
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function normalizeVisionResult(result: unknown): unknown {
  return withoutEmptyOptionals(
    result,
    VISION_RESULT_SCHEMA as JsonSchemaNode
  );
}

/**
 * @description Collect schema violations recursively
 * @summary Checks objects, arrays, strings (including enums) and finite
 * numbers, returning dotted or indexed paths for every violation found.
 * @param {JsonSchemaNode} schema - schema to check against.
 * @param {unknown} value - candidate value.
 * @param {string} path - current path prefix used in messages.
 * @returns {string[]} violating paths; empty when valid.
 * @function schemaViolations
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function schemaViolations(
  schema: JsonSchemaNode,
  value: unknown,
  path: string
): string[] {
  const label = path || "(root)";

  if (schema.type === "object") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return [label];
    }
    const record = value as Record<string, unknown>;
    const violations: string[] = [];
    for (const [key, childSchema] of Object.entries(schema.properties ?? {})) {
      const childPath = path ? `${path}.${key}` : key;
      const isRequired = schema.required?.includes(key) ?? false;
      if (!(key in record) || record[key] === undefined) {
        if (isRequired) {
          violations.push(childPath);
        }
        continue;
      }
      violations.push(
        ...schemaViolations(childSchema, record[key], childPath)
      );
    }
    return violations;
  }

  if (schema.type === "array") {
    if (!Array.isArray(value)) {
      return [label];
    }
    if (!schema.items) {
      return [];
    }
    const itemSchema = schema.items;
    return value.flatMap((item, index) =>
      schemaViolations(itemSchema, item, `${path}[${index}]`)
    );
  }

  if (schema.type === "string") {
    if (typeof value !== "string") {
      return [label];
    }
    if (schema.enum && !schema.enum.includes(value)) {
      return [label];
    }
    return [];
  }

  if (schema.type === "number") {
    return typeof value === "number" && Number.isFinite(value) ? [] : [label];
  }

  return [];
}

/**
 * @description Normalize and validate a provider result
 * @summary Normalizes the candidate, checks it against the vision schema, and
 * throws with the offending provider named when anything is wrong or missing.
 * @param {unknown} value - candidate provider result.
 * @param {string} provider - provider name used in the error message.
 * @returns {VisionResult} the validated result.
 * @throws {ModlensProviderError} when the result does not match the schema.
 * @function assertVisionResult
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function assertVisionResult(value: unknown, provider: string): VisionResult {
  const normalized = normalizeVisionResult(value);
  const missing = missingSchemaFields(normalized);
  if (missing.length > 0) {
    throw new ModlensProviderError(
      `${provider} returned a result that does not match the vision schema (wrong or missing: ${missing.join(", ")}).`
    );
  }
  return normalized as VisionResult;
}
