/**
 * @description Shared derivation and invocation helpers for controller-route backed control operations.
 * @summary Defines the host controller-route contract consumed by control
 * providers, exposes the exposure and human-only guards, builds closed
 * argument schemas, forwards caller headers on in-process invocation, and
 * wraps host errors as control errors.
 */
import {
  PROTECTED_SAFE_TAG,
  controlError,
  isProtectedSettingKey,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";
import { hostService, wrapHostError } from "../helpers.js";
import { safeOpSegment, type JsonRecord } from "../contributions/catalogue.js";

/**
 * @description Metadata of one host Nest controller route
 * @summary Describes the derived route id, owning plugin or `harness` owner,
 * controller and handler names, HTTP method and path, path parameters, whether
 * the handler reads query/body/headers, whether it is an SSE route, whether it
 * may be invoked through control, and its default HTTP status.
 * @interface HostControllerRoute
 * @category Control
 * @memberOf module:harness-control
 */
export interface HostControllerRoute {
  routeId: string;
  owner: string;
  controller: string;
  handler: string;
  method: string;
  path: string;
  params: string[];
  query?: boolean;
  body?: boolean;
  headers?: boolean;
  sse?: boolean;
  invokable?: boolean;
  status?: number;
}

/**
 * @description Host service exposing derived controller routes to control
 * @summary Implemented by the harness `harness-controller-routes` service:
 * lists route metadata per owner, invokes one route in-process with forwarded
 * caller headers, and optionally notifies listeners when routes change.
 * @interface HostControllerRoutesService
 * @category Control
 * @memberOf module:harness-control
 */
export interface HostControllerRoutesService {
  list(owner?: string): HostControllerRoute[];
  invoke(
    routeId: string,
    invocation: {
      params?: Record<string, string>;
      query?: Record<string, unknown>;
      body?: unknown;
      headers?: Record<string, unknown>;
    }
  ): Promise<unknown>;
  onChange?(listener: (owner?: string) => void): () => void;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const HUMAN_ONLY_ROUTES: Array<{
  controller: string;
  handlers?: string[];
  path?: RegExp;
}> = [
  { controller: "InteractionsController", handlers: ["answer", "cancel"] },
  { controller: "ApprovalsController", handlers: ["respond", "createSession"] },
  {
    controller: "CreatorRequestsController",
    handlers: ["approve", "apply", "rollback"],
  },
  { controller: "CreatorController", handlers: ["unlock", "lock"] },
  { controller: "TerminalController", handlers: ["answer", "cancel"] },
  {
    controller: "WorkspaceSettingsController",
    handlers: ["check", "setPin"],
  },
  {
    controller: "RemoteController",
    handlers: ["decide", "setPin", "setTunnelToken"],
  },
  { controller: "SessionAutoResumeController", handlers: ["decide"] },
];

const SETTINGS_LIKE_SEGMENTS = [
  "settings",
  "config",
  "preferences",
  "harness-home",
  "general-settings",
  "workspace-settings",
];

const CREDENTIAL_KEY_PATTERN = /^(?:value|secret|secretValue|plaintext|password|apiKey)$/i;

const WRITE_ONLY_OR_REFERENCE_KEYS = new Set([
  "apikey",
  "apikeyorigin",
  "credentialref",
  "credentialname",
  "secretref",
  "secretrefs",
  "secretenv",
]);

/**
 * @description Resolves the host controller-route service
 * @summary Prefers the explicit candidate when it exposes `list`, otherwise
 * looks up `harness-controller-routes` in the decaf container; returns
 * undefined when neither is usable.
 * @param {HostControllerRoutesService} [candidate] - optional explicit route service.
 * @return {HostControllerRoutesService | undefined} the usable route service, if any.
 * @function resolveControllerRoutes
 * @category Control
 * @memberOf module:harness-control
 */
export function resolveControllerRoutes(
  candidate?: HostControllerRoutesService
): HostControllerRoutesService | undefined {
  if (candidate && typeof candidate.list === "function") return candidate;
  const service = hostService<HostControllerRoutesService>(
    "harness-controller-routes"
  );
  return service && typeof service.list === "function" ? service : undefined;
}

/**
 * @description Derives the control op segment from a controller handler name
 * @summary Converts camelCase/PascalCase handler names to lowercase kebab-case
 * (`assignWorkspace` -> `assign-workspace`, `cancelTurn` -> `cancel-turn`),
 * then normalizes through {@link safeOpSegment} (letters, digits, hyphens; at
 * most 48 characters).
 * @param {string} handler - controller method name.
 * @return {string} the safe kebab-case op segment.
 * @function routeOpName
 * @category Control
 * @memberOf module:harness-control
 */
export function routeOpName(handler: string): string {
  const kebab = String(handler ?? "")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2");
  return safeOpSegment(kebab);
}

/**
 * @description Reports whether a controller route is read-only
 * @param {HostControllerRoute} route - the route metadata.
 * @return {boolean} true for `GET` and `HEAD` routes.
 * @function routeIsRead
 * @category Control
 * @memberOf module:harness-control
 */
export function routeIsRead(route: HostControllerRoute): boolean {
  const method = String(route.method ?? "").toUpperCase();
  return method === "GET" || method === "HEAD";
}

export function routePolicyTags(route: HostControllerRoute): string[] {
  const path = String(route.path ?? "").toLowerCase();
  const safeRoute =
    path.includes("credential") ||
    path.includes("secret") ||
    (route.controller === "SessionsController" &&
      route.handler === "approvals") ||
    (route.controller === "ApprovalsController" &&
      (route.handler === "list" || route.handler === "get"));
  return safeRoute ? [PROTECTED_SAFE_TAG] : [];
}

/**
 * @description Reports whether a controller route may be exposed through control
 * @summary Rejects routes without a string route id, routes owned by `control`,
 * SSE routes, routes marked non-invokable, methods other than GET/HEAD/POST/PUT/
 * PATCH/DELETE, and human-only approval or interaction routes.
 * @param {HostControllerRoute} route - the route metadata.
 * @return {boolean} true when the route is safe to expose as a control op.
 * @function routeIsExposed
 * @category Control
 * @memberOf module:harness-control
 */
export function routeIsExposed(route: HostControllerRoute): boolean {
  if (!route || typeof route.routeId !== "string") return false;
  if (route.owner === "control") return false;
  if (route.sse === true) return false;
  if (route.invokable === false) return false;
  const method = String(route.method ?? "").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !MUTATING_METHODS.has(method)) {
    return false;
  }
  if (routeIsHumanOnly(route)) return false;
  return true;
}

/**
 * @description Reports whether a controller route is a human-only operation
 * @summary Matches the fixed deny list of approval answers, interaction
 * answers, creator approvals/rollbacks and lock/unlock, terminal answers,
 * approval PIN and remote tunnel operations, and session auto-resume decisions.
 * @param {HostControllerRoute} route - the route metadata.
 * @return {boolean} true when only a human at the host may perform the route.
 * @function routeIsHumanOnly
 * @category Control
 * @memberOf module:harness-control
 */
export function routeIsHumanOnly(route: HostControllerRoute): boolean {
  for (const rule of HUMAN_ONLY_ROUTES) {
    if (route.controller !== rule.controller) continue;
    if (
      Array.isArray(rule.handlers) &&
      !rule.handlers.includes(route.handler)
    ) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * @description Reports whether a controller route targets settings-like data
 * @summary Treats paths containing `/config`, controllers whose name contains
 * `settings`, and paths under settings/preferences/harness-home/general-settings/
 * workspace-settings segments as settings-like so protected keys can be guarded.
 * @param {HostControllerRoute} route - the route metadata.
 * @return {boolean} true when mutation bodies on the route are subject to protected-key checks.
 * @function routeIsSettingsLike
 * @category Control
 * @memberOf module:harness-control
 */
export function routeIsSettingsLike(route: HostControllerRoute): boolean {
  const path = String(route.path ?? "").toLowerCase();
  if (path.includes("/config")) return true;
  if (String(route.controller ?? "").toLowerCase().includes("settings")) {
    return true;
  }
  return SETTINGS_LIKE_SEGMENTS.some(
    (segment) =>
      path === `/${segment}` ||
      path.startsWith(`/${segment}/`) ||
      path.includes(`/${segment}/`) ||
      path.endsWith(`/${segment}`)
  );
}

function collectProtectedKeys(
  value: unknown,
  prefix: string,
  found: string[]
): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      collectProtectedKeys(entry, `${prefix}[${index}]`, found)
    );
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const allowed = WRITE_ONLY_OR_REFERENCE_KEYS.has(key.toLowerCase());
    if (!allowed && (isProtectedSettingKey(key) || isProtectedSettingKey(path))) {
      found.push(path);
    }
    if (entry && typeof entry === "object") {
      collectProtectedKeys(entry, path, found);
    }
  }
}

