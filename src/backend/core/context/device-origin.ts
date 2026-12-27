import { AsyncLocalStorage } from "node:async_hooks";
import {
  remoteAccessOf,
  type RemoteAccess,
} from "../../../shared/remote/access";
import { remoteRestrictionsActive } from "./remote-access";

interface RemoteAccessCarrier {
  readonly access?: RemoteAccess;
}

interface RemoteRequestState {
  readonly device: boolean;
  readonly visitor?: RemoteAccessCarrier;
  /** Conversations this request was let write in; see {@link admittedConversations}. */
  readonly admitted: Set<string>;
}

const deviceRequest = new AsyncLocalStorage<RemoteRequestState>();

/**
 * Runs one request with the remote-device flag available to every service it calls, including
 * session creation, tasks, agentic runs and schedules created during the request.
 */
export function runWithDeviceOrigin<T>(device: boolean, run: () => T): T {
  return deviceRequest.run({ device, admitted: new Set() }, run);
}

/**
 * Runs one request with the admitted visitor (and its access) available to every service it calls.
 * The visitor object is the one admitted at the door, so a change of the owner's choice reaches it.
 */
export function runWithRemoteVisitor<T>(
  visitor: RemoteAccessCarrier | undefined,
  run: () => T
): T {
  return deviceRequest.run(
    visitor
      ? { device: true, visitor, admitted: new Set() }
      : { device: false, admitted: new Set() },
    run
  );
}

/** The admitted visitor of this request, when it came through the remote entry. */
export function currentRemoteVisitor(): RemoteAccessCarrier | undefined {
  return deviceRequest.getStore()?.visitor;
}

/**
 * The conversations the current device request was already let write in, kept with the request and
 * with all the work it started. Undefined when no device asked.
 */
export function admittedConversations(): Set<string> | undefined {
  const state = deviceRequest.getStore();
  return state?.device ? state.admitted : undefined;
}

/** Whether the current asynchronous call chain belongs to a request from an admitted device. */
export function currentRequestIsDevice(): boolean {
  return deviceRequest.getStore()?.device === true;
}

/** Access of the current request's visitor, or undefined when this is not a device request. */
export function currentRemoteAccess(): RemoteAccess | undefined {
  const state = deviceRequest.getStore();
  if (!state?.device) return undefined;
  return state.visitor ? remoteAccessOf(state.visitor) : "limited";
}

/** Whether the current request is from a device with full access. */
export function currentRequestIsFullDevice(): boolean {
  return currentRemoteAccess() === "full";
}

/**
 * Whether the limited device rules apply to the current request.
 * @param {boolean} [explicit] - a caller that knows the call is from a device.
 * @return {boolean} true only for a limited device request.
 */
export function currentRequestIsLimitedDevice(explicit = false): boolean {
  const state = deviceRequest.getStore();
  if (state?.visitor) return remoteAccessOf(state.visitor) === "limited";
  if (state?.device) return true;
  return explicit && remoteRestrictionsActive();
}
