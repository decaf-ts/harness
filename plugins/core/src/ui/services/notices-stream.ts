/**
 * @module harness-core/ui/services/notices-stream
 * @description The short notices of the application, as a live stream.
 */
import { Injectable, Injector, inject } from "@angular/core";
import type { HarnessNotice } from "@decaf-ts/harness/shared";
import { DcfHarnessLiveService, type LiveSink } from "./live.service";
import { DcfHarnessLiveStream } from "./live-stream";
import { DcfHarnessNoticesService } from "./notices.service";

/**
 * @description Notices of the tab (`notices`)
 * @class DcfHarnessNoticesStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessNoticesStream extends DcfHarnessLiveStream<void, HarnessNotice> {
  protected readonly name = "notices";
  private readonly injector = inject(Injector);

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** The one notice stream of today belongs to the notices service, so this listens to it. */
  protected openSse(_: void, sink: LiveSink<HarnessNotice>, signal: AbortSignal): void {
    const notices = this.injector.get(DcfHarnessNoticesService);
    let again = false;
    const opened = () => {
      sink.opened?.(again);
      again = true;
    };
    const stops = [
      notices.onConnected(opened),
      notices.onNotice((notice) => sink.item(notice, {})),
    ];
    signal.addEventListener("abort", () => stops.forEach((stop) => stop()));
    if (notices.isStreamOpen()) opened();
    notices.start();
  }
}
