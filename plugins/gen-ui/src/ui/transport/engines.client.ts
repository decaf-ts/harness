/**
 * @module harness-genui/ui/transport/engines.client
 * @description Default HTTP client of the GenUI engines transport.
 * @summary Calls the `/genui/engines` routes with the bearer token when one is configured.
 */
import { Injectable, inject } from "@angular/core";
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type {
  GenuiEngineId,
  GenuiEngineJob,
  GenuiEngineRemoval,
  GenuiEngineSummary,
  IGenuiEnginesTransport,
} from "../../shared/engines";

/** Failure of a `/genui/engines` request, carrying the HTTP status. */
export class GenuiEnginesRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "GenuiEnginesRequestError";
  }
}

/**
 * @description Default HTTP implementation of {@link IGenuiEnginesTransport}
 * @class DcfHarnessGenuiEnginesService
 * @implements IGenuiEnginesTransport
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessGenuiEnginesService implements IGenuiEnginesTransport {
  private readonly base = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  /** @see IGenuiEnginesTransport.list */
  async list(signal?: AbortSignal): Promise<readonly GenuiEngineSummary[]> {
    const body = await this.request<{ engines?: GenuiEngineSummary[] }>("GET", "", signal);
    return body.engines ?? [];
  }

  /** @see IGenuiEnginesTransport.events */
  events(onJob: (job: GenuiEngineJob) => void, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const fail = (error: unknown): void => reject(error);
      signal?.addEventListener("abort", () => resolve(), { once: true });
      void readSseStream(this.url("/events"), {
        signal: signal ?? new AbortController().signal,
        headers: { Accept: "text/event-stream", ...this.headers() },
        onFrame: (frame) => {
          if (frame.event === "engine") onJob(frame.data as unknown as GenuiEngineJob);
        },
        onError: fail,
        onClose: () => resolve(),
      }).catch(fail);
    });
  }

  /** @see IGenuiEnginesTransport.install */
  install(id: GenuiEngineId, signal?: AbortSignal): Promise<GenuiEngineJob> {
    return this.request<GenuiEngineJob>("POST", `/${id}/install`, signal);
  }

  /** @see IGenuiEnginesTransport.cancel */
  cancel(id: GenuiEngineId, signal?: AbortSignal): Promise<GenuiEngineJob> {
    return this.request<GenuiEngineJob>("DELETE", `/${id}/install`, signal);
  }

  /** @see IGenuiEnginesTransport.remove */
  remove(id: GenuiEngineId, signal?: AbortSignal): Promise<GenuiEngineRemoval> {
    return this.request<GenuiEngineRemoval>("DELETE", `/${id}`, signal);
  }

  private url(path: string): string {
    return `${this.base.replace(/\/+$/, "")}/genui/engines${path}`;
  }

  private headers(): Record<string, string> {
    const token = this.token?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  private async request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    signal?: AbortSignal
  ): Promise<T> {
    const response = await fetch(this.url(path), {
      method,
      headers: { Accept: "application/json", ...this.headers() },
      signal,
    }).catch((error: unknown) => {
      throw new GenuiEnginesRequestError(error instanceof Error ? error.message : String(error), 0);
    });
    const body = await response.json().catch(() => undefined);
    if (!response.ok) {
      const record = (body ?? {}) as { message?: unknown; error?: unknown };
      const detail = [record.message, record.error].find(
        (part) => typeof part === "string" && part.trim()
      );
      throw new GenuiEnginesRequestError(
        typeof detail === "string" ? detail : `The engines request did not answer (${response.status})`,
        response.status
      );
    }
    return body as T;
  }
}
