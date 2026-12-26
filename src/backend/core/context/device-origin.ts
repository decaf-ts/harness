import { AsyncLocalStorage } from "node:async_hooks";

const deviceRequest = new AsyncLocalStorage<boolean>();

/**
 * Runs one request with the remote-device flag available to every service it calls, including
 * session creation, tasks, agentic runs and schedules created during the request.
 */
export function runWithDeviceOrigin<T>(device: boolean, run: () => T): T {
  return device ? deviceRequest.run(true, run) : deviceRequest.run(false, run);
}

/** Whether the current asynchronous call chain belongs to a request from an admitted device. */
export function currentRequestIsDevice(): boolean {
  return deviceRequest.getStore() === true;
}
