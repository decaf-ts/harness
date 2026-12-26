import "reflect-metadata";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import {
  computerOnlyOf,
  remoteVisitorOf,
  type ComputerOnlyOptions,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { ComputerOnlyError } from "../../../shared/errors";

/**
 * @description Refuse a remote visitor when the route is marked as only for this computer
 * @summary The one place that decides what a device may never do. A route marked
 * `@ComputerOnly()` is refused with `403` `ComputerOnlyError`;
 * `@ComputerOnly({ unless: "terminal" })` lets a visitor whose device was
 * admitted with the terminal switch on through.
 * @param {RemoteVisitor | undefined} visitor the admitted visitor, when any.
 * @param {ComputerOnlyOptions | undefined} options the route's mark, when any.
 * @return {void}
 * @throws {ComputerOnlyError} 403 when the visitor may not call the route.
 * @function assertRemoteAllowed
 * @category Server
 */
export function assertRemoteAllowed(
  visitor: RemoteVisitor | undefined,
  options: ComputerOnlyOptions | undefined
): void {
  if (!visitor || !options) return;
  if (options.unless === "terminal" && visitor.terminal) return;
  throw new ComputerOnlyError(
    options.unless === "terminal"
      ? "This action is only available on this computer or on a device allowed to use the terminal"
      : "This action is only available on this computer"
  );
}

/**
 * @description The mark of a controller or handler pair, handler first
 * @param {unknown} handler the handler function.
 * @param {unknown} [controller] the controller class.
 * @return {ComputerOnlyOptions | undefined} the mark, when present.
 * @function remotePolicyOf
 * @category Server
 */
export function remotePolicyOf(
  handler: unknown,
  controller?: unknown
): ComputerOnlyOptions | undefined {
  return computerOnlyOf(handler, controller);
}

/**
 * @description Nest guard that applies {@link assertRemoteAllowed} to every controller route
 * @summary Mounted globally so every harness and plugin controller route is
 * covered; plugin runtime routes are checked by `PluginHttpRegistry` with the
 * same function.
 * @class RemotePolicyGuard
 * @category Server
 */
export class RemotePolicyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const visitor = remoteVisitorOf(request);
    if (!visitor) return true;
    const options =
      remotePolicyOf(context.getHandler(), context.getClass()) ??
      remotePolicyOf(context.getHandler());
    assertRemoteAllowed(visitor, options);
    return true;
  }
}
