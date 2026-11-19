import { WorkflowValidationError } from "../errors.js";
import type { RoleShape, RoleSpec } from "./role-manifest.js";

/**
 * @description A configured model route for a role
 * @summary Either an explicit provider/model pair (with an optional reasoning
 * effort) or the `inherit` marker, which leaves the parent route in place.
 * @interface WorkflowRoute
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowRoute {
  /** Active harness provider id the route names, when explicit. */
  provider?: string;
  /** Model id served by that provider, when explicit. */
  model?: string;
  /** Reasoning effort token requested for the route. */
  reasoningEffort?: string;
  /** When true, the child inherits the parent route. */
  inherit?: true;
}

/**
 * @description Values accepted as an inherit marker
 * @const INHERIT_ALIASES
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const INHERIT_ALIASES = ["inherit-parent", "auto"] as const;

/**
 * @description Whether a value is a valid inherit marker
 * @param {unknown} value - the value to test.
 * @return {boolean} true for `inherit-parent` or `auto`.
 * @function isInheritAlias
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function isInheritAlias(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (INHERIT_ALIASES as readonly string[]).includes(value)
  );
}

/**
 * @description Validate and normalize one route entry
 * @summary Accepts `{ inherit: true }`, an inherit alias string, or an object
 * carrying both `provider` and `model` with an optional `reasoningEffort`.
 * @param {unknown} value - the raw route entry.
 * @param {number} index - the entry index used in error messages.
 * @return {WorkflowRoute} the normalized route.
 * @throws {WorkflowValidationError} when the entry is malformed.
 * @function parseRouteEntry
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function parseRouteEntry(value: unknown, index = 0): WorkflowRoute {
  if (isInheritAlias(value)) return { inherit: true };
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new WorkflowValidationError(
      `route entry ${index + 1} must be an object or an inherit alias`
    );
  }
  const record = value as Record<string, unknown>;
  if (record["inherit"] === true) return { inherit: true };
  const provider = record["provider"];
  const model = record["model"];
  const effort = record["reasoningEffort"] ?? record["effort"];
  if (typeof provider !== "string" || provider.trim() === "") {
    throw new WorkflowValidationError(
      `route entry ${index + 1} requires a non-empty provider`
    );
  }
  if (typeof model !== "string" || model.trim() === "") {
    throw new WorkflowValidationError(
      `route entry ${index + 1} requires a non-empty model`
    );
  }
  if (effort !== undefined && (typeof effort !== "string" || effort.trim() === "")) {
    throw new WorkflowValidationError(
      `route entry ${index + 1} reasoningEffort must be a non-empty string when present`
    );
  }
  return {
    provider: provider.trim(),
    model: model.trim(),
    ...(typeof effort === "string" ? { reasoningEffort: effort.trim() } : {}),
  };
}

/**
 * @description Validate that a role's routes match its declared shape
 * @param {RoleSpec} spec - the role being configured.
 * @param {ReadonlyArray<WorkflowRoute>} routes - the normalized routes.
 * @return {string | undefined} a validation message, or undefined when valid.
 * @function validateRoleRouteShape
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function validateRoleRouteShape(
  spec: RoleSpec,
  routes: ReadonlyArray<WorkflowRoute>
): string | undefined {
  if (routes.length === 0) return "routes are empty";
  if (spec.shape === "single" && routes.length !== 1) {
    return "a single-route role accepts exactly one route";
  }
  return undefined;
}

/**
 * @description Validate and normalize a complete route list for one role
 * @param {RoleSpec} spec - the role being configured.
 * @param {unknown} value - the raw route list.
 * @return {Array<WorkflowRoute>} the normalized routes.
 * @throws {WorkflowValidationError} when the list is malformed or violates the role shape.
 * @function normalizeRoleRoutes
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function normalizeRoleRoutes(
  spec: RoleSpec,
  value: unknown
): WorkflowRoute[] {
  if (!Array.isArray(value)) {
    throw new WorkflowValidationError(
      `role "${spec.key}" routes must be an array`
    );
  }
  const routes = value.map((entry, index) => parseRouteEntry(entry, index));
  const issue = validateRoleRouteShape(spec, routes);
  if (issue) {
    throw new WorkflowValidationError(`role "${spec.key}": ${issue}`);
  }
  return routes;
}

/**
 * @description Describe a route for model-facing text
 * @param {WorkflowRoute} route - the route to render.
 * @return {string} the compact route description.
 * @function renderRoute
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function renderRoute(route: WorkflowRoute): string {
  if (route.inherit) return "inherit-parent";
  const parts = [`provider=${route.provider}`, `model=${route.model}`];
  if (route.reasoningEffort !== undefined) {
    parts.push(`reasoningEffort=${route.reasoningEffort}`);
  }
  return parts.join(" ");
}

/**
 * @description Read the role shape label
 * @param {RoleShape} shape - the role shape.
 * @return {string} the usage sentence for the shape.
 * @function shapeUsage
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function shapeUsage(shape: RoleShape): string {
  return shape === "list"
    ? "multiple configured routes; the caller picks one"
    : "one child on the role's single configured route";
}