/**
 * @description Rejects mutations that would cross control policy boundaries
 * @summary Allows reads. For settings-like routes it walks the request body and
 * throws `POLICY_DENIED` when any protected security/approval/auth/policy/
 * tenant/secret key is present, allowing write-only credential reference keys
 * (`apiKey`, `apiKeyOrigin`, `credentialRef`, `credentialName`, `secretRef`,
 * `secretRefs`, `secretEnv`) to pass. Also refuses `PluginsController`
 * `updateConfig`/`enable`/`disable` targeting the control plugin itself.
 * @param {HostControllerRoute} route - the route metadata.
 * @param {JsonRecord} args - the control op arguments (`body` holds the mutation payload).
 * @return {void}
 * @throws {ControlError} `POLICY_DENIED` when the mutation is forbidden.
 * @function assertRouteMutationAllowed
 * @category Control
 * @memberOf module:harness-control
 */
export function assertRouteMutationAllowed(
  route: HostControllerRoute,
  args: JsonRecord
): void {
  if (routeIsRead(route)) return;
  const target = args?.body;
  if (routeIsSettingsLike(route) && target !== undefined) {
    const protectedKeys: string[] = [];
    collectProtectedKeys(target, "", protectedKeys);
    if (protectedKeys.length) {
      throw controlError(
        "POLICY_DENIED",
        "protected security or approval settings cannot be changed through control",
        { route: route.routeId, keys: protectedKeys.slice(0, 10) }
      );
    }
  }
  if (
    route.controller === "PluginsController" &&
    ["updateConfig", "enable", "disable"].includes(route.handler)
  ) {
    const pluginId = String(args?.id ?? args?.pluginId ?? "").toLowerCase();
    if (
      pluginId === "control" ||
      pluginId === "@decaf-ts/harness-control" ||
      pluginId.endsWith("/harness-control")
    ) {
      throw controlError(
        "POLICY_DENIED",
        "the control plugin configuration cannot be changed through control",
        { route: route.routeId, plugin: pluginId || null }
      );
    }
  }
}

