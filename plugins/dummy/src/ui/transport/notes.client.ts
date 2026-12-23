/**
 * @module harness-dummy/ui/transport/notes.client
 * @description HTTP client of the notes.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
import type { DummyNotesTransport } from "../../shared/notes";
import type { DummyNote } from "../models";

/**
 * @description Client of `/dummy/notes`
 * @summary Every call rejects with the text of the server when it refuses.
 * @class DummyNotesClient
 */
export class DummyNotesClient implements DummyNotesTransport {
  /**
   * @param {string} baseUrl - address of the server.
   * @param {function(): (string | undefined)} [token] - gives the bearer token, read on each call.
   */
  constructor(
    private readonly baseUrl: string,
    private readonly token?: () => string | undefined
  ) {}

  list(): Promise<DummyNote[]> {
    return this.request("GET");
  }

  add(text: string): Promise<DummyNote[]> {
    return this.request("POST", "", { text });
  }

  remove(id: string): Promise<DummyNote[]> {
    return this.request("DELETE", `/${encodeURIComponent(id)}`);
  }

  private async request(method: string, path = "", body?: object): Promise<DummyNote[]> {
    const token = this.token?.();
    const response = await fetch(`${this.baseUrl}/dummy/notes${path}`, {
      method,
      headers: {
        ...(body && { "content-type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const answer: unknown = await response.json().catch(() => undefined);
    if (response.ok && Array.isArray(answer)) return answer;
    throw new HarnessError(
      failureReason(answer) ?? `The notes did not answer (${response.status})`,
      "DummyNotesError",
      response.ok ? 500 : response.status
    );
  }
}
