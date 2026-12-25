/**
 * @module harness-git/ui/transport/stream
 * @description The git changes of a workspace, as a live stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import { DcfHarnessLiveService, DcfHarnessLiveStream, type LiveSink } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { GitChangePayload } from "../../shared/index";
import { subscribeSharedEvents } from "./shared-events";

/**
 * @description Git changes of one workspace (`git.changes`)
 * @summary On the socket the server says `opened` and sends each change; when it opens again the
 * page reads its git state again. On the old carrier the shared event relay does the same.
 * @class DcfHarnessGitChangesStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessGitChangesStream extends DcfHarnessLiveStream<{ workspaceId: string }, GitChangePayload> {
  protected readonly name = "git.changes";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's shared git events relay, with the token it already sends. */
  protected openSse({ workspaceId }: { workspaceId: string }, sink: LiveSink<GitChangePayload>, signal: AbortSignal): void {
    const headers: Record<string, string> = {};
    const token = this.token?.();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/workspaces/${encodeURIComponent(workspaceId)}/git/events`;
    let opened = false;
    const open = (again: boolean): void => {
      if (!opened) {
        opened = true;
        sink.opened?.(false);
        return;
      }
      if (again) sink.opened?.(true);
    };
    // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
    const stop = subscribeSharedEvents(url, "change", headers, (event) => {
      open(false);
      // The relay sends "{}" when its stream reconnected after a drop: read again.
      if (event.data === "{}") {
        open(true);
        return;
      }
      try {
        sink.item(JSON.parse(event.data) as GitChangePayload, { event: "change" });
      } catch {
        // A frame that is not a change payload is ignored, as the relay does.
      }
    });
    if (!signal.aborted) queueMicrotask(() => !signal.aborted && open(false));
    signal.addEventListener("abort", stop, { once: true });
  }
}
