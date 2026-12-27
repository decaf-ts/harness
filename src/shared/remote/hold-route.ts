/**
 * @module harness/shared/remote/hold-route
 * @description Keeps the answer of a device within the route list while it stays open.
 */
import type { RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { assertDeviceRoute } from "./device-routes";

/** The part of an answer {@link holdDeviceRoute} needs. */
interface HeldResponse {
  write(...args: any[]): boolean;
  destroy(...args: any[]): unknown;
}

/**
 * @description Judge the route of a device, now and at each piece of its answer
 * @summary The answer of an event stream stays open while the owner may change what the device may
 * do: a piece the route no longer allows is not sent, and the connection ends. An answer sent whole,
 * by `end`, was judged when it was asked.
 * @param {RemoteVisitor | undefined} visitor - the admitted device; none means this computer.
 * @param {string} method - HTTP method.
 * @param {string} path - matched route pattern.
 * @param {Object} [response] - the answer of the request.
 * @return {void}
 * @throws {ComputerOnlyError} 403 when the route is not open to the device.
 * @function holdDeviceRoute
 * @category Shared
 */
export function holdDeviceRoute(
  visitor: RemoteVisitor | undefined,
  method: string,
  path: string,
  response?: HeldResponse
): void {
  assertDeviceRoute(visitor, method, path);
  if (!visitor || typeof response?.write !== "function") return;
  const write = response.write;
  response.write = function (this: unknown, ...args: any[]): boolean {
    try {
      assertDeviceRoute(visitor, method, path);
    } catch {
      response.destroy();
      return false;
    }
    return write.apply(response, args);
  };
}
