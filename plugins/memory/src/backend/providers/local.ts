import type {
  MemoryEvidence,
  MemoryEvidenceItem,
  MemoryMutationReceipt,
  MemoryProjectionRequest,
  MemoryProviderDefinition,
  MemoryReadGrant,
  MemoryRecord,
  MemorySourceAction,
  MemorySourceDefinition,
  MemorySourceDriver,
  MemorySourceFacts,
  MemorySourceRoute,
  MemorySourceRuntimeContext,
  MemoryViewRequest,
  MemoryWriteInput,
} from "../../shared/contracts";
import { COMPOSABLE_MEMORY_API_VERSION } from "../../shared/contracts";
import { digestJson, newMemoryId } from "../helpers/identity";
import {
  isMemoryImportance,
  isMemoryTarget,
  optionalText,
  requireBranches,
  truncateText,
} from "../../shared/defaults";
import {
  MemoryConflictError,
  MemoryValidationError,
} from "../../shared/errors";
import { LayeredMemoryService } from "../services/LayeredMemoryService";

/**
 * @description JSON Schema accepted by the search, recall and related routes
 * @type {Record<string, unknown>}
 */
const SEARCH_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    query: { type: "string" },
    target: { type: "string", enum: ["user", "memory"] },
    limit: { type: "integer", minimum: 1, maximum: 50 },
    offset: { type: "integer", minimum: 0 },
  },
};

/**
 * @description JSON Schema accepted by the mutate action
 * @type {Record<string, unknown>}
 */
const MUTATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["action"],
  properties: {
    action: { type: "string", enum: ["add", "replace", "remove"] },
    target: { type: "string", enum: ["user", "memory"] },
    content: { type: "string" },
    oldText: { type: "string" },
    importance: { type: "string", enum: ["critical", "normal", "low"] },
    branches: { type: "array", items: { type: "string" } },
  },
};

/**
 * @description Literal search route offered by the local source
 * @type {MemorySourceRoute}
 */
const SEARCH_ROUTE: MemorySourceRoute = {
  id: "search",
  description:
    "Read entries from this memory source. Match literal query text, optionally filter target; use an empty query to browse.",
  capability: "search",
  inputSchema: SEARCH_SCHEMA,
  maxCalls: 4,
  maxResults: 50,
  maxCharacters: 16_000,
};

/**
 * @description Importance/recency-ordered recall route offered by persisted layers
 * @type {MemorySourceRoute}
 */
const RECALL_ROUTE: MemorySourceRoute = {
  id: "recall",
  description:
    "Recall the most relevant entries from this memory source by literal text and target, ordered by importance and recency.",
  capability: "search",
  inputSchema: SEARCH_SCHEMA,
  maxCalls: 4,
  maxResults: 50,
  maxCharacters: 16_000,
};

/**
 * @description Word-overlap relatedness route offered by persisted layers
 * @type {MemorySourceRoute}
 */
const RELATED_ROUTE: MemorySourceRoute = {
  id: "related",
  description:
    "Find entries in this memory source that share words with the query; useful for related context.",
  capability: "search",
  inputSchema: SEARCH_SCHEMA,
  maxCalls: 4,
  maxResults: 50,
  maxCharacters: 16_000,
};

/**
 * @description Count-and-limits inspection route offered by persisted layers
 * @type {MemorySourceRoute}
 */
const INSPECT_ROUTE: MemorySourceRoute = {
  id: "inspect",
  description: "Inspect entry counts and limits for this memory source.",
  capability: "status",
  inputSchema: { type: "object", additionalProperties: false, properties: {} },
  maxCalls: 2,
  maxResults: 8,
  maxCharacters: 4_000,
};

/**
 * @description Exact-write mutation action offered by every local source
 * @type {MemorySourceAction}
 */
