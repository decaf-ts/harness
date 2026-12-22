/**
 * @module harness-terminal/ui/transport/terminal-pty.client
 * @description Fetch client for the harness terminal plugin PTY REST surface.
 * @summary Implements {@link TerminalPtyTransport} over the existing `/terminal/pty/*` routes:
 * opens a session, polls reconnect snapshots, writes raw input with `submit: false`, resizes the
 * grid and closes the session. Every request carries the `owner` query parameter and, when
 * configured, the `Authorization: Bearer <token>` header. Failures surface as
 * {@link HarnessError} subclasses so the panel can show them without raw `Error` values.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type {
  TerminalPtyAckFrame,
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
  TerminalPtyTransport,
} from "../../shared/contracts";

/** Optional overrides for {@link TerminalPtyClient}. */
export interface TerminalPtyClientOptions {
  /** Bearer token; no `Authorization` header when absent. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

/**
 * @description HTTP failure returned by a PTY route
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
 * @description Client-side failure while calling a PTY route
 * @summary Covers network rejections and unusable responses; carries status `500`.
 * @class HarnessTerminalClientError
 * @extends HarnessError
 */
export class HarnessTerminalClientError extends HarnessError {
  constructor(message: string) {
    super(message, "HarnessTerminalClientError", 500);
  }
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @description Fetch implementation of {@link TerminalPtyTransport}
 * @summary Builds owner-scoped `/terminal/pty/sessions` URLs against the configured API base and
 * maps HTTP and network failures to harness errors.
 * @class TerminalPtyClient
 * @implements TerminalPtyTransport
 */
export class TerminalPtyClient implements TerminalPtyTransport {
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;

  /**
   * @param {string} baseUrl - Harness API base URL (trailing slashes stripped).
   * @param {TerminalPtyClientOptions} [options] - Optional token and fetch overrides.
   */
  constructor(baseUrl: string, options: TerminalPtyClientOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    const token = options.token;
    this.token = token && token.length > 0 ? token : undefined;
    this.fetchImpl =
      options.fetchImpl ??
      ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        globalThis.fetch(input, init));
  }

  /**
   * @description Open a new PTY session
   * @param {string} owner - PTY owner.
   * @param {Record<string, unknown>} [request] - Optional spawn request; sent as `{}` by default.
   * @return {Promise<TerminalPtySnapshotFrame>} Initial snapshot frame.
   * @throws {HarnessTerminalHttpError} When the route answers a non-2xx status.
   * @throws {HarnessTerminalClientError} On network or response shape failure.
   */
  async open(
    owner: string,
    request?: Record<string, unknown>
  ): Promise<TerminalPtySnapshotFrame> {
    const frame = await this.request<TerminalPtySnapshotFrame>(
      "POST",
      "/terminal/pty/sessions",
      owner,
      request ?? {}
    );
    return this.expectType(frame, "snapshot", "POST /terminal/pty/sessions");
  }

  /**
   * @description Read the current session snapshot
   * @param {string} owner - PTY owner.
   * @param {string} id - PTY session id.
   * @return {Promise<TerminalPtySnapshotFrame>} Reconnect snapshot frame.
   * @throws {HarnessTerminalHttpError} When the route answers a non-2xx status.
   * @throws {HarnessTerminalClientError} On network or response shape failure.
   */
  async reconnect(
    owner: string,
    id: string
  ): Promise<TerminalPtySnapshotFrame> {
    const path = `/terminal/pty/sessions/${encodeURIComponent(id)}`;
    const frame = await this.request<TerminalPtySnapshotFrame>(
      "GET",
      path,
      owner
    );
    return this.expectType(frame, "snapshot", `GET ${path}`);
  }

