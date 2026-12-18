import type { MaybeContextualArg } from "@decaf-ts/core";

/**
 * @description Ordered identifiers of the built-in inspector providers
 * @const INSPECTOR_PROVIDER_IDS
 * @category Plugins
 */
export const INSPECTOR_PROVIDER_IDS = [
  "services",
  "events",
  "plugins",
  "tools",
  "skills",
  "prompts",
  "routes",
  "config",
  "api",
  "all",
] as const;

/**
 * @description Identifier of an inspector provider or the `all` aggregator
 * @typedef InspectorProviderId
 * @category Plugins
 */
export type InspectorProviderId = (typeof INSPECTOR_PROVIDER_IDS)[number];

/**
 * @description Detail level requested from an inspector provider
 * @typedef InspectorQueryDetail
 * @category Plugins
 */
export type InspectorQueryDetail = "summary" | "full";

/**
 * @description Query passed to an inspector provider
 * @interface InspectorQuery
 * @category Plugins
 */
export interface InspectorQuery {
  provider?: InspectorProviderId;
  id?: string;
  detail?: InspectorQueryDetail;
}

/**
 * @description Self-description of an inspector provider for tool schemas
 * @interface InspectorProviderDescriptor
 * @category Plugins
 */
export interface InspectorProviderDescriptor {
  id: string;
  description: string;
  filters: string[];
}

/**
 * @description Contract implemented by read-only inspection providers
 * @interface InspectorProvider
 * @category Plugins
 */
export interface InspectorProvider {
  readonly id: string;
  readonly description: string;
  describe(): InspectorProviderDescriptor;
  query(
    args: InspectorQuery,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<unknown>;
}

/**
 * @description Availability summary for one runtime service key
 * @interface InspectorServiceAvailability
 * @category Plugins
 */
export interface InspectorServiceAvailability {
  key: string;
  capability?: string;
  serviceKey: string;
  available: boolean;
  source: "provider" | "seam" | "capability" | "injectable" | "none";
  owners: string[];
  overrides: Array<{
    owner: string;
    source: "provider" | "seam" | "capability";
    active: boolean;
  }>;
}

/**
 * @description Maximum array/object entries returned per inspector collection
 * @const INSPECTOR_MAX_ITEMS
 * @category Plugins
 */
export const INSPECTOR_MAX_ITEMS = 200;
/**
 * @description Maximum string length kept in an inspection result
 * @const INSPECTOR_MAX_STRING_CHARS
 * @category Plugins
 */
export const INSPECTOR_MAX_STRING_CHARS = 4096;
/**
 * @description Maximum nesting depth traversed in an inspection result
 * @const INSPECTOR_MAX_DEPTH
 * @category Plugins
 */
export const INSPECTOR_MAX_DEPTH = 12;

/**
 * @description Bounds an inspection value by depth, item count, and string size
 * @param {unknown} value - value to bound recursively.
 * @param {number} [depth] - current nesting depth.
 * @return {unknown} the bounded copy with truncation markers.
 * @function boundInspectorValue
 */
export function boundInspectorValue(
  value: unknown,
  depth = 0
): unknown {
  if (typeof value === "string") {
    if (value.length <= INSPECTOR_MAX_STRING_CHARS) return value;
    return `${value.slice(0, INSPECTOR_MAX_STRING_CHARS)}…[truncated]`;
  }
  if (value === null || value === undefined) return value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) {
    if (depth >= INSPECTOR_MAX_DEPTH) return "[max depth reached]";
    return value
      .slice(0, INSPECTOR_MAX_ITEMS)
      .map((entry) => boundInspectorValue(entry, depth + 1));
  }
  if (depth >= INSPECTOR_MAX_DEPTH) return "[max depth reached]";
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(
    value as Record<string, unknown>
  ).slice(0, INSPECTOR_MAX_ITEMS)) {
    output[key] = boundInspectorValue(entry, depth + 1);
  }
  return output;
}
