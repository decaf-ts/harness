/**
 * @module harness-files/ui/transport/changes.stream
 * @description The folder changes of the files panel, as a live stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import {
  DcfHarnessLiveService,
  DcfHarnessLiveStream,
  liveStreamError,
  type LiveSink,
} from "@decaf-ts/harness-core/ui/shell";
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";

/** One coalesced change frame: the workspace-relative folders that changed. */
export interface FilesChangePayload {
  readonly dirs: string[];
}

/**
 * @description Folder changes of the workspace files panel (`files.changes`)
 * @summary `ready` opens the stream and means "read again"; each change names the folders to read
 * again. The same frames as `GET /workspaces/:id/files/changes`.
 * @class DcfHarnessFilesChangesStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessFilesChangesStream extends DcfHarnessLiveStream<
  { workspaceId: string; dirs: readonly string[] },
  FilesChangePayload
> {
  protected readonly name = "files.changes";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's change stream reader, with the bearer token. */
  protected openSse(
    { workspaceId, dirs }: { workspaceId: string; dirs: readonly string[] },
    sink: LiveSink<FilesChangePayload>,
    signal: AbortSignal
  ): void {
    const params = new URLSearchParams();
    for (const dir of dirs) params.append("dir", dir);
    const query = params.toString();
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/workspaces/${encodeURIComponent(workspaceId)}/files/changes${
      query ? `?${query}` : ""
    }`;
    const token = this.token?.();
    let opened = false;
    // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
    void readSseStream(url, {
      signal,
      headers: {
        Accept: "text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      onFrame: (frame) => {
        if (frame.event === "ready") {
          if (!opened) {
            opened = true;
            sink.opened?.(false);
          }
          return;
        }
        if (frame.event === "change") {
          const changed = frame.data?.["dirs"];
          if (Array.isArray(changed)) {
            sink.item(
              { dirs: changed.filter((dir): dir is string => typeof dir === "string") },
              { event: "change" }
            );
          }
        }
      },
      onError: (error) => sink.ended?.(liveStreamError(error)),
      onClose: () => {
        if (!signal.aborted) sink.ended?.();
      },
    });
  }
}
