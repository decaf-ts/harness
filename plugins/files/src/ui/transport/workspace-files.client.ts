/**
 * @module harness-files/ui/transport/workspace-files.client
 * @description Default HTTP client of the workspace files transport.
 * @summary `DcfHarnessWorkspaceFilesService` implements
 * {@link IWorkspaceFilesTransport} over the harness REST routes: the core
 * `files/list`, `files/read` and `files/raw` routes through `HarnessUiApi`,
 * and the files plugin routes `files/search`, `files/changes` (SSE),
 * `files/download`, `files/open` plus `open-with/apps` and
 * `open-with/launch-path` through `HttpClient` and `readSseStream`. Every
 * request sends the bearer token when one is configured (AC 37, approved
 * doors 1 to 4).
 */
import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessUiApi,
  harnessErrorMessage,
  readSseStream,
} from "@harness/ui";
import type {
  WorkspaceDirectoryResult,
  WorkspaceFileEntryType,
  WorkspaceFileText,
} from "@harness/ui";
import {
  WorkspaceFilesRequestError,
} from "../../shared/workspace-files";
import type {
  IWorkspaceFilesTransport,
  WorkspaceFilesAppsResult,
  WorkspaceFilesLaunchResult,
  WorkspaceFilesListEntry,
  WorkspaceFilesListResult,
  WorkspaceFilesReadOptions,
  WorkspaceFilesRevealResult,
  WorkspaceFilesSearchQuery,
  WorkspaceFilesSearchResult,
  WorkspaceFilesText,
  WorkspaceFilesWatchHandlers,
} from "../../shared/workspace-files";

/** Structural subscription shape shared by Angular observables. */
interface ObservableLike<T> {
  subscribe(observer: {
    next: (value: T) => void;
    error: (error: unknown) => void;
  }): { unsubscribe(): void };
}

function abortError(): Error {
  const error = new Error("The request was aborted");
  error.name = "AbortError";
  return error;
}

/**
 * @description Normalize one core listing entry to the plugin wire shape
 * @param {WorkspaceFileEntryType} type - entry type returned by the core route.
 * @param {string} name - basename.
 * @param {string} path - workspace-relative path.
 * @returns {WorkspaceFilesListEntry} normalized entry.
 * @function normalizeEntry
 */
function normalizeEntry(
  entry: { readonly name: string; readonly path: string; readonly type: WorkspaceFileEntryType }
): WorkspaceFilesListEntry {
  return { name: entry.name, path: entry.path, type: entry.type };
}