/**
 * @description Builds the closed argument schema for a controller-route op
 * @summary Required string properties are derived from the route path
 * parameters; `query` is always an optional open object and `body` is an
 * optional open object only for mutating routes. No other properties are
 * accepted.
 * @param {HostControllerRoute} route - the route metadata.
 * @return {ControlJsonSchema} the closed JSON object schema for the op arguments.
 * @function routeArgsSchema
 * @category Control
 * @memberOf module:harness-control
 */
export function routeArgsSchema(route: HostControllerRoute): ControlJsonSchema {
  const properties: Record<string, ControlJsonSchema> = {};
  const required: string[] = [];
  for (const name of route.params ?? []) {
    properties[name] = { type: "string" };
    required.push(name);
  }
  properties.query = { type: "object", additionalProperties: true };
  if (!routeIsRead(route)) {
    properties.body = { type: "object", additionalProperties: true };
  }
  return {
    type: "object",
    properties,
    ...(required.length ? { required } : {}),
    additionalProperties: false,
  };
}

function forwardedHeaders(context: JsonRecord): Record<string, unknown> {
  const raw = context?.requestHeaders;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const headers: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") headers[key.toLowerCase()] = value;
    else if (Array.isArray(value)) {
      headers[key.toLowerCase()] = value.filter(
        (entry): entry is string => typeof entry === "string"
      );
    }
  }
  return headers;
}

