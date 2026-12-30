/**
 * @module harness-workspaces/ui/transport/use-transport
 * @description The transport of a component of the box: the application's one, else the HTTP client.
 */
import { inject } from "@angular/core";
import { SessionInfoClient } from "./session-info.client";
import { SESSION_INFO_TRANSPORT, type SessionInfoTransport } from "./session-info.transport";

/**
 * @description The session info transport of a component; call it in its construction
 * @param {function(): string} baseUrl - the `apiBaseUrl` input.
 * @param {function(): string | undefined} token - the `apiToken` input.
 * @returns {function(): SessionInfoTransport} gives it when first used, when the inputs are set.
 * @function useSessionInfoTransport
 */
export function useSessionInfoTransport(baseUrl: () => string, token: () => string | undefined): () => SessionInfoTransport {
  const provided = inject(SESSION_INFO_TRANSPORT, { optional: true });
  let client: SessionInfoTransport | undefined;
  return () => (client ??= provided ?? new SessionInfoClient(baseUrl().trim(), token()));
}