  /**
   * @description Write raw input to a session
   * @param {string} owner - PTY owner.
   * @param {string} id - PTY session id.
   * @param {string} data - Raw input bytes from the emulator.
   * @param {boolean} [submit] - Whether to append a newline; defaults to `false`.
   * @return {Promise<TerminalPtyAckFrame>} Acknowledgement frame.
   * @throws {HarnessTerminalHttpError} When the route answers a non-2xx status.
   * @throws {HarnessTerminalClientError} On network or response shape failure.
   */
  async input(
    owner: string,
    id: string,
    data: string,
    submit = false
  ): Promise<TerminalPtyAckFrame> {
    const path = `/terminal/pty/sessions/${encodeURIComponent(id)}/input`;
    const frame = await this.request<TerminalPtyAckFrame>("POST", path, owner, {
      data,
      submit,
    });
    return this.expectType(frame, "ack", `POST ${path}`);
  }

  /**
   * @description Resize a session's screen grid
   * @param {string} owner - PTY owner.
   * @param {string} id - PTY session id.
   * @param {number} cols - Integer column count.
   * @param {number} rows - Integer row count.
   * @return {Promise<TerminalPtyStateFrame>} State frame after the resize.
   * @throws {HarnessTerminalHttpError} When the route answers a non-2xx status.
   * @throws {HarnessTerminalClientError} On network or response shape failure.
   */
  async resize(
    owner: string,
    id: string,
    cols: number,
    rows: number
  ): Promise<TerminalPtyStateFrame> {
    const path = `/terminal/pty/sessions/${encodeURIComponent(id)}/resize`;
    const frame = await this.request<TerminalPtyStateFrame>(
      "POST",
      path,
      owner,
      { cols, rows }
    );
    return this.expectType(frame, "state", `POST ${path}`);
  }

  /**
   * @description Close a session and terminate its process
   * @summary The request is sent with `keepalive`, so it completes even when the page is being left.
   * @param {string} owner - PTY owner.
   * @param {string} id - PTY session id.
   * @return {Promise<TerminalPtyStateFrame>} Exited state frame.
   * @throws {HarnessTerminalHttpError} When the route answers a non-2xx status.
   * @throws {HarnessTerminalClientError} On network or response shape failure.
   */
  async close(owner: string, id: string): Promise<TerminalPtyStateFrame> {
    const path = `/terminal/pty/sessions/${encodeURIComponent(id)}/close`;
    const frame = await this.request<TerminalPtyStateFrame>(
      "POST",
      path,
      owner,
      {},
      true
    );
    return this.expectType(frame, "state", `POST ${path}`);
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    owner: string,
    body?: Record<string, unknown>,
    keepalive = false
  ): Promise<T> {
    const url = `${this.baseUrl}${path}?owner=${encodeURIComponent(owner)}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers["Authorization"] = `Bearer ${this.token}`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        ...(keepalive ? { keepalive } : {}),
      });
    } catch (error) {
      throw new HarnessTerminalClientError(
        `Terminal request ${method} ${path} failed: network error: ${errorMessageOf(error)}`
      );
    }
    if (!response.ok) {
      const detail = await this.responseErrorDetail(response);
      throw new HarnessTerminalHttpError(
        `Terminal request ${method} ${path} failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
        response.status
      );
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      throw new HarnessTerminalClientError(
        `Terminal request ${method} ${path} returned an unreadable response: ${errorMessageOf(error)}`
      );
    }
    if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
      throw new HarnessTerminalClientError(
        `Terminal request ${method} ${path} returned an unexpected response`
      );
    }
    return payload as T;
  }

  private async responseErrorDetail(response: Response): Promise<string> {
    try {
      const payload = (await response.json()) as { error?: unknown };
      if (payload && typeof payload.error === "string" && payload.error.trim()) {
        return payload.error.trim();
      }
    } catch {
      // A non-JSON error body carries no extra detail.
    }
    return "";
  }

  private expectType<T extends { type?: unknown }>(
    frame: T,
    expected: string,
    route: string
  ): T {
    if (frame.type !== expected) {
      throw new HarnessTerminalClientError(
        `Terminal request ${route} returned "${String(frame.type)}" instead of "${expected}"`
      );
    }
    return frame;
  }
}
