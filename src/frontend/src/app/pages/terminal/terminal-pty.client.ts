import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { Logging } from "@decaf-ts/logging";
import { HarnessError } from "@decaf-ts/harness/shared";
import {
  HarnessApiClient,
  resolveHarnessApiToken,
} from "../../services/harness-api.client";
import { asError } from "../../utils/errors";
import type {
  TerminalAckLike,
  TerminalOutputLike,
  TerminalPtyInfoLike,
  TerminalSnapshotLike,
  TerminalStateLike,
} from "./terminal-tabs";

/** Spawn request accepted by the terminal PTY route. */
export interface TerminalPtyOpenRequest {
  type?: string;
  name?: string;
  argv?: string[];
  cwd?: string;
  rows?: number;
  cols?: number;
}

type HttpMethod = "GET" | "POST" | "DELETE";

/**
 * Owner-scoped REST client for the terminal plugin persistent PTY surface.
 *
 * Every call is scoped by the harness owner (the durable session id, or
 * `"default"` when the page has no session). The server derives ownership from
 * the request identity and never trusts a body owner, so a tab can never reach
 * another owner's sessions.
 */
@Injectable({ providedIn: "root" })
export class HarnessTerminalPtyClient {
  private readonly http = inject(HttpClient);
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessTerminalPtyClient");

  private ownerQuery(owner: string): string {
    return `?owner=${encodeURIComponent(owner)}`;
  }

  listSessions(owner: string): Promise<TerminalPtyInfoLike[]> {
    // Restoring the strip is a best-effort read: a host without the PTY surface
    // returns 404 and the page shows its empty state, so this stays debug-only
    // (no console error in parity journeys where the PTY route is not mounted).
    return this.request<TerminalPtyInfoLike[]>(
      "GET",
      `/terminal/pty/sessions${this.ownerQuery(owner)}`,
      undefined,
      false,
    );
  }

  open(owner: string, request: TerminalPtyOpenRequest = {}): Promise<TerminalSnapshotLike> {
    return this.request<TerminalSnapshotLike>(
      "POST",
      `/terminal/pty/sessions${this.ownerQuery(owner)}`,
      request,
    );
  }

  /** Reconnect to a session and restore its complete rendered screen. */
  reconnect(owner: string, sessionId: string): Promise<TerminalSnapshotLike> {
    return this.request<TerminalSnapshotLike>(
      "GET",
      `/terminal/pty/sessions/${encodeURIComponent(sessionId)}${this.ownerQuery(owner)}`,
    );
  }

  read(
    owner: string,
    sessionId: string,
    options: { offset?: number; count?: number; maxBytes?: number } = {},
  ): Promise<TerminalOutputLike> {
    const params = new URLSearchParams({ owner });
    if (options.offset !== undefined) params.set("offset", String(options.offset));
    if (options.count !== undefined) params.set("count", String(options.count));
    if (options.maxBytes !== undefined) params.set("max_bytes", String(options.maxBytes));
    return this.request<TerminalOutputLike>(
      "GET",
      `/terminal/pty/sessions/${encodeURIComponent(sessionId)}/read?${params.toString()}`,
    );
  }

  input(
    owner: string,
    sessionId: string,
    data: string,
    submit = false,
  ): Promise<TerminalAckLike> {
    return this.request<TerminalAckLike>(
      "POST",
      `/terminal/pty/sessions/${encodeURIComponent(sessionId)}/input${this.ownerQuery(owner)}`,
      submit ? { data, submit } : { data },
    );
  }

  resize(owner: string, sessionId: string, cols: number, rows: number): Promise<TerminalStateLike> {
    return this.request<TerminalStateLike>(
      "POST",
      `/terminal/pty/sessions/${encodeURIComponent(sessionId)}/resize${this.ownerQuery(owner)}`,
      { cols, rows },
    );
  }

  close(owner: string, sessionId: string, reason?: string): Promise<TerminalStateLike> {
    return this.request<TerminalStateLike>(
      "POST",
      `/terminal/pty/sessions/${encodeURIComponent(sessionId)}/close${this.ownerQuery(owner)}`,
      reason ? { reason } : {},
    );
  }

  private async request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    logFailure = true,
  ): Promise<T> {
    const url = `${this.api.baseUrl}${path}`;
    const token = resolveHarnessApiToken();
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      if (method === "GET") {
        return await firstValueFrom(this.http.get<T>(url, { headers }));
      }
      if (method === "DELETE") {
        return (await firstValueFrom(
          this.http.delete<void>(url, { headers }),
        )) as unknown as T;
      }
      return await firstValueFrom(this.http.post<T>(url, body ?? {}, { headers }));
    } catch (error) {
      if (logFailure) {
        this.log.error(`Harness terminal REST ${method} ${path} failed`, asError(error));
      } else {
        this.log.debug(`Harness terminal REST ${method} ${path} skipped`, {
          error: asError(error).message,
        });
      }
      throw this.mapError(error, `Harness terminal REST ${method} ${path} failed`);
    }
  }

  private mapError(error: unknown, message: string): HarnessError {
    if (error instanceof HarnessError) return error;
    if (error instanceof HttpErrorResponse) {
      const detail = extractHttpDetail(error);
      return new HarnessError(
        `${message}: ${detail} (HTTP ${error.status})`,
        "HarnessTerminalHttpError",
        error.status || 500,
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new HarnessError(`${message}: ${detail}`, "HarnessTerminalClientError", 500);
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
