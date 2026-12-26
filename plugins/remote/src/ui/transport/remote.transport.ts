/**
 * @module harness-remote/ui/transport/remote.transport
 * @description How the remote control screen reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { RemoteState } from "../../shared/contracts";
import type { RemoteSettings } from "../../shared/models/RemoteSettings";

/** The requests of the remote control screen. */
export interface RemoteTransport {
  state(): Promise<RemoteState>;
  settings(): Promise<RemoteSettings>;
  saveSettings(patch: Partial<RemoteSettings>): Promise<RemoteSettings>;
  start(accepted?: boolean): Promise<RemoteState>;
  stop(): Promise<RemoteState>;
  decide(id: string, admit: boolean): Promise<RemoteState>;
  revokeDevice(id: string): Promise<RemoteState>;
  revokeAll(): Promise<RemoteState>;
}

export interface RemoteClientOptions {
  readonly baseUrl: string;
  readonly token?: string;
  readonly fetchImpl?: typeof fetch;
}

/** HTTP client of remote control on the address and token of the application. */
export class RemoteClient implements RemoteTransport {
  constructor(private readonly options: RemoteClientOptions) {}

  state(): Promise<RemoteState> {
    return this.call("GET", "/remote/state");
  }

  settings(): Promise<RemoteSettings> {
    return this.call("GET", "/remote/settings");
  }

  saveSettings(patch: Partial<RemoteSettings>): Promise<RemoteSettings> {
    return this.call("PUT", "/remote/settings", patch);
  }

  start(accepted = true): Promise<RemoteState> {
    return this.call("POST", "/remote/start", { accepted });
  }

  stop(): Promise<RemoteState> {
    return this.call("POST", "/remote/stop", {});
  }

  decide(id: string, admit: boolean): Promise<RemoteState> {
    return this.call("POST", `/remote/requests/${encodeURIComponent(id)}`, { admit });
  }

  revokeDevice(id: string): Promise<RemoteState> {
    return this.call("DELETE", `/remote/devices/${encodeURIComponent(id)}`);
  }

  revokeAll(): Promise<RemoteState> {
    return this.call("DELETE", "/remote/devices");
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const fetchImpl = this.options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.options.token) headers["authorization"] = `Bearer ${this.options.token}`;
    const response = await fetchImpl(`${this.options.baseUrl.replace(/\/$/, "")}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      let message = `The request failed (${response.status})`;
      try {
        const parsed = (await response.json()) as { message?: unknown };
        if (typeof parsed?.message === "string" && parsed.message.length) message = parsed.message;
      } catch {
        // keep the status message
      }
      throw new Error(message);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
}

/** The transport of the remote control screen; a test replaces it. */
export const REMOTE_TRANSPORT = new InjectionToken<RemoteTransport>("harness-remote.transport", {
  providedIn: "root",
  factory: () =>
    new RemoteClient({
      baseUrl: inject(HARNESS_UI_API_BASE),
      token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
    }),
});
