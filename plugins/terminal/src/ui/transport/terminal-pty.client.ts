/**
 * @module harness-terminal/ui/transport/terminal-pty.client
 * @description Fetch client of the live terminal routes.
 * @summary Implements {@link TerminalPtyTransport} over the terminal commands, the `Terminal`
 * updates item of the page and `/terminal/settings`. Every request carries the
 * `Authorization: Bearer <token>` header when a token is configured. Failures surface as
 * {@link HarnessError} subclasses that keep the HTTP status in `code`.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type { HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import type { TerminalPtyTransport } from "../../shared/contracts";
import { TERMINAL_UPDATES } from "../../shared/live";
import type {
  TerminalAttachRequest,
  TerminalInfo,
  TerminalPinScope,
  TerminalResizeResult,
  TerminalSettingsData,
  TerminalSettingsPatch,
  TerminalSkipWaitResult,
  TerminalStatus,
  TerminalStreamEvent,
  TerminalStreamOptions,
  TerminalTranscript,
  TerminalWatchRequest,
} from "../../shared/live";
import { TERMINAL_FONT_DEFAULT } from "../../shared/models/TerminalSettings";

/** Options of {@link TerminalPtyClient}. */
export interface TerminalPtyClientOptions {
  /** Bearer token; no `Authorization` header when absent. */
  token?: string;
  /** Fetch implementation of the commands; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /** The updates entry of the plugin's injector, which carries the `Terminal` item of the page. */
  updates: HarnessUpdates;
}

/**
 * @description HTTP failure returned by a terminal route
 * @summary Carries the HTTP status code as `code` and keeps the method and path in the message.
 * @class HarnessTerminalHttpError
 * @extends HarnessError
 */
export class HarnessTerminalHttpError extends HarnessError {
  constructor(message: string, status: number) {
    super(message, "HarnessTerminalHttpError", status);
  }
}

/**
 * @description Client-side failure while calling a terminal route
 * @summary Covers network rejections and unusable responses; carries status `500`.
 * @class HarnessTerminalClientError
 * @extends HarnessError
 */
export class HarnessTerminalClientError extends HarnessError {
  constructor(message: string) {
    super(message, "HarnessTerminalClientError", 500);
  }
}

const NUMERIC_SETTINGS = ["approvalTimeoutMs", "fontSize"] as const;
const TEXT_SETTINGS = ["shell", "shellArgs", "fontFamily"] as const;
const BOOLEAN_SETTINGS = ["enabled", "approvalEnabled", "agentTools"] as const;

/**
 * @description Builds the settings patch from the values of the settings form
 * @summary The form gives text for every input. Fields the form does not show are never sent, nor
 * those still equal to what was loaded, so a page left open does not undo another page's save. The
 * default entry of the font select is sent as an empty `fontFamily`.
 * @param {Record<string, unknown>} values - submitted form values.
 * @param {Partial<TerminalSettingsData>} [loaded] - settings the form was filled with.
 * @returns {TerminalSettingsPatch} the typed patch.
 */
export function terminalSettingsFromValues(
  values: Record<string, unknown>,
  loaded: Partial<TerminalSettingsData> = {}
): TerminalSettingsPatch {
  const patch: Record<string, unknown> = {};
  for (const key of NUMERIC_SETTINGS) {
    if (values[key] !== undefined && values[key] !== "") patch[key] = Number(values[key]);
  }
  for (const key of TEXT_SETTINGS) {
    if (!(key in values)) continue;
    const text = String(values[key] ?? "");
    // The default entry of the font select is stored empty.
    patch[key] = key === "fontFamily" && text === TERMINAL_FONT_DEFAULT ? "" : text;
  }
  for (const key of BOOLEAN_SETTINGS) {
    if (key in values) patch[key] = values[key] === true || values[key] === "true";
  }
  for (const [key, value] of Object.entries(patch)) {
    if (loaded[key as keyof TerminalSettingsData] === value) delete patch[key];
  }
  return patch as TerminalSettingsPatch;
}

/**
 * @description Fetch implementation of {@link TerminalPtyTransport}
 * @class TerminalPtyClient
 * @implements TerminalPtyTransport
 */
export class TerminalPtyClient implements TerminalPtyTransport {
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly updates: HarnessUpdates;

