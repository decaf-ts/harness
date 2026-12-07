import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import type {
  FlowStepContribution,
  LocaleNamespaceContribution,
  PageContribution,
  PanelContribution,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type {
  TerminalApprovalDecision,
  TerminalInteractionSnapshot,
  TerminalQuestionResult,
} from "@decaf-ts/for-angular/terminal";
import { Logging } from "@decaf-ts/logging";
import { firstValueFrom } from "rxjs";
import { HarnessError } from "../../../core/errors";
import type { LlmProviderDescriptor } from "../../../core/llm/decorators";
import { asError } from "../utils/errors";

/** One durable harness session as returned by the REST surface. */
export interface HarnessSession {
  sessionId: string;
  title: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  model: string;
  status: string;
}

/** A durable attachment projected for the client (no storage internals). */
export interface HarnessAttachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  createdAt: number;
  url: string;
}

/** The file-like shape accepted by the attachment upload transport. */
export interface HarnessFileLike {
  name: string;
  type?: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** A programmatic attachment upload payload. */
export interface HarnessAttachmentUpload {
  filename: string;
  contentType?: string;
  data: ArrayBuffer | Uint8Array | string;
}

/** One durable session event as returned by `GET /sessions/:id/events`. */
export interface HarnessSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
}

/** One restart-safe page of a session's durable history. */
export interface HarnessSessionHistoryPage {
  sessionId: string;
  records: HarnessSessionEvent[];
  hasMore: boolean;
  cursor: number;
}

/** One installed plugin as returned by `GET /plugins`. */
export interface HarnessPluginStatus {
  name: string;
  version: string;
  directory: string;
  bundles: readonly string[];
  enabled: boolean;
  error?: string;
}

/** The revisioned client-plane contribution catalog. */
export interface HarnessContributionCatalog {
  catalogRevision: number;
  panels: PanelContribution[];
  pages: PageContribution[];
  flow: FlowStepContribution[];
  theme: ThemeContribution[];
  locales: LocaleNamespaceContribution[];
  llmProviders?: LlmProviderDescriptor[];
}

/** One catalogued skill as returned by `GET /skills`. */
export interface HarnessSkillSummary {
  name: string;
  description: string;
  source: string;
  path?: string;
}

/** The singleton settings document returned by `GET /settings`. */
export interface HarnessSettingsDocument {
  id: string;
  values: Record<string, any>;
  updatedAt: string | Date;
}

/** Files plugin settings as returned by `GET /files/settings`. */
export interface HarnessFilesSettings {
  enabled: boolean;
  ignoreFiles: Array<any>;
  ignoreFilesConfigured?: boolean;
  workspaceIgnoreFiles: Array<any>;
  ignorePastedMentions?: boolean;
}

/** Workflow preferences as returned by `GET /workflow/settings`. */
export interface HarnessWorkflowPreferences {
  potetoDefault: boolean;
  budget?: string;
  updatedAt: number;
}

/** with-ai unlock state as returned by `GET /creator/status`. */
export interface HarnessCreatorStatus {
  unlocked: boolean;
  provider?: string | null;
  skills?: number;
  revision?: number;
  source?: "env" | "ui" | null;
}

/**
 * Raised when the creator unlock endpoint rejects a key with `WRONG_KEY`.
 *
 * Carries no key material and a fixed message so a rejected password cannot
 * leak through logs or error surfaces.
 */
export class HarnessCreatorWrongKeyError extends HarnessError {
  constructor() {
    super(
      "The with-ai decryption key was rejected",
      "HarnessCreatorWrongKeyError",
      400,
    );
  }
}

/** A parsed live harness SSE frame. */
export interface HarnessSseFrame {
  id?: string;
  channel: string;
  data: Record<string, any>;
}

/** Options for opening the live frame stream. */
export interface HarnessEventStreamHandlers {
  onFrame(frame: HarnessSseFrame): void;
  onError(error: unknown): void;
  onClose?(): void;
}

/** A started event stream and the promise that settles once it is connected. */
export interface HarnessEventStream {
  controller: AbortController;
  ready: Promise<void>;
}

const DEFAULT_API_BASE = "http://127.0.0.1:3080";

