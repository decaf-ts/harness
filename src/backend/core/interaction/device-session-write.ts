/**
 * @module harness/core/interaction/device-session-write
 * @description Refuses a remote device write in a conversation the person left in full mode.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { ComputerOnlyError } from "../../../shared/errors";

/** Plain message shown when a device tries to write in a conversation in full mode. */
export const DEVICE_FULL_SESSION_WRITE_MESSAGE =
  "This conversation is in full mode. A remote device cannot write in it; the person at the computer must change it first.";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * @description Session id named by a matched route path
 * @param {string} path - matched route pattern (or actual path).
 * @param {Record<string, unknown>} [params] - route parameters of the request.
 * @return {string | undefined} the session id, when the path names one.
 * @function sessionIdOfRoute
 */
export function sessionIdOfRoute(
  path: string,
  params?: Record<string, unknown>
): string | undefined {
  const segments = String(path ?? "").split("?")[0].split("/").filter(Boolean);
  for (let index = 0; index < segments.length; index += 1) {
    if (segments[index] !== "sessions" || !segments[index + 1]) continue;
    const next = segments[index + 1];
    if (!next.startsWith(":")) return next;
    const name = next.slice(1).replace(/\*$/, "");
    const value = params?.[name];
    return typeof value === "string" && value.length ? value : undefined;
  }
  return undefined;
}

/**
 * @description Refuse a device write when its target conversation is in full mode
 * @param {string} method - HTTP method.
 * @param {string} path - matched route path.
 * @param {Record<string, unknown>} [params] - route parameters.
 * @return {Promise<void>} resolves when the write is allowed.
 * @throws {ComputerOnlyError} 403 in plain words when the conversation is in full mode.
 * @function assertDeviceMayWriteSession
 */
export async function assertDeviceMayWriteSession(
  method: string,
  path: string,
  params?: Record<string, unknown>
): Promise<void> {
  if (!WRITE_METHODS.has(String(method ?? "").toUpperCase())) return;
  const sessionId = sessionIdOfRoute(path, params);
  if (!sessionId) return;
  const presets = Service.get<any>("harness-permissions");
  if (typeof presets?.isFullMode !== "function") return;
  if (await presets.isFullMode(sessionId)) {
    throw new ComputerOnlyError(DEVICE_FULL_SESSION_WRITE_MESSAGE);
  }
}
