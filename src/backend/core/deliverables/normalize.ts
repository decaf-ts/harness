import { DEFAULT_DELIVERABLE_OWNER } from "./types";

const OWNER_HEADERS = [
  "x-harness-owner",
  "x-owner-id",
  "x-user-id",
  "x-principal",
] as const;

/**
 * @description Whether a value looks like a decaf context
 * @summary Used by `initialize` to tolerate being called with only a context
 * argument during auto-boot.
 * @param {unknown} value - the candidate.
 * @returns {boolean} true when the value exposes the decaf context API.
 * @function isContextLike
 * @category Deliverables
 */
export function isContextLike(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const candidate = value as {
    get?: unknown;
    accumulate?: unknown;
    override?: unknown;
    toOverrides?: unknown;
  };
  return (
    typeof candidate.get === "function" &&
    typeof candidate.accumulate === "function" &&
    typeof candidate.override === "function" &&
    typeof candidate.toOverrides === "function"
  );
}

function readContextKey(context: any, key: string): unknown {
  if (!context || typeof context !== "object") return undefined;
  if (typeof context.getOrUndefined === "function") {
    try {
      const value = context.getOrUndefined(key);
      if (value !== undefined && value !== null) return value;
    } catch {
      /* ignore a context that cannot answer */
    }
  }
  if (typeof context.get === "function") {
    try {
      const value = context.get(key);
      if (value !== undefined && value !== null) return value;
    } catch {
      /* ignore a missing key */
    }
  }
  return undefined;
}

/**
 * @description Resolve the owner that scopes a deliverable
 * @summary Reads owner/principal keys from the decaf context and falls back to
 * common request headers, then to `local`.
 * @param {unknown} context - the decaf context or request-like object.
 * @returns {string} the resolved owner id.
 * @function resolveDeliverableOwner
 * @category Deliverables
 */
export function resolveDeliverableOwner(context?: unknown): string {
  if (!context) return DEFAULT_DELIVERABLE_OWNER;
  for (const key of ["owner", "ownerId", "userId", "principal", "sub"]) {
    const value = readContextKey(context, key);
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  const candidate = context as any;
  const headers =
    candidate?.headers ?? candidate?.request?.headers ?? candidate?.req?.headers;
  if (headers && typeof headers === "object") {
    for (const name of OWNER_HEADERS) {
      const raw =
        headers[name] ??
        headers[name.toLowerCase()] ??
        headers[name.toUpperCase()];
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (typeof value === "string" && value.trim().length > 0) {
        return value.trim();
      }
    }
  }
  return DEFAULT_DELIVERABLE_OWNER;
}