/** Resolve the harness server base URL from the window or the build default. */
export function resolveHarnessApiBase(): string {
  const scope = globalThis as unknown as Record<string, unknown>;
  const configured = scope["HARNESS_API_BASE_URL"];
  if (typeof configured === "string" && configured.length > 0) {
    return configured.replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE;
}

/**
 * Resolve the bearer token for authenticated harness event streams.
 *
 * Reads the `HARNESS_API_TOKEN` global (set by the embedding page or build),
 * mirroring the server's `HARNESS__AUTH__TOKEN`. The returned value is sent as
 * `Authorization: Bearer <token>` on SSE fetches; when it is unset the client
 * omits the header and relies on the server's loopback trust.
 * @return {string | undefined} the configured token, when present.
 */
export function resolveHarnessApiToken(): string | undefined {
  const scope = globalThis as unknown as Record<string, unknown>;
  const configured = scope["HARNESS_API_TOKEN"];
  return typeof configured === "string" && configured.length > 0
    ? configured
    : undefined;
}

/**
 * REST + SSE client for the harness server.
 *
 * Everything the chat UI needs that is not streamed (sessions, session history,
 * message enqueue, settings, skills, plugins) goes through this service. Live
 * turn frames are consumed with `fetch` so the transport can abort a stream
 * without tearing down the Angular HTTP stack.
 */
@Injectable({ providedIn: "root" })
export class HarnessApiClient {
  private readonly http = inject(HttpClient);
  private readonly log = Logging.for("HarnessApiClient");
  readonly baseUrl = resolveHarnessApiBase();

  /** List sessions newest first. */
  async listSessions(): Promise<HarnessSession[]> {
    return this.request<HarnessSession[]>("GET", "/sessions");
  }

  /** Create (or return an existing) durable session. */
  async createSession(input: {
    sessionId?: string;
    title?: string;
    model?: string;
  }): Promise<HarnessSession> {
    return this.request<HarnessSession>("POST", "/sessions", input);
  }

  /** Read one session. */
  async getSession(sessionId: string): Promise<HarnessSession> {
    return this.request<HarnessSession>("GET", `/sessions/${encodeURIComponent(sessionId)}`);
  }

  /** Ensure a session row exists for the chat's session id. */
  async ensureSession(sessionId: string, title?: string): Promise<HarnessSession> {
    try {
      return await this.getSession(sessionId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status !== 404) {
        throw this.mapError(error, `Failed to read harness session "${sessionId}"`);
      }
    }
    try {
      return await this.createSession({ sessionId, ...(title ? { title } : {}) });
    } catch (error) {
      if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 409)) {
        return this.getSession(sessionId);
      }
      throw this.mapError(error, `Failed to create harness session "${sessionId}"`);
    }
  }

  /** Enqueue a user message on a session. */
  async sendMessage(sessionId: string, content: string): Promise<void> {
    await this.request<unknown>("POST", `/sessions/${encodeURIComponent(sessionId)}/messages`, {
      content,
    });
  }

  /** Read a session's durable event history. */
  async history(sessionId: string): Promise<HarnessSessionEvent[]> {
    return this.request<HarnessSessionEvent[]>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/events`,
    );
  }

  /** Read one restart-safe page of durable session history. */
  async historyPage(
    sessionId: string,
    after?: number,
    limit?: number,
  ): Promise<HarnessSessionHistoryPage> {
    const params = new URLSearchParams();
    if (after !== undefined) params.set("after", String(after));
    if (limit !== undefined) params.set("limit", String(limit));
    const query = params.toString();
    return this.request<HarnessSessionHistoryPage>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/history${query ? `?${query}` : ""}`,
    );
  }

  /** Read the singleton settings document. */
  async settings(): Promise<HarnessSettingsDocument> {
    return this.request<HarnessSettingsDocument>("GET", "/settings");
  }

  /** Merge updated settings values. */
  async updateSettings(values: Record<string, any>): Promise<HarnessSettingsDocument> {
    return this.request<HarnessSettingsDocument>("PUT", "/settings", { values });
  }

  /** List installed plugins. */
  async plugins(): Promise<HarnessPluginStatus[]> {
    return this.request<HarnessPluginStatus[]>("GET", "/plugins");
  }

  /** Enable or disable one plugin. */
  async setPluginEnabled(id: string, enabled: boolean): Promise<HarnessPluginStatus> {
    return this.request<HarnessPluginStatus>(
      "POST",
      `/plugins/${encodeURIComponent(id)}/${enabled ? "enable" : "disable"}`,
    );
  }

  /**
   * Read the revisioned client contribution catalog.
   *
   * Uses `fetch` instead of Angular HTTP so the `304 Not Modified` revalidation
   * path is observable: a matching revision returns `null` and leaves the
   * caller's current catalog untouched.
   */
  async uiContributions(
    revision?: number,
  ): Promise<HarnessContributionCatalog | null> {
    const query =
      revision === undefined
        ? ""
        : `?rev=${encodeURIComponent(String(revision))}`;
    const url = `${this.baseUrl}/plugins/ui-contributions${query}`;
    const fetchImpl = (globalThis as unknown as { fetch?: typeof fetch }).fetch;
    if (!fetchImpl) {
      return this.request<HarnessContributionCatalog>(
        "GET",
        `/plugins/ui-contributions${query}`,
      );
    }
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
    } catch (error) {
      throw this.mapError(error, "Failed to read the plugin contribution catalog");
    }
    if (response.status === 304) return null;
    if (!response.ok) {
      throw new HarnessError(
        `Plugin contribution catalog rejected with status ${response.status}`,
        "HarnessContributionCatalogError",
        response.status,
      );
    }
    return (await response.json()) as HarnessContributionCatalog;
  }

  /** List the merged skill catalog. */
  async skills(): Promise<HarnessSkillSummary[]> {
    return this.request<HarnessSkillSummary[]>("GET", "/skills");
  }

  /** Read the resolved files plugin settings. */
  async filesSettings(): Promise<HarnessFilesSettings> {
    return this.request<HarnessFilesSettings>("GET", "/files/settings");
  }

  /** Upload one attachment and return its owner-scoped projection. */
  async uploadAttachment(
    input: HarnessFileLike | HarnessAttachmentUpload
  ): Promise<HarnessAttachment> {
    let filename: string;
    let contentType: string | undefined;
    let data: ArrayBuffer | Uint8Array | string;
    if (isHarnessFileLike(input)) {
      filename = input.name;
      contentType =
        typeof input.type === "string" && input.type.length > 0
          ? input.type
          : undefined;
      data = await input.arrayBuffer();
    } else {
      filename = input.filename;
      contentType = input.contentType;
      data = input.data;
    }
    const encoded = typeof data === "string" ? data : bytesToBase64(data);
    return this.request<HarnessAttachment>("POST", "/attachments", {
      filename,
      ...(contentType ? { contentType } : {}),
      data: encoded,
    });
  }

  /** List the attachments owned by the current request owner. */
  async listAttachments(): Promise<HarnessAttachment[]> {
    return this.request<HarnessAttachment[]>("GET", "/attachments");
  }

  /** Read one attachment projection. */
  async getAttachment(id: string): Promise<HarnessAttachment> {
    return this.request<HarnessAttachment>(
      "GET",
      `/attachments/${encodeURIComponent(id)}`
    );
  }

  /** Delete one attachment owned by the current request owner. */
  async deleteAttachment(id: string): Promise<void> {
    await this.request<void>(
      "DELETE",
      `/attachments/${encodeURIComponent(id)}`
    );
  }

  /** Absolute content URL for one attachment. */
  attachmentContentUrl(id: string): string {
    return `${this.baseUrl}/attachments/${encodeURIComponent(id)}/content`;
  }

  /** Read the persisted workflow preferences. */
  async workflowPreferences(): Promise<HarnessWorkflowPreferences> {
    return this.request<HarnessWorkflowPreferences>("GET", "/workflow/settings");
  }

  /** Read the with-ai unlock state. Never contains key material. */
  async creatorStatus(): Promise<HarnessCreatorStatus> {
    return this.request<HarnessCreatorStatus>("GET", "/creator/status");
  }

  /**
   * Submit a with-ai decryption key to the runtime unlock endpoint.
   *
   * The key is sent only in the request body and is never logged. A `400`
   * with `code: "WRONG_KEY"` is surfaced as {@link HarnessCreatorWrongKeyError}.
   */
  async unlockCreator(key: string): Promise<HarnessCreatorStatus> {
    const url = `${this.baseUrl}/creator/unlock`;
    try {
      return await firstValueFrom(
        this.http.post<HarnessCreatorStatus>(url, { key }),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 400) {
        const body = error.error as Record<string, unknown> | null;
        if (body && body["code"] === "WRONG_KEY") {
          this.log.warn("Harness creator unlock rejected the supplied key");
          throw new HarnessCreatorWrongKeyError();
        }
      }
      this.log.error("Harness REST POST /creator/unlock failed", asError(error));
      throw this.mapError(error, "Harness REST POST /creator/unlock failed");
    }
  }

  /** Lock the with-ai catalogue and wipe the in-memory key. */
  async lockCreator(): Promise<HarnessCreatorStatus> {
    return this.request<HarnessCreatorStatus>("POST", "/creator/lock");
  }

  /** List the pending terminal interactions, optionally for one session. */
  async terminalInteractions(sessionId?: string): Promise<TerminalInteractionSnapshot[]> {
    const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    return this.request<TerminalInteractionSnapshot[]>("GET", `/terminal/interactions${query}`);
  }

  /** Read one terminal interaction snapshot. */
  async terminalInteraction(id: string): Promise<TerminalInteractionSnapshot> {
    return this.request<TerminalInteractionSnapshot>(
      "GET",
      `/terminal/interactions/${encodeURIComponent(id)}`,
    );
  }

  /** Answer a terminal question or record an approval decision. */
  async answerTerminalInteraction(
    id: string,
    answer: TerminalQuestionResult | TerminalApprovalDecision,
    reason?: string,
  ): Promise<TerminalInteractionSnapshot> {
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/answer`,
      { answer, ...(reason ? { reason } : {}) },
    );
  }

  /** Cancel a pending terminal interaction. */
  async cancelTerminalInteraction(
    id: string,
    reason?: string,
  ): Promise<TerminalInteractionSnapshot> {
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/cancel`,
      reason ? { reason } : {},
    );
  }

  /**
   * Open the live SSE frame stream for one session.
   *
   * When {@link resolveHarnessApiToken} returns a token, the fetch sends it as
   * `Authorization: Bearer`; an authenticated server also requires the
   * `sessionId` query parameter, which is omitted only for an unfiltered stream.
   */
  startEventStream(
    sessionId: string | undefined,
    handlers: HarnessEventStreamHandlers,
  ): HarnessEventStream {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (sessionId) params.set("sessionId", sessionId);
    const query = params.toString();
    const url = `${this.baseUrl}/events/stream${query ? `?${query}` : ""}`;
    let settle: { resolve: () => void; reject: (error: unknown) => void } | null = null;
    const ready = new Promise<void>((resolve, reject) => {
      settle = {
        resolve: () => {
          if (!settle) return;
          settle = null;
          resolve();
        },
        reject: (error) => {
          if (!settle) return;
          settle = null;
          reject(error);
        },
      };
    });
    void this.consumeStream(url, controller, handlers, () => settle?.resolve(), (error) => settle?.reject(error));
    return { controller, ready };
  }

  /**
   * Open the reconnect-capable session SSE stream at an optional cursor.
   *
   * The server replays durable events after `after` and then follows live
   * traffic, so a reconnecting client resumes without duplication or loss.
   */
  async openSessionStream(
    sessionId: string,
    cursor: number | undefined,
    signal: AbortSignal,
  ): Promise<Response> {
    const params = new URLSearchParams();
    if (cursor !== undefined) params.set("after", String(cursor));
    const query = params.toString();
    const url = `${this.baseUrl}/sessions/${encodeURIComponent(sessionId)}/stream${query ? `?${query}` : ""}`;
    const headers: Record<string, string> = {
      Accept: "text/event-stream",
    };
    const token = resolveHarnessApiToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (cursor !== undefined) headers["Last-Event-ID"] = `${sessionId}:${cursor}`;
    try {
      return await fetch(url, {
        headers,
        signal,
        cache: "no-store",
      });
    } catch (error) {
      throw this.mapError(error, "Failed to open the harness session stream");
    }
  }

  private async consumeStream(
    url: string,
    controller: AbortController,
    handlers: HarnessEventStreamHandlers,
    onConnected: () => void,
    onConnectFailed: (error: unknown) => void,
  ): Promise<void> {
    let response: Response;
    try {
      const headers: Record<string, string> = {
        Accept: "text/event-stream",
      };
      const token = resolveHarnessApiToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      response = await fetch(url, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (error) {
      const mapped = controller.signal.aborted
        ? new HarnessError("Harness event stream was aborted", "EventStreamAbortedError", 499)
        : this.mapError(error, "Failed to connect to the harness event stream");
      onConnectFailed(mapped);
      if (!controller.signal.aborted) handlers.onError(mapped);
      return;
    }
    if (!response.ok || !response.body) {
      const error = new HarnessError(
        `Harness event stream rejected with status ${response.status}`,
        "EventStreamError",
        response.status,
      );
      onConnectFailed(error);
      handlers.onError(error);
      return;
    }
    onConnected();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const chunk = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const frame = parseSseChunk(chunk);
          if (frame) handlers.onFrame(frame);
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        handlers.onError(this.mapError(error, "Harness event stream failed"));
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // The stream may already be closed; releasing is best effort.
      }
      handlers.onClose?.();
    }
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    try {
      if (method === "GET") {
        return await firstValueFrom(this.http.get<T>(url));
      }
      if (method === "PUT") {
        return await firstValueFrom(this.http.put<T>(url, body ?? {}));
      }
      if (method === "DELETE") {
        return (await firstValueFrom(
          this.http.delete<void>(url)
        )) as unknown as T;
      }
      return await firstValueFrom(this.http.post<T>(url, body ?? {}));
    } catch (error) {
      this.log.error(`Harness REST ${method} ${path} failed`, asError(error));
      throw this.mapError(error, `Harness REST ${method} ${path} failed`);
    }
  }

  private mapError(error: unknown, message: string): HarnessError {
    if (error instanceof HarnessError) return error;
    if (error instanceof HttpErrorResponse) {
      const detail = extractHttpDetail(error);
      return new HarnessError(
        `${message}: ${detail} (HTTP ${error.status})`,
        "HarnessHttpError",
        error.status || 500,
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new HarnessError(`${message}: ${detail}`, "HarnessClientError", 500);
  }
}

/** Parse one raw SSE event block into a harness frame. */
export function parseSseChunk(raw: string): HarnessSseFrame | null {
  const lines = raw.split("\n");
  let channel = "message";
  let id: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator >= 0 ? line.slice(0, separator) : line;
    const value = separator >= 0 ? line.slice(separator + 1).replace(/^ /, "") : "";
    if (field === "event") channel = value;
    else if (field === "data") dataLines.push(value);
    else if (field === "id" && value.length) id = value;
  }
  if (!dataLines.length) return null;
  const payload = dataLines.join("\n");
  try {
    const parsed = JSON.parse(payload);
    const data =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, any>)
        : { value: parsed };
    return id ? { id, channel, data } : { channel, data };
  } catch {
    return id
      ? { id, channel, data: { value: payload } }
      : { channel, data: { value: payload } };
  }
}

function extractHttpDetail(error: HttpErrorResponse): string {
  const body = error.error;
  if (typeof body === "string" && body.length > 0) return body;
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const message = record["message"] ?? record["error"];
    if (typeof message === "string") return message;
    if (Array.isArray(message)) return message.join(", ");
  }
  return error.message;
}

function isHarnessFileLike(
  input: HarnessFileLike | HarnessAttachmentUpload
): input is HarnessFileLike {
  const candidate = input as HarnessFileLike;
  return (
    !!candidate &&
    typeof candidate === "object" &&
    typeof candidate.name === "string" &&
    typeof candidate.arrayBuffer === "function"
  );
}

function bytesToBase64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const bufferCtor = (globalThis as { Buffer?: any }).Buffer;
  if (bufferCtor && typeof bufferCtor.from === "function") {
    return bufferCtor.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }
  return btoa(binary);
}
