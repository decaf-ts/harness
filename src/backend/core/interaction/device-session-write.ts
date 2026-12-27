/**
 * @module harness/core/interaction/device-session-write
 * @description Refuses a remote device write in a conversation the person left in full mode.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { ComputerOnlyError } from "../../../shared/errors";
import {
  admittedConversations,
  currentRequestIsLimitedDevice,
} from "../context/device-origin";

/** Plain message shown when a device tries to write in a conversation in full mode. */
export const DEVICE_FULL_SESSION_WRITE_MESSAGE =
  "This conversation is in full mode. A remote device cannot write in it; it may fork the conversation to continue within the device limit. The person at the computer must change it first.";

/**
 * @description Refuse a device write when its target conversation is in full mode
 * @summary The one rule for every conversation write. The caller names the
 * conversation, and the visitor is known from the remote-device request
 * context (or the explicit device flag); the mode is resolved through the
 * permission owner. It is judged once for each request and conversation, when the request first
 * writes there: a message that was accepted keeps its turn to the end when the mode of the
 * conversation or the access of the devices changes meanwhile. The next request is judged anew, and
 * the mode itself still holds before every tool call.
 * @param {string} sessionId - conversation about to be written.
 * @param {boolean} [device=false] - true when the caller already knows it is a device.
 * @return {Promise<void>} resolves when the write is allowed.
 * @throws {ComputerOnlyError} 403 in plain words when the conversation is in full mode.
 * @function assertDeviceMayWriteSession
 */
export async function assertDeviceMayWriteSession(
  sessionId: string,
  device = false
): Promise<void> {
  const admitted = admittedConversations();
  if (admitted?.has(sessionId)) return;
  if (
    currentRequestIsLimitedDevice(device) &&
    (await conversationIsFull(sessionId))
  ) {
    throw new ComputerOnlyError(DEVICE_FULL_SESSION_WRITE_MESSAGE);
  }
  admitted?.add(sessionId);
}

/** Whether the permission owner has the conversation in full mode; false without that owner. */
async function conversationIsFull(sessionId: string): Promise<boolean> {
  let presets: any;
  try {
    presets = Service.get<any>("harness-permissions");
  } catch {
    return false;
  }
  return typeof presets?.isFullMode === "function" && !!(await presets.isFullMode(sessionId));
}
