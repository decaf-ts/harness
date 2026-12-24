/**
 * @module harness-files/ui/transport/workspace.client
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
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessUiApi,
  harnessErrorMessage,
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
  AtFileSettings,
  AtFileSettingsUpdate,
} from "../../shared/contracts";
import type { FileQuote } from "../../shared/quotes";
import type {
  IWorkspaceFilesTransport,
  WorkspaceFilesContent,
  WorkspaceFilesCreated,
  WorkspaceFilesGitBlame,
  WorkspaceFilesGitLines,
  WorkspaceFilesGitStatus,
  WorkspaceFilesPage,
  WorkspaceFilesPreview,
  WorkspaceFilesPathResult,
  WorkspaceFilesSaveResult,
  WorkspaceFilesTreeResult,
  WorkspaceFilesUploadResult,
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
 * @description Turn any failed request into a {@link WorkspaceFilesRequestError}
 * @param {unknown} error - failure of an `HttpClient` call or a stream.
 * @returns {WorkspaceFilesRequestError} the error with the HTTP status, when known.
 */
export function toFilesRequestError(error: unknown): WorkspaceFilesRequestError {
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

/**
 * @description Await one `HttpClient` observable, cancellable by a signal
 * @template T
 * @param {ObservableLike<T>} source - request observable.
 * @param {AbortSignal} [signal] - unsubscribes and rejects with `AbortError`.
 * @returns {Promise<T>} the first value.
 */
export function filesRequest<T>(source: ObservableLike<T>, signal?: AbortSignal): Promise<T> {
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
      error: (error) => finish(() => reject(toFilesRequestError(error))),
    });
  });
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
 * @memberOf module:harness-files/ui/transport/workspace.client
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

  private routeUrl(workspaceId: string, route: string): string {
    return this.url(`/workspaces/${encodeURIComponent(workspaceId)}/files/${route}`);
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
    return filesRequest<WorkspaceDirectoryResult>(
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
    return filesRequest<WorkspaceFileText>(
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
    return filesRequest(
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
    return filesRequest(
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
            // PERSISTENT-CONNECTION: one, for the watched directories of the files panel, until the panel closes.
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
        finish(() => reject(toFilesRequestError(error)))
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
    return filesRequest(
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
    return filesRequest(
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
    return filesRequest(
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
    return filesRequest(
      this.http.get<WorkspaceFilesAppsResult>(this.url("/open-with/apps"), {
        headers: this.authHeaders(),
      }),
      signal
    );
  }

  /** @see IWorkspaceFilesTransport.tree */
  tree(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesTreeResult> {
    return this.getRoute(workspaceId, "tree", { path }, signal);
  }

  /** @see IWorkspaceFilesTransport.content */
  content(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesContent> {
    return this.getRoute(workspaceId, "content", { path }, signal);
  }

  /** @see IWorkspaceFilesTransport.preview */
  preview(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesPreview> {
    return this.postRoute<WorkspaceFilesPreview>(
      workspaceId,
      "preview",
      { path },
      signal
    ).then((found) => ({ url: this.url(found.url) }));
  }

  /** @see IWorkspaceFilesTransport.page */
  page(
    workspaceId: string,
    path: string,
    offset: number,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesPage> {
    return this.getRoute(workspaceId, "content/page", { path, offset }, signal);
  }

  /** @see IWorkspaceFilesTransport.save */
  save(
    workspaceId: string,
    path: string,
    text: string,
    version: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesSaveResult> {
    return filesRequest(
      this.http.put<WorkspaceFilesSaveResult>(
        this.routeUrl(workspaceId, "content"),
        new Blob([text], { type: "application/octet-stream" }),
        { params: { path, version }, headers: this.authHeaders() }
      ),
      signal
    );
  }

  /** @see IWorkspaceFilesTransport.create */
  create(
    workspaceId: string,
    path: string,
    kind: "file" | "directory",
    signal?: AbortSignal
  ): Promise<WorkspaceFilesCreated> {
    return this.postRoute(workspaceId, "create", { path, kind }, signal);
  }

  /** @see IWorkspaceFilesTransport.rename */
  rename(
    workspaceId: string,
    path: string,
    name: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesPathResult> {
    return this.postRoute(workspaceId, "rename", { path, name }, signal);
  }

  /** @see IWorkspaceFilesTransport.remove */
  remove(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesPathResult> {
    return this.postRoute(workspaceId, "delete", { path }, signal);
  }

  /** @see IWorkspaceFilesTransport.upload */
  upload(
    workspaceId: string,
    path: string,
    body: Blob,
    replace: boolean,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesUploadResult> {
    return filesRequest(
      this.http.post<WorkspaceFilesUploadResult>(
        this.routeUrl(workspaceId, "upload"),
        new Blob([body], { type: "application/octet-stream" }),
        { params: { path, replace }, headers: this.authHeaders() }
      ),
      signal
    );
  }

  /** @see IWorkspaceFilesTransport.openDefault */
  openDefault(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesRevealResult> {
    return filesRequest(
      this.http.post<WorkspaceFilesRevealResult>(
        this.url("/files/open"),
        { workspaceId, path, action: "open" },
        { headers: this.jsonHeaders() }
      ),
      signal
    );
  }

  /** @see IWorkspaceFilesTransport.gitStatus */
  gitStatus(workspaceId: string, signal?: AbortSignal): Promise<WorkspaceFilesGitStatus> {
    return this.getGitRoute(workspaceId, "marks", {}, signal);
  }

  /** @see IWorkspaceFilesTransport.gitLines */
  gitLines(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesGitLines> {
    return this.getGitRoute(workspaceId, "lines", { path }, signal);
  }

  /** @see IWorkspaceFilesTransport.gitBlame */
  gitBlame(
    workspaceId: string,
    path: string,
    line: number,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesGitBlame | null> {
    return this.getGitRoute(workspaceId, "blame", { path, line }, signal);
  }

  private getGitRoute<T>(
    workspaceId: string,
    route: string,
    params: Record<string, string | number>,
    signal?: AbortSignal
  ): Promise<T> {
    return filesRequest(
      this.http.get<T>(
        this.url(`/workspaces/${encodeURIComponent(workspaceId)}/git/${route}`),
        { params, headers: this.authHeaders() }
      ),
      signal
    );
  }

  /** @see IWorkspaceFilesTransport.settings */
  settings(signal?: AbortSignal): Promise<AtFileSettings> {
    return filesRequest(
      this.http.get<AtFileSettings>(this.url("/files/settings"), { headers: this.authHeaders() }),
      signal
    );
  }

  /** @see IWorkspaceFilesTransport.saveSetting */
  saveSetting(update: AtFileSettingsUpdate, signal?: AbortSignal): Promise<AtFileSettings> {
    return filesRequest(
      this.http.put<AtFileSettings>(this.url("/files/settings"), update, {
        headers: this.jsonHeaders(),
      }),
      signal
    );
  }

  /** @see IWorkspaceFilesTransport.quotes */
  quotes(sessionId: string, signal?: AbortSignal): Promise<readonly FileQuote[]> {
    return filesRequest<{ quotes: FileQuote[] }>(
      this.http.get<{ quotes: FileQuote[] }>(this.quotesUrl(sessionId), {
        headers: this.authHeaders(),
      }),
      signal
    ).then((result) => result.quotes);
  }

  /** @see IWorkspaceFilesTransport.saveQuotes */
  saveQuotes(
    sessionId: string,
    quotes: readonly FileQuote[],
    signal?: AbortSignal
  ): Promise<readonly FileQuote[]> {
    return filesRequest<{ quotes: FileQuote[] }>(
      this.http.put<{ quotes: FileQuote[] }>(
        this.quotesUrl(sessionId),
        { quotes },
        { headers: this.jsonHeaders() }
      ),
      signal
    ).then((result) => result.quotes);
  }

  private quotesUrl(sessionId: string): string {
    return this.url(`/files/sessions/${encodeURIComponent(sessionId)}/quotes`);
  }

  private getRoute<T>(
    workspaceId: string,
    route: string,
    params: Record<string, string | number>,
    signal?: AbortSignal
  ): Promise<T> {
    return filesRequest(
      this.http.get<T>(this.routeUrl(workspaceId, route), { params, headers: this.authHeaders() }),
      signal
    );
  }

  private postRoute<T>(
    workspaceId: string,
    route: string,
    body: object,
    signal?: AbortSignal
  ): Promise<T> {
    return filesRequest(
      this.http.post<T>(this.routeUrl(workspaceId, route), body, { headers: this.jsonHeaders() }),
      signal
    );
  }
}