/**
 * @description Default HTTP implementation of {@link IWorkspaceFilesTransport}
 * @summary Root-provided singleton. `list`, `read` and `blob` delegate to
 * {@link HarnessUiApi}; search, download, reveal, launch, apps and the change
 * stream call the REST routes directly with explicit bearer authorization.
 * Every method rejects with {@link WorkspaceFilesRequestError} carrying the
 * HTTP status when the server answers an error.
 * @class DcfHarnessWorkspaceFilesService
 * @implements IWorkspaceFilesTransport
 * @memberOf module:harness-files/ui/transport/workspace-files.client
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessWorkspaceFilesService
  implements IWorkspaceFilesTransport
{
  private readonly http = inject(HttpClient);
  private readonly api = inject(HarnessUiApi);
  private readonly base = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  private url(path: string): string {
    const root = this.base.replace(/\/+$/, "");
    return `${root}${path}`;
  }

  private authHeaders(): Record<string, string> {
    const token = this.token?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  private jsonHeaders(): Record<string, string> {
    return {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...this.authHeaders(),
    };
  }

  private streamHeaders(): Record<string, string> {
    return {
      Accept: "text/event-stream",
      ...this.authHeaders(),
    };
  }

  private mapError(error: unknown): WorkspaceFilesRequestError {
    if (error instanceof WorkspaceFilesRequestError) return error;
    const record =
      error && typeof error === "object"
        ? (error as Record<string, unknown>)
        : undefined;
    const status =
      typeof record?.["status"] === "number"
        ? (record["status"] as number)
        : typeof record?.["statusCode"] === "number"
          ? (record["statusCode"] as number)
          : undefined;
    return new WorkspaceFilesRequestError(harnessErrorMessage(error), status);
  }

  private request<T>(
    source: ObservableLike<T>,
    signal?: AbortSignal
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      let settled = false;
      const holder: { current?: { unsubscribe(): void } } = {};
      const cleanup = (): void => {
        signal?.removeEventListener("abort", onAbort);
      };
      const finish = (action: () => void): void => {
        if (settled) return;
        settled = true;
        cleanup();
        action();
      };
      const onAbort = (): void => {
        holder.current?.unsubscribe();
        finish(() => reject(abortError()));
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      holder.current = source.subscribe({
        next: (value) => finish(() => resolve(value)),
        error: (error) => finish(() => reject(this.mapError(error))),
      });
    });
  }

  /**
   * @description List one workspace directory
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative directory (`.` is the root).
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesListResult>} directory entries and truncation flag.
   * @method
   */
  list(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesListResult> {
    return this.request<WorkspaceDirectoryResult>(
      this.api.workspaceFiles(workspaceId, { path }),
      signal
    ).then((result) => ({
      path: result.path,
      depth: result.depth,
      entries: result.entries.map(normalizeEntry),
      truncated: result.truncated,
    }));
  }

  /**
   * @description Read one page of a workspace text file
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative file path.
   * @param {WorkspaceFilesReadOptions} [options] - line window.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesText>} the text page and its bounds.
   * @method
   */
  read(
    workspaceId: string,
    path: string,
    options?: WorkspaceFilesReadOptions,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesText> {
    return this.request<WorkspaceFileText>(
      this.api.workspaceFile(workspaceId, {
        path,
        offset: options?.offset,
        limit: options?.limit,
      }),
      signal
    ).then((result) => ({
      path: result.path,
      offset: result.offset,
      limit: result.limit,
      totalLines: result.totalLines,
      totalBytes: result.totalBytes,
      text: result.text,
      eof: result.eof,
      truncated: result.truncated,
    }));
  }

  /**
   * @description Read the raw bytes of a raster image
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative image path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<Blob>} the image bytes.
   * @method
   */
  blob(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<Blob> {
    return this.request(
      this.api.workspaceFileBlob(workspaceId, path),
      signal
    );
  }

  /**
   * @description Search files and folders across the workspace
   * @param {string} workspaceId - registered workspace id.
   * @param {WorkspaceFilesSearchQuery} query - trimmed query and filters.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesSearchResult>} matches and flags.
   * @method
   */
  search(
    workspaceId: string,
    query: WorkspaceFilesSearchQuery,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesSearchResult> {
    let params = new HttpParams()
      .set("q", query.query)
      .set("hidden", String(query.hidden ?? false))
      .set("gitignore", String(query.gitignore ?? true));
    for (const rule of query.exclude ?? []) {
      params = params.append("exclude", rule);
    }
    const url = this.url(
      `/workspaces/${encodeURIComponent(workspaceId)}/files/search`
    );
    return this.request(
      this.http.get<WorkspaceFilesSearchResult>(url, {
        params,
        headers: this.authHeaders(),
      }),
      signal
    );
  }

  /**
   * @description Follow the change stream of the named directories
   * @summary Opens `GET /workspaces/:id/files/changes?dir=...` with the bearer
   * token through {@link readSseStream}; resolves when the stream closes and
   * rejects with {@link WorkspaceFilesRequestError} on failure.
   * @param {string} workspaceId - registered workspace id.
   * @param {readonly string[]} dirs - named workspace-relative directories.
   * @param {WorkspaceFilesWatchHandlers} handlers - `ready` and `change` callbacks.
   * @param {AbortSignal} [signal] - closes the stream.
   * @returns {Promise<void>} resolves when the stream ends.
   * @method
   */
  watch(
    workspaceId: string,
    dirs: readonly string[],
    handlers: WorkspaceFilesWatchHandlers,
    signal?: AbortSignal
  ): Promise<void> {
    if (signal?.aborted) return Promise.resolve();
    const params = new URLSearchParams();
    for (const dir of dirs) params.append("dir", dir);
    const query = params.toString();
    const url = `${this.url(
      `/workspaces/${encodeURIComponent(workspaceId)}/files/changes`
    )}${query ? `?${query}` : ""}`;
    const streamSignal = signal ?? new AbortController().signal;
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (action: () => void): void => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        action();
      };
      const onAbort = (): void => finish(() => resolve());
      signal?.addEventListener("abort", onAbort, { once: true });
      void readSseStream(url, {
        signal: streamSignal,
        headers: this.streamHeaders(),
        onFrame: (frame) => {
          if (frame.event === "ready") {
            handlers.onReady?.();
            return;
          }
          if (frame.event === "change") {
            const changed = frame.data?.["dirs"];
            if (Array.isArray(changed)) {
              handlers.onChange(
                changed.filter(
                  (dir): dir is string => typeof dir === "string"
                )
              );
            }
          }
        },
        onError: (error) => {
          const status =
            typeof (error as { status?: unknown })?.status === "number"
              ? ((error as { status: number }).status)
              : undefined;
          const message =
            error instanceof Error ? error.message : String(error);
          finish(() =>
            reject(new WorkspaceFilesRequestError(message, status))
          );
        },
        onClose: () => finish(() => resolve()),
      }).catch((error: unknown) =>
        finish(() => reject(this.mapError(error)))
      );
      if (signal?.aborted) onAbort();
    });
  }

  /**
   * @description Download one workspace file as an attachment
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative file path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<Blob>} the attachment bytes.
   * @method
   */
  download(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<Blob> {
    const params = new HttpParams().set("path", path);
    const url = this.url(
      `/workspaces/${encodeURIComponent(workspaceId)}/files/download`
    );
    return this.request(
      this.http.get(url, {
        params,
        headers: this.authHeaders(),
        responseType: "blob",
      }),
      signal
    );
  }

  /**
   * @description Reveal one workspace path in the platform file manager
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesRevealResult>} the reveal receipt.
   * @method
   */
  reveal(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesRevealResult> {
    return this.request(
      this.http.post<WorkspaceFilesRevealResult>(
        this.url("/files/open"),
        { workspaceId, path, action: "reveal" },
        { headers: this.jsonHeaders() }
      ),
      signal
    );
  }

  /**
   * @description Launch a discovered application on one workspace path
   * @param {string} workspaceId - registered workspace id.
   * @param {string} appId - discovered application id.
   * @param {string} path - workspace-relative path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesLaunchResult>} the launch receipt.
   * @method
   */
  launch(
    workspaceId: string,
    appId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesLaunchResult> {
    return this.request(
      this.http.post<WorkspaceFilesLaunchResult>(
        this.url("/open-with/launch-path"),
        { workspaceId, appId, path },
        { headers: this.jsonHeaders() }
      ),
      signal
    );
  }

  /**
   * @description List the applications discovered by open-with
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesAppsResult>} discovered apps in menu order.
   * @method
   */
  apps(signal?: AbortSignal): Promise<WorkspaceFilesAppsResult> {
    return this.request(
      this.http.get<WorkspaceFilesAppsResult>(this.url("/open-with/apps"), {
        headers: this.authHeaders(),
      }),
      signal
    );
  }
}
