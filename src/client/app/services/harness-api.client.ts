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

/** One durable session event as returned by `GET /sessions/:id/events`. */
export interface HarnessSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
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

  /** Read the persisted workflow preferences. */
  async workflowPreferences(): Promise<HarnessWorkflowPreferences> {
    return this.request<HarnessWorkflowPreferences>("GET", "/workflow/settings");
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
    method: "GET" | "POST" | "PUT",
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