  /**
   * @param {string} baseUrl - Harness API base URL (trailing slashes stripped).
   * @param {TerminalPtyClientOptions} options - The updates entry of the plugin's injector and optional token and fetch overrides.
   */
  constructor(baseUrl: string, options: TerminalPtyClientOptions) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = options.token || undefined;
    this.fetchImpl =
      options.fetchImpl ??
      ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        globalThis.fetch(input, init));
    this.updates = options.updates;
  }

  /**
   * @description Follows the `Terminal` updates item of one page
   * @summary `changed()` opens the stream and emits a `ready` event; after it is open a `changed()`
   * means the source left or restarted, so the stream ends and the connection opens it again. Each
   * piece is an event, also one that came before the first `changed()`. `lost` stops observing and
   * ends the promise with the reason: `unavailable` of the status route when this Node takes no
   * WebSocket, else a lost connection.
   * @param {string} client - page client id.
   * @param {TerminalStreamOptions} options - callbacks and abort signal.
   * @returns {Promise<void>} resolves when the stream ends or `signal` aborts; rejects with the reason of a loss.
   */
  stream(client: string, options: TerminalStreamOptions): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let leaving = false;
      let opened = false;
      let changedSeen = false;
      let stop: (() => void) | undefined;
      const finish = (error?: unknown): void => {
        if (settled) return;
        settled = true;
        options.signal.removeEventListener("abort", abort);
        stop?.();
        stop = undefined;
        if (error === undefined) return resolve();
        options.onError?.(error);
        reject(error);
      };
      const abort = (): void => finish();
      if (options.signal.aborted) return finish();
      options.signal.addEventListener("abort", abort, { once: true });
      const lost = (): void => {
        if (settled || leaving) return;
        leaving = true;
        stop?.();
        stop = undefined;
        void this.lostReason().then((reason) => finish(options.signal.aborted ? undefined : reason));
      };
      stop = this.updates.observe(
        TERMINAL_UPDATES,
        client,
        (piece) => {
          if (settled || leaving) return;
          if (piece === undefined) {
            if (changedSeen) {
              finish();
              return;
            }
            changedSeen = true;
            options.onOpen?.();
            if (opened) return;
            opened = true;
            options.onEvent({ type: "ready", client });
            return;
          }
          const event = piece as TerminalStreamEvent;
          if (event.type === "ready") opened = true;
          options.onEvent(event);
        },
        { lost }
      );
    });
  }

  /** Why a lost stream ended: the status reason when the backend reports unavailable, else a lost connection. */
  private async lostReason(): Promise<HarnessError> {
    try {
      const status = await this.status();
      if (!status.available && status.cause) {
        return new HarnessError(status.cause, "TerminalStreamError", 503);
      }
    } catch {
      // The status route did not answer; keep the generic reason.
    }
    return new HarnessError("The terminal connection was lost", "TerminalStreamError", 503);
  }

  /** @see TerminalPtyTransport.attach */
  attach(client: string, request: TerminalAttachRequest): Promise<TerminalInfo> {
    return this.request("POST", `${this.live(client)}/attach`, request);
  }

  /** @see TerminalPtyTransport.transcript */
  transcript(client: string, id: string): Promise<TerminalTranscript> {
    return this.request("GET", `${this.live(client)}/transcript/${encodeURIComponent(id)}`);
  }

  /** @see TerminalPtyTransport.liveInput */
  async liveInput(client: string, id: string, data: string): Promise<void> {
    await this.request("POST", `${this.live(client)}/input`, { id, data });
  }

  /** @see TerminalPtyTransport.liveResize */
  liveResize(
    client: string,
    id: string,
    cols: number,
    rows: number
  ): Promise<TerminalResizeResult> {
    return this.request("POST", `${this.live(client)}/resize`, { id, cols, rows });
  }

  /** @see TerminalPtyTransport.livePark */
  async livePark(client: string, id: string): Promise<void> {
    await this.request("POST", `${this.live(client)}/park`, { id });
  }

  /**
   * @description Closes one terminal
   * @summary Sent with `keepalive`, so it completes when the page is being left.
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @returns {Promise<void>} resolves once closed.
   */
  async liveClose(client: string, id: string): Promise<void> {
    await this.request("POST", `${this.live(client)}/close`, { id }, true);
  }

  /** @see TerminalPtyTransport.watch */
  async watch(client: string, request: TerminalWatchRequest): Promise<void> {
    await this.request("POST", `${this.live(client)}/watch`, request);
  }

  /** @see TerminalPtyTransport.skipWait */
  skipWait(client: string, id: string): Promise<TerminalSkipWaitResult> {
    return this.request("POST", `${this.live(client)}/skip-wait`, { id });
  }

  /** @see TerminalPtyTransport.pin */
  pin(client: string, id: string, scope: TerminalPinScope | null): Promise<TerminalInfo> {
    return this.request("POST", `${this.live(client)}/pin`, { id, scope });
  }

  /** @see TerminalPtyTransport.status */
  status(): Promise<TerminalStatus> {
    return this.request("GET", "/terminal/status");
  }

  /** @see TerminalPtyTransport.getSettings */
  getSettings(): Promise<TerminalSettingsData> {
    return this.request("GET", "/terminal/settings");
  }

  /** @see TerminalPtyTransport.saveSettings */
  saveSettings(patch: TerminalSettingsPatch): Promise<TerminalSettingsData> {
    return this.request("PUT", "/terminal/settings", patch);
  }

  private live(client: string): string {
    return `/terminal/live/${encodeURIComponent(client)}`;
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT",
    path: string,
    body?: object,
    keepalive = false
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers["Authorization"] = `Bearer ${this.token}`;
    let response: Response;
    let payload: unknown;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        ...(keepalive ? { keepalive } : {}),
      });
      payload = await response.json().catch(() => undefined);
    } catch (error) {
      throw new HarnessTerminalClientError(
        `Terminal request ${method} ${path} failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    if (!response.ok) {
      const { error, message } = (payload ?? {}) as { error?: unknown; message?: unknown };
      const detail = [message, error].find((part) => typeof part === "string" && part.trim());
      throw new HarnessTerminalHttpError(
        `Terminal request ${method} ${path} failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
        response.status
      );
    }
    if (payload === null || typeof payload !== "object") {
      throw new HarnessTerminalClientError(
        `Terminal request ${method} ${path} returned an unexpected response`
      );
    }
    return payload as T;
  }
}
