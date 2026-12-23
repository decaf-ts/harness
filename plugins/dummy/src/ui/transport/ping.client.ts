/**
 * @module harness-dummy/ui/transport/ping.client
 * @description HTTP client of the dummy plugin.
 */
import { HarnessError } from "@decaf-ts/harness/shared";

/**
 * @description Calls `GET /dummy/ping`
 * @param {string} baseUrl - address of the server.
 * @param {string} [token] - bearer token, when configured.
 * @returns {Promise<string>} the text of the answer; rejects when the server refuses.
 * @function ping
 */
export async function ping(baseUrl: string, token?: string): Promise<string> {
  const response = await fetch(`${baseUrl}/dummy/ping`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new HarnessError(`The ping did not answer (${response.status})`, "DummyPingError", response.status);
  return response.text();
}
