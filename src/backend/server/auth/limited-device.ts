import "reflect-metadata";
import { InternalError } from "@decaf-ts/db-decorators";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { requestIsLimitedDevice } from "./approval-access";

/**
 * @description Whether a request comes from an admitted remote device with limited access
 * @param {ApprovalAccessHeaders} [headers] - headers of the request.
 * @return {boolean} `true` only for a limited remote device.
 * @function isLimitedDevice
 * @category Server
 */
export function isLimitedDevice(headers?: ApprovalAccessHeaders): boolean {
  return requestIsLimitedDevice(headers);
}

/**
 * @description Refuses a limited remote device a route that stays on the computer
 * @param {ApprovalAccessHeaders} [headers] - headers of the request.
 * @return {void}
 * @throws {InternalError} `403` `ComputerOnlyError` for a limited remote device.
 * @function assertComputerOnly
 * @category Server
 */
export function assertComputerOnly(headers?: ApprovalAccessHeaders): void {
  if (isLimitedDevice(headers)) {
    throw new InternalError(
      "This route is not open to a remote device",
      "ComputerOnlyError",
      403
    );
  }
}
