import {
  CONTROL_CHANNELS,
  controlError,
  isProtectedSettingKey,
  type ControlChannel,
  type ControlSurfaceDescriptor,
  type ControlSurfaceHandlers,
} from "@decaf-ts/integrations/control";

export interface SubscriptionState {
  id: string;
  principal: string;
  channel: ControlChannel;
  allowedEvents: Set<string>;
  allowedSurfaces: Set<string>;
  target?: string;
  createdAt: number;
  ttlMs: number;
  bufferSize: number;
  afterCursor?: string;
}

export interface RevisionInfo {
  rev: number;
  current?: unknown;
}

export interface ExplicitSurfaceLayer {
  descriptor: ControlSurfaceDescriptor;
  handlers: ControlSurfaceHandlers;
}

export interface InferredSurfaceLayer extends ExplicitSurfaceLayer {
  pluginId: string;
}

export interface SurfaceLayers {
  explicit?: ExplicitSurfaceLayer;
  inferred?: Map<string, InferredSurfaceLayer>;
}

export function inferredLayers(layers: SurfaceLayers | undefined): InferredSurfaceLayer[] {
  return layers?.inferred ? [...layers.inferred.values()] : [];
}

export function cloneSurfaceDescriptor(
  descriptor: ControlSurfaceDescriptor
): ControlSurfaceDescriptor {
  return JSON.parse(JSON.stringify(descriptor)) as ControlSurfaceDescriptor;
}

export function cloneSurfaceHandlers(
  handlers: ControlSurfaceHandlers
): ControlSurfaceHandlers {
  return {
    ...(handlers.ops ? { ops: { ...handlers.ops } } : {}),
    ...(handlers.queries ? { queries: { ...handlers.queries } } : {}),
    ...(handlers.events ? { events: { ...handlers.events } } : {}),
  };
}

export function mapOrUndefined<T>(
  value: Record<string, T> | undefined,
  fallback?: Record<string, T>
): Record<string, T> | undefined {
  const merged = { ...(fallback ?? {}), ...(value ?? {}) };
  return Object.keys(merged).length ? merged : undefined;
}

export function composeSurfaceLayers(
  inferred: InferredSurfaceLayer[] | undefined,
  explicit: ExplicitSurfaceLayer | undefined
): { descriptor: ControlSurfaceDescriptor; handlers: ControlSurfaceHandlers } | undefined {
  const inferredList = inferred ?? [];
  if (!inferredList.length && !explicit) return undefined;
  if (!inferredList.length) {
    return {
      descriptor: cloneSurfaceDescriptor(explicit!.descriptor),
      handlers: cloneSurfaceHandlers(explicit!.handlers),
    };
  }
  let merged: InferredSurfaceLayer = inferredList[0];
  for (const layer of inferredList.slice(1)) {
    const ops = mapOrUndefined(layer.descriptor.ops, merged.descriptor.ops);
    const queries = mapOrUndefined(
      layer.descriptor.queries,
      merged.descriptor.queries
    );
    const events = mapOrUndefined(
      layer.descriptor.events,
      merged.descriptor.events
    );
    const descriptor: ControlSurfaceDescriptor = {
      ...merged.descriptor,
      ...layer.descriptor,
      id: merged.descriptor.id,
      ...(ops ? { ops } : {}),
      ...(queries ? { queries } : {}),
      ...(events ? { events } : {}),
    };
    const opHandlers = mapOrUndefined(
      layer.handlers.ops,
      merged.handlers.ops
    );
    const queryHandlers = mapOrUndefined(
      layer.handlers.queries,
      merged.handlers.queries
    );
    const eventHandlers = mapOrUndefined(
      layer.handlers.events,
      merged.handlers.events
    );
    merged = {
      pluginId: merged.pluginId,
      descriptor,
      handlers: {
        ...(opHandlers ? { ops: opHandlers } : {}),
        ...(queryHandlers ? { queries: queryHandlers } : {}),
        ...(eventHandlers ? { events: eventHandlers } : {}),
      },
    };
  }
  if (!explicit) {
    return {
      descriptor: cloneSurfaceDescriptor(merged.descriptor),
      handlers: cloneSurfaceHandlers(merged.handlers),
    };
  }
  const ops = mapOrUndefined(explicit.descriptor.ops, merged.descriptor.ops);
  const queries = mapOrUndefined(
    explicit.descriptor.queries,
    merged.descriptor.queries
  );
  const events = mapOrUndefined(
    explicit.descriptor.events,
    merged.descriptor.events
  );
  const descriptor: ControlSurfaceDescriptor = {
    ...merged.descriptor,
    ...explicit.descriptor,
    id: merged.descriptor.id,
    ...(ops ? { ops } : {}),
    ...(queries ? { queries } : {}),
    ...(events ? { events } : {}),
  };
  const opHandlers = mapOrUndefined(
    explicit.handlers.ops,
    merged.handlers.ops
  );
  const queryHandlers = mapOrUndefined(
    explicit.handlers.queries,
    merged.handlers.queries
  );
  const eventHandlers = mapOrUndefined(
    explicit.handlers.events,
    merged.handlers.events
  );
  const handlers: ControlSurfaceHandlers = {
    ...(opHandlers ? { ops: opHandlers } : {}),
    ...(queryHandlers ? { queries: queryHandlers } : {}),
    ...(eventHandlers ? { events: eventHandlers } : {}),
  };
  return { descriptor, handlers };
}