const MUTATE_ACTION: MemorySourceAction = {
  id: "mutate",
  description:
    "Add, replace, or remove an entry in this memory source. Replace and remove require oldText matching one existing entry.",
  capability: "write",
  inputSchema: MUTATE_SCHEMA,
};

/**
 * @description Convert records into bounded evidence items
 * @summary Stops at the character budget and reports truncation when it drops
 * an item or shortens its text. Each item keeps layer/target provenance and the
 * pinned grant revision.
 * @param {MemoryRecord[]} records - records to convert.
 * @param {MemoryReadGrant} grant - grant the read is pinned to.
 * @param {number} maxCharacters - character budget for all items.
 * @returns {{ items: MemoryEvidenceItem[], truncated: boolean }} the items and truncation flag.
 */
function recordItems(
  records: readonly MemoryRecord[],
  grant: MemoryReadGrant,
  maxCharacters: number
): { items: MemoryEvidenceItem[]; truncated: boolean } {
  let remaining = maxCharacters;
  let truncated = false;
  const items: MemoryEvidenceItem[] = [];
  for (const record of records) {
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    const text = truncateText(record.content, remaining);
    remaining -= text.length;
    if (text !== record.content) truncated = true;
    items.push({
      id: record.id,
      text,
      revision: grant.revision,
      provenance: {
        layer: record.layer,
        target: record.target,
        importance: record.importance,
        kind: record.kind,
        ...(record.name === "" ? {} : { name: record.name }),
      },
    });
  }
  return { items, truncated };
}

/**
 * @description Validate and normalize search-route input
 * @summary Defaults `limit` to 10 (capped at 50) and `offset` to 0, lowercases
 * the query, and rejects malformed values.
 * @param {Record<string, unknown>} input - raw route input.
 * @returns {{ query: string, target?: "user" | "memory", limit: number, offset: number }} normalized input.
 * @throws {MemoryValidationError} when a supplied value has the wrong type or range.
 */
function queryInput(input: Record<string, unknown>): {
  query: string;
  target?: "user" | "memory";
  limit: number;
  offset: number;
} {
  const rawQuery = input.query;
  if (rawQuery !== undefined && typeof rawQuery !== "string") {
    throw new MemoryValidationError("query must be a string");
  }
  const target = input.target;
  if (target !== undefined && !isMemoryTarget(target)) {
    throw new MemoryValidationError("target must be user or memory");
  }
  const rawLimit = input.limit;
  const limit =
    rawLimit === undefined
      ? 10
      : typeof rawLimit === "number" &&
          Number.isInteger(rawLimit) &&
          rawLimit >= 1
        ? Math.min(50, rawLimit)
        : (() => {
            throw new MemoryValidationError("limit must be a positive integer");
          })();
  const rawOffset = input.offset;
  const offset =
    rawOffset === undefined
      ? 0
      : typeof rawOffset === "number" &&
          Number.isInteger(rawOffset) &&
          rawOffset >= 0
        ? rawOffset
        : (() => {
            throw new MemoryValidationError(
              "offset must be a non-negative integer"
            );
          })();
  return {
    query: String(rawQuery ?? "").trim().toLowerCase(),
    target,
    limit,
    offset,
  };
}

/**
 * @description Validate and normalize mutate-action input
 * @summary Maps the flat tool input onto {@link MemoryWriteInput}, dropping
 * absent optional fields and validating branches.
 * @param {Record<string, unknown>} input - raw action input.
 * @returns {MemoryWriteInput} normalized write input.
 * @throws {MemoryValidationError} when the action, target or importance is invalid.
 */
