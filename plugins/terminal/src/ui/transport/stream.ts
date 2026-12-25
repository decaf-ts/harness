/**
 * @module harness-terminal/ui/transport/stream
 * @description The terminals of the page, as a live stream.
 */
import { Injectable, inject } from "@angular/core";
import { DcfHarnessLiveService, DcfHarnessLiveStream, type LiveSink } from "@decaf-ts/harness-core/ui/shell";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { TerminalStreamEvent } from "../../shared/live";
import { TerminalPtyClient } from "./terminal-pty.client";

/**
 * @description Terminals of the page (`terminal`)
 * @class DcfHarnessTerminalStream
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessTerminalStream extends DcfHarnessLiveStream<{ client: string }, TerminalStreamEvent> {
  protected readonly name = "terminal";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** One connection of today's client; whoever holds it decides about the next, as today. */
  protected openSse({ client }: { client: string }, sink: LiveSink<TerminalStreamEvent>, signal: AbortSignal): void {
    let failure: HarnessError | undefined;
    void new TerminalPtyClient(this.baseUrl, { token: this.token?.() })
      .stream(client, {
        signal,
        onOpen: () => sink.opened?.(false),
        onEvent: (event) => sink.item(event, {}),
        onError: (error) => {
          failure =
            error instanceof HarnessError ? error : new HarnessError(error, "TerminalStreamError", 503);
        },
      })
      .then(() => {
        if (!signal.aborted) sink.ended?.(failure);
      });
  }
}