const HTTP_STATUS_BY_CODE: Record<string, number> = {
  VALIDATION: 400,
  UNKNOWN_SURFACE: 404,
  UNKNOWN_OP: 404,
  UNKNOWN_QUERY: 404,
  NOT_FOUND: 404,
  STALE_REVISION: 409,
  CONFLICT: 409,
  APPROVAL_REQUIRED: 403,
  APPROVAL_DENIED: 403,
  APPROVAL_EXPIRED: 403,
  POLICY_DENIED: 403,
  CAPABILITY_NOT_ALLOWED: 403,
  LOCAL_DEPLOYMENT_REQUIRED: 403,
  DESKTOP_SESSION_REQUIRED: 403,
  TENANT_FORBIDDEN: 403,
  CAPABILITY_UNAVAILABLE: 503,
  TIMEOUT: 504,
  CANCELLED: 499,
  RATE_LIMITED: 429,
  VERSION_UNSUPPORTED: 400,
  INTERNAL: 500,
};

/**
 * @description Maps a dcp-1 control error code to its HTTP status
 * @summary Known codes use the fixed status table (for example `VALIDATION` ->
 * 400, `APPROVAL_REQUIRED` -> 403, `CAPABILITY_UNAVAILABLE` -> 503,
 * `TIMEOUT` -> 504); unknown or missing codes map to 500.
 * @param {string} [code] - the control error code.
 * @return {number} the HTTP status code.
 * @function httpStatusForControlCode
 * @category Control
 * @memberOf module:harness-control
 */
export function httpStatusForControlCode(code: string | undefined): number {
  return (code && HTTP_STATUS_BY_CODE[code]) || 500;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function normalizeChannel(value: unknown): ControlChannel {
  if (value === undefined || value === null || value === "") return "tool";
  if (
    typeof value === "string" &&
    (CONTROL_CHANNELS as readonly string[]).includes(value)
  ) {
    return value as ControlChannel;
  }
  throw controlError("VALIDATION", `unknown control channel "${String(value)}"`);
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function compilePhrase(template: string): { regex: RegExp; slots: string[] } {
  const slots: string[] = [];
  const tokens = template.trim().split(/\s+/g);
  const parts: string[] = [];
  for (const token of tokens) {
    const slot = /^\{([a-zA-Z0-9_]+)\}$/.exec(token);
    if (slot) {
      slots.push(slot[1]);
      parts.push("(.+?)");
    } else {
      parts.push(escapeRegExp(token));
    }
  }
  return { regex: new RegExp(`^${parts.join("\\s+")}$`, "i"), slots };
}

export function normalizeUtterance(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/g, "")
    .trim();
}

export function eventFullName(surfaceId: string, name: string): string {
  return name.includes(".") ? name : `${surfaceId}.${name}`;
}

export function normalizeDeployment(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : undefined;
}

export function parseBooleanFlag(value: unknown): boolean | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on", "enabled"].includes(normalized)) return true;
  if (["0", "false", "no", "off", "disabled"].includes(normalized)) return false;
  return undefined;
}

export function opShortName(surfaceId: string, name: string): string {
  return name.startsWith(`${surfaceId}.`) ? name.slice(surfaceId.length + 1) : name;
}

export function fullOpName(surfaceId: string, name: string): string {
  return name.includes(".") ? name : `${surfaceId}.${name}`;
}

function findProtectedSettingKeyInValue(
  value: unknown,
  seen: WeakSet<object> = new WeakSet()
): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findProtectedSettingKeyInValue(entry, seen);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isProtectedSettingKey(key)) return key;
    if (
      (key === "form" || key === "action" || key === "target") &&
      typeof entry === "string" &&
      isProtectedSettingKey(entry)
    ) {
      return entry;
    }
    const found = findProtectedSettingKeyInValue(entry, seen);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function protectedUiSettingKey(
  name: string,
  args: Record<string, unknown> | undefined,
  target?: unknown
): string | undefined {
  const tail = name.split(".").slice(-2).join(".");
  if (
    tail !== "form.fill" &&
    tail !== "form.submit" &&
    tail !== "action.trigger"
  ) {
    return undefined;
  }
  if (typeof target === "string" && isProtectedSettingKey(target)) return target;
  if (!args) return undefined;
  for (const key of [
    "values",
    "args",
    "data",
    "queryParams",
    "targets",
    "target",
  ]) {
    const found = findProtectedSettingKeyInValue(args[key]);
    if (found !== undefined) return found;
  }
  for (const key of ["form", "action", "target"]) {
    const value = args[key];
    if (typeof value === "string" && isProtectedSettingKey(value)) {
      return value;
    }
  }
  return undefined;
}