function mutationInput(input: Record<string, unknown>): MemoryWriteInput {
  const action = input.action;
  if (action !== "add" && action !== "replace" && action !== "remove") {
    throw new MemoryValidationError("action must be add, replace or remove");
  }
  const target = input.target;
  if (target !== undefined && !isMemoryTarget(target)) {
    throw new MemoryValidationError("target must be user or memory");
  }
  const importance = input.importance;
  if (importance !== undefined && !isMemoryImportance(importance)) {
    throw new MemoryValidationError(
      "importance must be critical, normal or low"
    );
  }
  const content = optionalText(input.content, "content");
  const oldText = optionalText(input.oldText, "oldText");
  return {
    action,
    ...(target === undefined ? {} : { target }),
    ...(content === undefined ? {} : { content }),
    ...(oldText === undefined ? {} : { oldText }),
    ...(importance === undefined ? {} : { importance }),
    ...(input.branches === undefined
      ? {}
      : { branches: requireBranches(input.branches) }),
  };
}

/**
 * @description Render a layer's records as projected text
 * @summary Working memory is rendered as `USER.md` and `MEMORY.md` sections
 * joined by a section separator; persisted layers render as a compact bulleted
 * list with importance, name and a bounded content excerpt.
 * @param {"working" | "project" | "cross-session"} layer - layer being rendered.
 * @param {MemoryRecord[]} records - records to render.
 * @returns {string} projected text.
 */
function layerText(
  layer: "working" | "project" | "cross-session",
  records: readonly MemoryRecord[]
): string {
  if (layer === "working") {
    const user = records.filter((entry) => entry.target === "user");
    const memory = records.filter((entry) => entry.target === "memory");
    return [
      "USER.md (user profile)",
      user.map((entry) => entry.content).join("\n§\n"),
      "",
      "MEMORY.md (working reference)",
      memory.map((entry) => entry.content).join("\n§\n"),
    ]
      .join("\n")
      .trim();
  }
  return records
    .map(
      (entry) =>
        `- [${entry.importance}${
          entry.name === "" ? "" : `; ${entry.name}`
        }] ${truncateText(entry.content, 240)}`
    )
    .join("\n");
}

/**
 * @description Build the runtime driver for one local layer
 * @summary Implements facts/project/query/mutate over {@link LayeredMemoryService}.
 * Projection throws when the revision drifted, and mutation throws when the
 * write did not change the revision; success produces a committed receipt.
 * @param {LayeredMemoryService} memory - layered memory service backing the source.
 * @param {"working" | "project" | "cross-session"} layer - layer this driver serves.
 * @param {MemorySourceRuntimeContext} context - registration context.
 * @returns {MemorySourceDriver} the layer driver.
 */
