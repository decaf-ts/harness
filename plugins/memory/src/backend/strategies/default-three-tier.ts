import type {
  MemoryAvailableSource,
  MemoryCompositionDiagnostic,
  MemorySourceRole,
  MemoryStrategyDefinition,
  MemoryViewRequest,
  MemoryViewSpec,
} from "../../shared/contracts.js";
import { COMPOSABLE_MEMORY_API_VERSION } from "../../shared/contracts.js";
import {
  MEMORY_ROUTING_GUIDANCE,
  MEMORY_STRATEGY_GUIDANCE,
} from "../../shared/defaults.js";

/**
 * @description Source roles the default strategy admits
 * @summary Any other role is reported as an `unsupported-source-role`
 * diagnostic and contributes nothing to the View.
 * @type {readonly MemorySourceRole[]}
 */
const VIEW_ROLES: readonly MemorySourceRole[] = [
  "working-context",
  "narrative",
  "durable-evidence",
];

/**
 * @description Source-local route ids the default strategy allows through
 * @type {Set<string>}
 */
const ALLOWED_ROUTES = new Set(["search", "recall", "related", "inspect"]);

/**
 * @description Select the single available source for a role
 * @summary Sorts matches by instance key and rejects ambiguity: two available
 * sources with the same role make the composition fail because the strategy
 * cannot choose deterministically.
 * @param {readonly MemoryAvailableSource[]} sources - sources available this turn.
 * @param {MemorySourceRole} role - role to select.
 * @returns {MemoryAvailableSource | undefined} the sole source, or `undefined` when none is available.
 * @throws {Error} when more than one available source declares the role.
 */
function soleSource(
  sources: readonly MemoryAvailableSource[],
  role: MemorySourceRole
): MemoryAvailableSource | undefined {
  const matches = sources
    .filter((source) => source.role === role && source.availability !== "unavailable")
    .sort((left, right) =>
      left.sourceInstanceKey.localeCompare(right.sourceInstanceKey)
    );
  if (matches.length > 1) {
    throw new Error(
      `The default-three-tier strategy found ambiguous ${role} sources`
    );
  }
  return matches[0];
}

/**
 * @description Report available sources whose role the strategy does not admit
 * @summary Produces one diagnostic per unsupported source so the View explains
 * why installed memory contributes nothing, instead of silently ignoring it.
 * @param {readonly MemoryAvailableSource[]} sources - sources available this turn.
 * @returns {MemoryCompositionDiagnostic[]} diagnostics in instance-key order.
 */
function unsupportedRoleDiagnostics(
  sources: readonly MemoryAvailableSource[]
): MemoryCompositionDiagnostic[] {
  return sources
    .filter(
      (source) =>
        source.availability !== "unavailable" &&
        !VIEW_ROLES.includes(source.role)
    )
    .sort((left, right) =>
      left.sourceInstanceKey.localeCompare(right.sourceInstanceKey)
    )
    .map((source) => ({
      code: "unsupported-source-role",
      message: `Installed source ${source.sourceInstanceKey} declares the role "${source.role}", which the default-three-tier strategy does not admit, so it contributes nothing to this View.`,
    }));
}

/**
 * @description Compose a three-tier View spec
 * @summary Allocates the projection budget in priority order: working memory
 * gets up to 90% and is projected eagerly; the remaining budget is split
 * between project and cross-session, which are projected as routed covers.
 * Only sources advertising the `project` capability receive a projection
 * allocation. The selected routes are filtered to
 * `search`, `recall`, `related` and `inspect`.
 * @param {MemoryViewRequest} request - scope, scenario, and budget.
 * @param {readonly MemoryAvailableSource[]} sources - sources available this turn.
 * @returns {MemoryViewSpec} the deterministic composition plan.
 * @throws {Error} when a role has more than one available source (via {@link soleSource}).
 */
