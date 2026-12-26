/**
 * @module harness-workspaces/ui/transport/session-info.client
 * @description Default HTTP client of the session info routes, with the bearer token when there is one.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type {
  SessionConnectorsAnswer,
  SessionInstructionsAnswer,
  SessionTaskStopAnswer,
  SessionTasksAnswer,
} from "@decaf-ts/harness/shared";
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
import type { SessionInfoTransport } from "./session-info.transport";

/**
 * @description HTTP implementation of {@link SessionInfoTransport}
 * @param {string} baseUrl - harness server base URL; empty means same origin.
 * @param {string} [token] - bearer token.
 * @class SessionInfoClient
 */
export class SessionInfoClient implements SessionInfoTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly token?: string
  ) {}

  instructions(sessionId: string): Promise<SessionInstructionsAnswer> {
    return this.request(sessionId, "instructions");
  }

  connectors(sessionId: string): Promise<SessionConnectorsAnswer> {
    return this.request(sessionId, "connectors");
  }

  tasks(sessionId: string): Promise<SessionTasksAnswer> {
    return this.request(sessionId, "tasks");
  }

  stopTask(sessionId: string, taskId: string): Promise<SessionTaskStopAnswer> {
    return this.request(sessionId, `tasks/${encodeURIComponent(taskId)}/stop`, "POST");
  }

  /** One call; a refused request rejects with the text of the server. */
  private async request<T>(sessionId: string, path: string, method = "GET"): Promise<T> {
    const response = await fetch(`${this.baseUrl}/sessions/${encodeURIComponent(sessionId)}/${path}`, {
      method,
      headers: { accept: "application/json", ...(this.token && { Authorization: `Bearer ${this.token}` }) },
    });
    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok) return body as T;
    throw new HarnessError(failureReason(body) ?? `The session info did not answer (${response.status})`, "SessionInfoError", response.status);
  }
}
