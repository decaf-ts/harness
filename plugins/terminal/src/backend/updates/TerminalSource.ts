import { pacedSender, type PacedSender } from "@decaf-ts/harness-plugin-sdk/backend";
import { TERMINAL_UPDATES, type TerminalStreamEvent } from "../../shared/live";
import type { TerminalLiveService, TerminalStreamSink } from "../services/TerminalLiveService";

/**
 * @description Sink of one connected stream of a page
 * @summary Sends each event of the live service through the paced sender over the item's
 * `changed(data)`. The live service ends the sink when the page is behind its rule; the source
 * then connects a new one and says `changed()`. `close` is the end of the item: it tells the
 * service the page's stream closed, without a reconnection.
 * @class TerminalItemSink
 * @implements TerminalStreamSink
 * @category Plugins
 * @memberOf module:harness-terminal
 */
class TerminalItemSink implements TerminalStreamSink {
  private readonly sender: PacedSender<TerminalStreamEvent>;
  private readonly closes = new Set<() => void>();
  private ended = false;

  /**
   * @param {function(unknown=): Promise<void>} changed - publishes one piece to the pages.
   * @param {function(TerminalItemSink): void} replace - called when the live service ended the
   * sink while the item stays open.
   */
  constructor(
    changed: (data?: unknown) => Promise<void>,
    private readonly replace: (sink: TerminalItemSink) => void
  ) {
    this.sender = pacedSender<TerminalStreamEvent>(changed);
  }

  send(event: TerminalStreamEvent): boolean {
    return this.sender.send(event);
  }

  onDrain(listener: () => void): () => void {
    return this.sender.onDrain(listener);
  }

  onClose(listener: () => void): void {
    this.closes.add(listener);
  }

  end(): void {
    this.stopped();
  }

  destroy(): void {
    this.stopped();
  }

  /** Ends the stream because the item is gone: the service disconnects and the grace begins. */
  close(): void {
    if (this.ended) return;
    this.ended = true;
    for (const listener of [...this.closes]) listener();
  }

  private stopped(): void {
    if (this.ended) return;
    this.ended = true;
    this.replace(this);
  }
}

/**
 * @description The live terminals of one page as a source of updates
 * @summary An item is the page client id. `check` accepts any id: the page mints its own, as the
 * stream route did. `open` connects {@link TerminalLiveService} to a sink made of a paced sender,
 * so each event goes to the pages as a piece. When the service ends that sink while the item
 * stays open (the service's own slow-page rule), a new sink is connected and `changed()` tells the
 * page to attach again and receive the replay. The end of the item closes the stream; there is no
 * page signal of its own, so the grace begins at the end of the stream as it did over SSE.
 * @class TerminalSource
 * @category Server
 */
export class TerminalSource {
  readonly name = TERMINAL_UPDATES;

  /**
   * @param {TerminalLiveService} live - the terminals of the server.
   */
  constructor(private readonly live: TerminalLiveService) {}

  /**
   * @param {string} id - the page client id.
   * @returns {Promise<void>} resolves: any page id is accepted.
   */
  async check(id: string): Promise<void> {
    void id;
  }

  /**
   * @param {string} id - the page client id.
   * @param {function(unknown=): Promise<void>} changed - called with each stream event as a piece,
   * and with nothing to tell the page to attach again after a new sink was connected.
   * @returns {Promise<function(): void>} ends the item: closes the stream and starts the grace.
   */
  async open(id: string, changed: (data?: unknown) => Promise<void>): Promise<() => void> {
    let closed = false;
    let current: TerminalItemSink | undefined;
    const connect = (): void => {
      let sink!: TerminalItemSink;
      sink = new TerminalItemSink(changed, (ended) => {
        if (closed || ended !== current) return;
        connect();
        void changed().catch(() => undefined);
      });
      current = sink;
      this.live.connect(id, sink);
    };
    connect();
    return () => {
      if (closed) return;
      closed = true;
      const sink = current;
      current = undefined;
      sink?.close();
    };
  }
}
