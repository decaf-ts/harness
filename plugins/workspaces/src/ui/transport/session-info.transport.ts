/**
 * @module harness-workspaces/ui/transport/session-info.transport
 * @description How the session info box reads the server.
 */
import { InjectionToken, type Provider, type Type } from "@angular/core";
import type {
  SessionConnectorsAnswer,
  SessionInstructionsAnswer,
  SessionTaskStopAnswer,
  SessionTasksAnswer,
} from "@decaf-ts/harness/shared";

/** The session info routes of one conversation. */
export interface SessionInfoTransport {
  instructions(sessionId: string): Promise<SessionInstructionsAnswer>;
  connectors(sessionId: string): Promise<SessionConnectorsAnswer>;
  tasks(sessionId: string): Promise<SessionTasksAnswer>;
  stopTask(sessionId: string, taskId: string): Promise<SessionTaskStopAnswer>;
}

/** Application-wide replacement of the default client. */
export const SESSION_INFO_TRANSPORT = new InjectionToken<SessionInfoTransport>("harness.workspaces.sessionInfoTransport");

/**
 * @description Binds {@link SESSION_INFO_TRANSPORT} to a class
 * @param {Type<SessionInfoTransport>} clazz - the implementation.
 * @returns {Provider} the provider.
 * @function provideSessionInfoTransport
 */
export function provideSessionInfoTransport(clazz: Type<SessionInfoTransport>): Provider {
  return { provide: SESSION_INFO_TRANSPORT, useClass: clazz };
}