function redactCredentialResult(route: HostControllerRoute, value: unknown): unknown {
  const path = String(route.path ?? "").toLowerCase();
  if (!path.includes("credential") && !path.includes("secret")) return value;
  const walk = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(walk);
    if (!entry || typeof entry !== "object") return entry;
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(entry as Record<string, unknown>)) {
      if (CREDENTIAL_KEY_PATTERN.test(key)) continue;
      out[key] = walk(child);
    }
    return out;
  };
  return walk(value);
}

/**
 * @description Invokes one controller route in-process on behalf of control
 * @summary Refuses human-only routes with `CAPABILITY_NOT_ALLOWED`, applies
 * {@link assertRouteMutationAllowed}, validates required path parameters and
 * the optional query object, forwards the caller's `requestHeaders` from the
 * control context, invokes the host route service, redacts value-like keys
 * from credential/secret route results, and republishes host errors as control
 * errors through {@link wrapHostError}.
 * @param {HostControllerRoutesService} routes - the host controller-route service.
 * @param {HostControllerRoute} route - the target route metadata.
 * @param {JsonRecord} args - op arguments (`params` fields, optional `query` and `body`).
 * @param {JsonRecord} context - control execution context, including forwarded `requestHeaders`.
 * @return {Promise<unknown>} the route handler result with credential values redacted.
 * @throws {ControlError} on denied, invalid or failed invocations.
 * @function invokeControllerRoute
 * @category Control
 * @memberOf module:harness-control
 */
export async function invokeControllerRoute(
  routes: HostControllerRoutesService,
  route: HostControllerRoute,
  args: JsonRecord,
  context: JsonRecord
): Promise<unknown> {
  if (routeIsHumanOnly(route)) {
    throw controlError(
      "CAPABILITY_NOT_ALLOWED",
      "approval answers and human-only operations are not available through control",
      { route: route.routeId }
    );
  }
  assertRouteMutationAllowed(route, args);
  const params: Record<string, string> = {};
  for (const name of route.params ?? []) {
    const value = args?.[name];
    if (value === undefined || value === null) {
      throw controlError("VALIDATION", `${name} is required`, { route: route.routeId });
    }
    params[name] = String(value);
  }
  const query =
    args?.query && typeof args.query === "object" && !Array.isArray(args.query)
      ? (args.query as Record<string, unknown>)
      : {};
  const body = args?.body;
  try {
    const result = await routes.invoke(route.routeId, {
      params,
      query,
      ...(body !== undefined ? { body } : {}),
      headers: forwardedHeaders(context),
    });
    return redactCredentialResult(route, result);
  } catch (error) {
    return wrapHostError(error);
  }
}

/**
 * @description Lists the exposable controller routes for one owner
 * @summary Returns routes from `harness-controller-routes` filtered through
 * {@link routeIsExposed}; returns an empty list when the service is absent or
 * listing throws.
 * @param {HostControllerRoutesService | undefined} routes - the host route service, if available.
 * @param {string} owner - owning plugin id or `harness`.
 * @return {HostControllerRoute[]} the routes safe to expose through control.
 * @function pluginControllerRoutes
 * @category Control
 * @memberOf module:harness-control
 */
export function pluginControllerRoutes(
  routes: HostControllerRoutesService | undefined,
  owner: string
): HostControllerRoute[] {
  if (!routes) return [];
  try {
    return (routes.list(owner) ?? []).filter(routeIsExposed);
  } catch {
    return [];
  }
}
