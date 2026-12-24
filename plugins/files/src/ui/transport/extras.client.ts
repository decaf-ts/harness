/**
 * @module harness-files/ui/transport/extras.client
 * @description Default HTTP client of the extras transport.
 * @summary Calls the `/files/extras` routes with the bearer token when one is
 * configured. File bytes come as blobs because `import()` and frames send no
 * token.
 */
import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type {
  FilesExtraId,
  FilesExtraJob,
  FilesExtraRemoval,
  FilesExtraSummary,
  IFilesExtrasTransport,
} from "../../shared/extras";
import { filesRequest, toFilesRequestError } from "./workspace.client";

/**
 * @description Default HTTP implementation of {@link IFilesExtrasTransport}
 * @summary Root-provided singleton. Every method rejects with
 * `WorkspaceFilesRequestError` carrying the HTTP status.
 * @class DcfHarnessFilesExtrasService
 * @implements IFilesExtrasTransport
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessFilesExtrasService implements IFilesExtrasTransport {
  private readonly http = inject(HttpClient);
  private readonly base = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  /** @see IFilesExtrasTransport.list */
  list(signal?: AbortSignal): Promise<readonly FilesExtraSummary[]> {
    return filesRequest<{ extras: FilesExtraSummary[] }>(
      this.http.get<{ extras: FilesExtraSummary[] }>(this.url(""), { headers: this.headers() }),
      signal
    ).then((result) => result.extras);
  }

  /** @see IFilesExtrasTransport.events */
  events(onJob: (job: FilesExtraJob) => void, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const fail = (error: unknown): void => reject(toFilesRequestError(error));
      signal?.addEventListener("abort", () => resolve(), { once: true });
            // PERSISTENT-CONNECTION: one, for the files extras panel, until the panel closes.
      void readSseStream(this.url("/events"), {
        signal: signal ?? new AbortController().signal,
        headers: { Accept: "text/event-stream", ...this.headers() },
        onFrame: (frame) => {
          if (frame.event === "extra") onJob(frame.data as unknown as FilesExtraJob);
        },
        onError: fail,
        onClose: () => resolve(),
      }).catch(fail);
    });
  }

  /** @see IFilesExtrasTransport.install */
  install(id: FilesExtraId, signal?: AbortSignal): Promise<FilesExtraJob> {
    return filesRequest(
      this.http.post<FilesExtraJob>(this.url(`/${id}/install`), null, { headers: this.headers() }),
      signal
    );
  }

  /** @see IFilesExtrasTransport.cancel */
  cancel(id: FilesExtraId, signal?: AbortSignal): Promise<FilesExtraJob> {
    return filesRequest(
      this.http.delete<FilesExtraJob>(this.url(`/${id}/install`), { headers: this.headers() }),
      signal
    );
  }

  /** @see IFilesExtrasTransport.remove */
  remove(id: FilesExtraId, signal?: AbortSignal): Promise<FilesExtraRemoval> {
    return filesRequest(
      this.http.delete<FilesExtraRemoval>(this.url(`/${id}`), { headers: this.headers() }),
      signal
    );
  }

  /** @see IFilesExtrasTransport.file */
  file(id: FilesExtraId, name: string, signal?: AbortSignal): Promise<Blob> {
    return filesRequest(
      this.http.get(this.url(`/${id}/files/${encodeURIComponent(name)}`), {
        headers: this.headers(),
        responseType: "blob",
      }),
      signal
    );
  }

  private url(path: string): string {
    return `${this.base.replace(/\/+$/, "")}/files/extras${path}`;
  }

  private headers(): Record<string, string> {
    const token = this.token?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }
}
