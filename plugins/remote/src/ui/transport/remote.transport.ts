/**
 * @module harness-remote/ui/transport/remote.transport
 * @description How the remote control screen reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import type { RemoteQrView, RemoteSignInView, RemoteState } from "../../shared/contracts";
import type { RemoteSettings } from "../../shared/models/RemoteSettings";

/** The error name out of a `[Name][code] ...` framework error, or the plain value given. */
function errorNameOf(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim().length) return undefined;
  const text = value.trim();
  const match = /^\[([A-Za-z0-9_]+)\]\[\d+\]/.exec(text);
  return match ? match[1] : text;
}

/** Error of one remote control call, with the HTTP status and error name of the answer. */
export class RemoteClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errorName?: string
  ) {
    super(message);
  }
}

/** One action the panel runs, with the PIN when its dialog collected one. */
export type RemoteAction = (pin?: string) => Promise<void>;

/** Runs an action through the panel's one handler, which opens the PIN question (confirmation PIN or entry PIN) on 401. */
export type RemoteActionRunner = (action: RemoteAction, pin?: string) => Promise<void>;

/** The requests of the remote control screen. */
export interface RemoteTransport {
  state(): Promise<RemoteState>;
  settings(): Promise<RemoteSettings>;
  saveSettings(patch: Partial<RemoteSettings>, pin?: string): Promise<RemoteSettings>;
  /** Starts remote control; only a public way passes `accepted: true`, after the notice. */
  start(accepted?: boolean, pin?: string): Promise<RemoteState>;
  stop(): Promise<RemoteState>;
  decide(id: string, admit: boolean, pin?: string, code?: string): Promise<RemoteState>;
  setTunnelToken(token: string, pin?: string): Promise<{ saved: boolean }>;
  startCloudflared(accepted: boolean, pin?: string): Promise<RemoteState>;
  cancelCloudflared(): Promise<RemoteState>;
  /** Installs what is missing with one click after the acceptance. */
  startInstall(accepted: boolean, pin?: string): Promise<RemoteState>;
  /** Cancels the one-click install. */
  cancelInstall(): Promise<RemoteState>;
  /** Starts the Tailscale login and answers the official sign-in link it printed, when it came. */
  signIn(pin?: string): Promise<RemoteSignInView>;
  revokeDevice(id: string): Promise<RemoteState>;
  revokeAll(): Promise<RemoteState>;
  showQr(pin?: string): Promise<RemoteQrView>;
  cancelQr(): Promise<RemoteState>;
  /** Turns the entry PIN on with the chosen 4 to 12 digit PIN, or off; the PIN is never answered back. */
  setPin(on: boolean, entryPin?: string, pin?: string): Promise<{ pin?: string }>;
  leave(): Promise<void>;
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

  saveSettings(patch: Partial<RemoteSettings>, pin?: string): Promise<RemoteSettings> {
    return this.call("PUT", "/remote/settings", patch, pin);
  }

  start(accepted?: boolean, pin?: string): Promise<RemoteState> {
    return this.call("POST", "/remote/start", accepted === true ? { accepted: true } : {}, pin);
  }

  stop(): Promise<RemoteState> {
    return this.call("POST", "/remote/stop", {});
  }

  decide(id: string, admit: boolean, pin?: string, code?: string): Promise<RemoteState> {
    return this.call(
      "POST",
      `/remote/requests/${encodeURIComponent(id)}`,
      { admit, ...(code !== undefined && code.length > 0 ? { code } : {}) },
      pin
    );
  }

  setTunnelToken(token: string, pin?: string): Promise<{ saved: boolean }> {
    return this.call("PUT", "/remote/tunnel-token", { token }, pin);
  }

  startCloudflared(accepted: boolean, pin?: string): Promise<RemoteState> {
    return this.call("POST", "/remote/cloudflared", { accepted: accepted === true }, pin);
  }

  cancelCloudflared(): Promise<RemoteState> {
    return this.call("DELETE", "/remote/cloudflared");
  }

  startInstall(accepted: boolean, pin?: string): Promise<RemoteState> {
    return this.call("POST", "/remote/install", { accepted: accepted === true }, pin);
  }

  cancelInstall(): Promise<RemoteState> {
    return this.call("DELETE", "/remote/install");
  }

  signIn(pin?: string): Promise<RemoteSignInView> {
    return this.call("POST", "/remote/login", {}, pin);
  }

  revokeDevice(id: string): Promise<RemoteState> {
    return this.call("DELETE", `/remote/devices/${encodeURIComponent(id)}`);
  }

  revokeAll(): Promise<RemoteState> {
    return this.call("DELETE", "/remote/devices");
  }

  showQr(pin?: string): Promise<RemoteQrView> {
    return this.call("POST", "/remote/qr", {}, pin);
  }

  cancelQr(): Promise<RemoteState> {
    return this.call("DELETE", "/remote/qr");
  }

  setPin(on: boolean, entryPin?: string, pin?: string): Promise<{ pin?: string }> {
    return this.call("PUT", "/remote/pin", entryPin === undefined ? { on } : { on, pin: entryPin }, pin);
  }

  async leave(): Promise<void> {
    const root = this.options.baseUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");
    const fetchImpl = this.options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    const response = await fetchImpl(`${root}/sign-in/leave`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    if (!response.ok) {
      throw new RemoteClientError("The device could not leave", response.status);
    }
  }

  private async call<T>(method: string, path: string, body?: unknown, pin?: string): Promise<T> {
    const fetchImpl = this.options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.options.token) headers["authorization"] = `Bearer ${this.options.token}`;
    if (pin) headers["x-harness-approval-pin"] = pin;
    const response = await fetchImpl(`${this.options.baseUrl.replace(/\/$/, "")}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      let message = `The request failed (${response.status})`;
      let errorName: string | undefined;
      try {
        const parsed = (await response.json()) as { message?: unknown; error?: unknown };
        if (typeof parsed?.message === "string" && parsed.message.length) message = parsed.message;
        errorName = errorNameOf(parsed?.error);
      } catch {
        // keep the status message
      }
      throw new RemoteClientError(message, response.status, errorName);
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
