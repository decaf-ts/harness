import "reflect-metadata";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { PATH_METADATA } from "@nestjs/common/constants";
import { remoteVisitorOf, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { assertDeviceRoute } from "../../../shared/remote/device-routes";
import { assertDeviceMayWriteSession } from "../../core/interaction/device-session-write";

function pathParts(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((entry) => pathParts(entry));
  if (typeof value === "string") return value.split("/").filter(Boolean);
  return [];
}

/**
 * The route the server matched, as the Express route layer recorded it. A generated route,
 * a Nest controller route and a plugin controller route all provide it here. When absent,
 * the Nest metadata of the handler and class gives the declared pattern.
 */
export function matchedRoutePath(
  request: any,
  handler?: unknown,
  controller?: unknown
): string {
  const route = request?.route?.path;
  const fromRoute = pathParts(route);
  if (fromRoute.length) return `/${fromRoute.join("/")}`;
  const prefix = pathParts(Reflect.getMetadata(PATH_METADATA, controller as object));
  const sub = pathParts(Reflect.getMetadata(PATH_METADATA, handler as object));
  const combined = [...prefix, ...sub];
  return combined.length ? `/${combined.join("/")}` : "/";
}

/**
 * @description Whether a route is in the one device list (diagnostics and tests)
 * @param {string} method - HTTP method.
 * @param {string} path - matched route pattern.
 * @param {RemoteVisitor | undefined} visitor - admitted device.
 * @return {boolean} true when the visitor may call it.
 * @function remoteRouteAllowed
 * @category Server
 */
export function remoteRouteAllowed(
  method: string,
  path: string,
  visitor: RemoteVisitor | undefined
): boolean {
  if (!visitor) return true;
  try {
    assertDeviceRoute(visitor, method, path);
    return true;
  } catch {
    return false;
  }
}

/**
 * @description Nest guard enforcing the one device list on matched controller routes
 * @summary Mounted globally so every harness, plugin and generated controller route is
 * covered by the same default-deny decision before its controller runs.
 * @class RemotePolicyGuard
 * @category Server
 */
export class RemotePolicyGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const visitor = remoteVisitorOf(request);
    if (!visitor) return true;
    const handler = context.getHandler();
    const controller = context.getClass();
    const path = matchedRoutePath(request, handler, controller);
    const method = String(request?.method ?? "GET");
    assertDeviceRoute(visitor, method, path);
    await assertDeviceMayWriteSession(method, path, request?.params ?? request?.route?.params);
    return true;
  }
}