function createDriver(
  memory: LayeredMemoryService,
  layer: "working" | "project" | "cross-session",
  context: MemorySourceRuntimeContext
): MemorySourceDriver {
  const routes: MemorySourceRoute[] =
    layer === "working"
      ? [SEARCH_ROUTE]
      : [SEARCH_ROUTE, RECALL_ROUTE, RELATED_ROUTE, INSPECT_ROUTE];
  return {
    async facts(request: MemoryViewRequest): Promise<MemorySourceFacts> {
      const revision = await memory.revision(layer, request.scope.sessionId);
      const records = await memory.records(layer, request.scope.sessionId);
      return {
        sourceInstanceKey: context.sourceInstanceKey,
        sourceTypeId: layer,
        role:
          layer === "working"
            ? "working-context"
            : layer === "project"
              ? "narrative"
              : "durable-evidence",
        availability: "ready",
        revision,
        capabilities: ["status", "project", "search", "write"],
        routeIds: routes.map((route) => route.id),
        actionIds: [MUTATE_ACTION.id],
        ...(records.length === 0 ? {} : { hints: { count: records.length } }),
      };
    },
    async project(request: MemoryProjectionRequest): Promise<{
      fragments: Array<{
        id: string;
        sourceInstanceKey: string;
        mode: "eager" | "routed";
        text: string;
        revision: string;
        provenance: Record<string, unknown>;
      }>;
      readGrant?: MemoryReadGrant;
    }> {
      const records = await memory.records(layer, request.scope.sessionId);
      const revision = await memory.revision(layer, request.scope.sessionId);
      if (revision !== request.expectedRevision) {
        throw new MemoryConflictError(
          `The ${layer} memory revision changed during View composition`
        );
      }
      const readGrant: MemoryReadGrant = {
        id: `${context.sourceInstanceKey}/grant/${revision}`,
        sourceInstanceKey: context.sourceInstanceKey,
        schema: `dsh-mnemon.${layer}/v1`,
        value: records,
        revision,
        consistency: "exact-snapshot",
      };
      if (!request.includeProjection) return { fragments: [], readGrant };
      const full = layerText(layer, records);
      const text = truncateText(full, request.maxCharacters);
      return {
        fragments: [
          {
            id: `${context.sourceInstanceKey}/projection`,
            sourceInstanceKey: context.sourceInstanceKey,
            mode: request.mode,
            text,
            revision,
            provenance: {
              sourceTypeId: layer,
              count: records.length,
              truncated: text.length < full.length,
            },
          },
        ],
        readGrant,
      };
    },
    async query(request): Promise<MemoryEvidence> {
      const grant = request.grant;
      if (!grant || grant.sourceInstanceKey !== context.sourceInstanceKey) {
        throw new MemoryValidationError(
          "The route requires a ReadGrant bound to this source"
        );
      }
      if (!Array.isArray(grant.value)) {
        throw new MemoryValidationError("The ReadGrant value is malformed");
      }
      const records = grant.value as MemoryRecord[];
      const observedAt = new Date().toISOString();
      if (request.route.sourceRouteId === "inspect") {
        return {
          id: `evidence:${newMemoryId()}`,
          viewId: request.view.id,
          routeId: request.route.id,
          sourceInstanceKey: context.sourceInstanceKey,
          observedAt,
          items: [
            {
              id: `${layer}:count`,
              text: `${layer} memory holds ${records.length} entr${
                records.length === 1 ? "y" : "ies"
              }.`,
              provenance: { layer, count: records.length },
              revision: grant.revision,
            },
          ],
          truncated: false,
          metadata: { total: records.length },
        };
      }
      const parsed = queryInput(request.input);
      let matched = records.filter(
        (entry) =>
          (parsed.target === undefined || entry.target === parsed.target) &&
          (parsed.query === "" ||
            entry.content.toLowerCase().includes(parsed.query))
      );
      if (request.route.sourceRouteId === "related") {
        const words = new Set(
          parsed.query.split(/\s+/u).filter((word) => word.length > 3)
        );
        matched = records.filter((entry) => {
          if (parsed.query === "") return true;
          const content = entry.content.toLowerCase();
          for (const word of words) {
            if (content.includes(word)) return true;
          }
          return false;
        });
      }
      if (request.route.sourceRouteId === "recall") {
        const weight = { critical: 0, normal: 1, low: 2 } as const;
        matched = [...matched].sort((left, right) => {
          const rank = weight[left.importance] - weight[right.importance];
          return rank !== 0 ? rank : right.updatedAt - left.updatedAt;
        });
      }
      const limit = Math.min(request.route.maxResults ?? 50, parsed.limit);
      const selected = matched.slice(parsed.offset, parsed.offset + limit);
      const { items, truncated } = recordItems(
        selected,
        grant,
        request.route.maxCharacters ?? 16_000
      );
      const nextOffset = parsed.offset + items.length;
      return {
        id: `evidence:${newMemoryId()}`,
        viewId: request.view.id,
        routeId: request.route.id,
        sourceInstanceKey: context.sourceInstanceKey,
        observedAt,
        items,
        truncated: truncated || nextOffset < matched.length,
        metadata: {
          total: matched.length,
          offset: parsed.offset,
          ...(nextOffset < matched.length ? { nextOffset } : {}),
        },
      };
    },
    async mutate(request): Promise<MemoryMutationReceipt> {
      const input = mutationInput(request.input);
      const before = await memory.revision(
        layer,
        request.view.scope.sessionId
      );
      const record = await memory.remember(
        { ...input, layer },
        request.view.scope.sessionId
      );
      const revision = await memory.revision(
        layer,
        request.view.scope.sessionId
      );
      if (revision === before) {
        throw new MemoryConflictError(
          `The ${layer} mutation did not change the source revision`
        );
      }
      return {
        id: `receipt:${newMemoryId()}`,
        viewId: request.view.id,
        offerId: request.offer.id,
        sourceInstanceKey: context.sourceInstanceKey,
        status: "succeeded",
        completion: "committed",
        committedAt: new Date().toISOString(),
        revision,
        details: {
          layer,
          action: input.action,
          id: record.id,
          digest: digestJson(record),
        },
      };
    },
  };
}

