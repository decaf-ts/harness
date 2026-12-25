/**
 * @module harness-genui/ui/transport/engines.stream
 * @description The rendering engine install job, as a live stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import {
  DcfHarnessLiveService,
  DcfHarnessLiveStream,
  liveStreamError,
  type LiveSink,
} from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { GenuiEngineJob } from "../../shared/engines";

/** Wait between two reads of the install job while the tab rides on HTTP. */
const POLL_MS = 300;

/**
 * @description The install job of the rendering engines (`genui.engines`)
 * @summary The first item is the present state, then every change; the same events as the
 * `genui.engines` live stream of the server.
 * @class DcfHarnessGenuiEnginesStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessGenuiEnginesStream extends DcfHarnessLiveStream<void, GenuiEngineJob> {
  protected readonly name = "genui.engines";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's carrier, with the bearer token: reads the job until the screen closes. */
  protected openSse(_: void, sink: LiveSink<GenuiEngineJob>, signal: AbortSignal): void {
    const url = `${this.baseUrl.replace(/\/+$/u, "")}/genui/engines/job`;
    const token = this.token?.();
    let opened = false;
    let last = "";
    const wait = (): Promise<void> =>
      new Promise((resolve) => {
        const timer = setTimeout(resolve, POLL_MS);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
    const poll = async (): Promise<void> => {
      while (!signal.aborted) {
        try {
          const response = await fetch(url, {
            headers: {
              Accept: "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal,
          });
          if (!response.ok) {
            sink.ended?.(
              liveStreamError(
                Object.assign(new Error(`The engines job was refused with status ${response.status}`), {
                  status: response.status,
                })
              )
            );
            return;
          }
          const job = (await response.json()) as GenuiEngineJob;
          if (!opened) {
            opened = true;
            sink.opened?.(false);
          }
          const key = JSON.stringify(job);
          if (key !== last) {
            last = key;
            sink.item(job, { event: "engine" });
          }
        } catch (error) {
          if (!signal.aborted) sink.ended?.(liveStreamError(error));
          return;
        }
        await wait();
      }
    };
    void poll();
  }
}