function compose(
  request: MemoryViewRequest,
  sources: readonly MemoryAvailableSource[]
): MemoryViewSpec {
  const diagnostics = unsupportedRoleDiagnostics(sources);
  const working = soleSource(sources, "working-context");
  const project = soleSource(sources, "narrative");
  const crossSession = soleSource(sources, "durable-evidence");
  const selected = [working, project, crossSession].filter(
    (source): source is MemoryAvailableSource => source !== undefined
  );
  const budget = request.budget.maxProjectionCharacters;
  const workingBudget =
    working === undefined || !working.capabilities.includes("project")
      ? 0
      : Math.max(1, Math.floor(budget * 0.9));
  let remaining = Math.max(0, budget - workingBudget);
  const projectBudget =
    project === undefined ||
    !project.capabilities.includes("project") ||
    remaining === 0
      ? 0
      : Math.max(1, Math.floor(remaining / (crossSession === undefined ? 1 : 2)));
  remaining -= projectBudget;
  const crossBudget =
    crossSession === undefined ||
    !crossSession.capabilities.includes("project")
      ? 0
      : remaining;
  const allocation = new Map<string, number>();
  if (working !== undefined && workingBudget > 0) {
    allocation.set(working.sourceInstanceKey, workingBudget);
  }
  if (project !== undefined && projectBudget > 0) {
    allocation.set(project.sourceInstanceKey, projectBudget);
  }
  if (crossSession !== undefined && crossBudget > 0) {
    allocation.set(crossSession.sourceInstanceKey, crossBudget);
  }
  const spec: MemoryViewSpec = {
    strategyTypeId: "default-three-tier",
    guidance: {
      system: MEMORY_STRATEGY_GUIDANCE,
      routing: MEMORY_ROUTING_GUIDANCE,
    },
    sources: selected.map((source) => {
      const characters = allocation.get(source.sourceInstanceKey) ?? 0;
      return {
        sourceInstanceKey: source.sourceInstanceKey,
        required: false,
        ...(characters === 0
          ? {}
          : {
              projection: {
                mode:
                  source.role === "working-context"
                    ? ("eager" as const)
                    : ("routed" as const),
                maxCharacters: characters,
              },
            }),
        routeIds: source.routeIds.filter((id) => ALLOWED_ROUTES.has(id)),
        actionIds: [...source.actionIds],
      };
    }),
    explanation:
      "Project exact working memory eagerly, expose bounded project and cross-session covers, then route reads through View-pinned grants.",
  };
  return diagnostics.length === 0 ? spec : { ...spec, diagnostics };
}

/**
 * @description Default three-tier composition strategy
 * @summary Selects at most one working, narrative and durable-evidence source,
 * eagerly projects working memory, exposes project and cross-session covers,
 * and carries the trusted strategy and routing guidance. Deterministic: the
 * same request and sources always produce the same spec.
 * @const DEFAULT_THREE_TIER_STRATEGY
 * @type {MemoryStrategyDefinition}
 * @category Plugins
 * @memberOf module:harness-memory
 * @example
 * ```typescript
 * import { DEFAULT_THREE_TIER_STRATEGY } from "@decaf-ts/harness-memory";
 *
 * const spec = DEFAULT_THREE_TIER_STRATEGY.compose(
 *   {
 *     scope: { sessionId: "s-1" },
 *     scenario: "agent-turn",
 *     budget: {
 *       maxProjectionCharacters: 4096,
 *       maxRoutes: 8,
 *       maxActions: 4,
 *       maxEvidenceResults: 8,
 *       maxEvidenceCharacters: 4096,
 *     },
 *   },
 *   []
 * );
 * ```
 */
export const DEFAULT_THREE_TIER_STRATEGY: MemoryStrategyDefinition = {
  manifest: {
    apiVersion: COMPOSABLE_MEMORY_API_VERSION,
    kind: "strategy",
    typeId: "default-three-tier",
    packageName: "@decaf-ts/harness-memory",
    deterministic: true,
    supportedSourceRoles: [...VIEW_ROLES],
    maxSources: 32,
    maxRoutes: 32,
    maxActions: 32,
  },
  compose,
};