/**
 * @description Build a source definition for one local layer
 * @summary Wraps the layer driver in a manifest declaring the layer's role,
 * routes, `mutate` action and `exact-snapshot` consistency.
 * @param {LayeredMemoryService} memory - layered memory service backing the source.
 * @param {"working" | "project" | "cross-session"} typeId - layer used as source type id.
 * @param {"working-context" | "narrative" | "durable-evidence"} role - composition role.
 * @param {MemorySourceRoute[]} routes - routes the manifest declares.
 * @returns {MemorySourceDefinition} the source definition.
 */
function source(
  memory: LayeredMemoryService,
  typeId: "working" | "project" | "cross-session",
  role: "working-context" | "narrative" | "durable-evidence",
  routes: MemorySourceRoute[]
): MemorySourceDefinition {
  return {
    manifest: {
      apiVersion: COMPOSABLE_MEMORY_API_VERSION,
      kind: "source",
      typeId,
      packageName: "@decaf-ts/harness-memory",
      role,
      capabilities: ["status", "project", "search", "write"],
      consistency: "exact-snapshot",
      routes,
      actions: [MUTATE_ACTION],
    },
    create(context) {
      return createDriver(memory, typeId, context);
    },
  };
}

/**
 * @description Build the built-in local memory provider
 * @summary Contributes three sources backed by {@link LayeredMemoryService}:
 * `working` (working-context), `project` (narrative) and `cross-session`
 * (durable-evidence). All are local, bind to the workspace automatically, make
 * no network calls, and demand no secret fields.
 * @param {LayeredMemoryService} memory - layered memory service the sources read and write.
 * @returns {MemoryProviderDefinition} the provider definition to register.
 * @function createLocalProviderDefinition
 * @category Plugins
 * @memberOf module:harness-memory
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import {
 *   LayeredMemoryService,
 *   createLocalProviderDefinition,
 * } from "@decaf-ts/harness-memory";
 *
 * const memory = Service.get<LayeredMemoryService>("harness-memory");
 * const provider = createLocalProviderDefinition(memory);
 * ```
 */
export function createLocalProviderDefinition(
  memory: LayeredMemoryService
): MemoryProviderDefinition {
  return {
    descriptor: {
      id: "mnemon-native",
      label: "Mnemon Native",
      kind: "local",
      workspaceBinding: "automatic",
      summary:
        "Layered local-first memory with exact writes, bounded projections and receipted mutations.",
      capabilities: [
        "search",
        "browse",
        "related",
        "remember",
        "forget",
        "writeMode:exact",
      ],
      fields: [],
    },
    sources: [
      source(memory, "working", "working-context", [SEARCH_ROUTE]),
      source(memory, "project", "narrative", [
        SEARCH_ROUTE,
        RECALL_ROUTE,
        RELATED_ROUTE,
        INSPECT_ROUTE,
      ]),
      source(memory, "cross-session", "durable-evidence", [
        SEARCH_ROUTE,
        RECALL_ROUTE,
        RELATED_ROUTE,
        INSPECT_ROUTE,
      ]),
    ],
  };
}
