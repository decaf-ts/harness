/**
 * @module harness/tests/unit/plugins/terminal/terminal-page-gone.test
 * @summary "The page is here" and "the page reads this terminal" are two facts: a page dropped for
 * reading slowly keeps its shells while its connection is open.
 */
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  TerminalLiveService,
  type TerminalStreamSink,
} from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { NodePtyBackend } from "../../../../plugins/terminal/src/backend/pty/NodePtyBackend";
import type { TerminalStreamEvent } from "../../../../plugins/terminal/src/shared/live";
import { bootTerminalUnit, resetTerminalServices } from "./support";

const GRACE = 60;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The socket of one page: it may end after the streams on it did. */
class Page {
  readonly gone: Array<() => void> = [];
  end(...streams: Stream[]): void {
    for (const stream of streams) stream.destroy();
    for (const listener of this.gone) listener();
  }
}

class Stream implements TerminalStreamSink {
  readonly events: TerminalStreamEvent[] = [];
  stalled = false;
  private readonly closes: Array<() => void> = [];
  onPageGone?: (listener: () => void) => void;
  constructor(page?: Page) {
    if (page) this.onPageGone = (listener) => void page.gone.push(listener);
  }
  send(event: TerminalStreamEvent): boolean {
    this.events.push(event);
    return !this.stalled;
  }
  onDrain(): () => void {
    return () => undefined;
  }
  onClose(listener: () => void): void {
    this.closes.push(listener);
  }
  ended = 0;
  dropped = 0;
  end(): void {
    this.ended += 1;
    this.close();
  }
  destroy(): void {
    this.dropped += 1;
    this.close();
  }
  private close(): void {
    for (const listener of this.closes.splice(0)) listener();
  }
}

describe("terminals of a page that is still here", () => {
  let root: string;
  let live: TerminalLiveService;
  let killed: boolean[];

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "terminal-page-"));
    await bootTerminalUnit("terminal-page-unit");
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  beforeEach(() => {
    resetTerminalServices();
    killed = [];
    const module = {
      spawn: () => {
        const index = killed.push(false) - 1;
        return {
          pid: 1000 + index,
          onData: () => ({ dispose: () => undefined }),
          onExit: () => ({ dispose: () => undefined }),
          write: () => undefined,
          resize: () => undefined,
          kill: () => (killed[index] = true),
          pause: () => undefined,
          resume: () => undefined,
        };
      },
    };
    live = new TerminalLiveService();
    live.configure({
      backend: new NodePtyBackend({ loader: async () => ({ ok: true, module: module as any }) }),
      workspaceRoot: root,
      graceMs: GRACE,
    });
  });
  afterEach(async () => {
    await live.dispose().catch(() => undefined);
    resetTerminalServices();
  });

  it("keeps the process of a page that is still here, and starts the grace when its socket ends", async () => {
    const page = new Page();
    const stream = new Stream(page);
    live.connect("a", stream);
    await live.attach("a", { id: "one", sessionId: "s" });
    stream.destroy();
    await delay(GRACE * 3);
    expect(killed).toEqual([false]);

    const back = new Stream(page);
    live.connect("a", back);
    expect(back.events.map(({ type }) => type)).toContain("list");
    page.end(back);
    await delay(GRACE / 3);
    expect(killed).toEqual([false]);
    await delay(GRACE * 3);
    expect(killed).toEqual([true]);
  });

  it("a page that comes back within the grace keeps its process", async () => {
    const first = new Page();
    const stream = new Stream(first);
    live.connect("a", stream);
    await live.attach("a", { id: "one", sessionId: "s" });
    first.end(stream);
    await delay(GRACE / 3);
    live.connect("a", new Stream(new Page()));
    await live.attach("a", { id: "one", sessionId: "s" });
    await delay(GRACE * 3);
    expect(killed).toEqual([false]);
  });

  it("ignores the end of an older socket of the same page", async () => {
    const [half, current] = [new Page(), new Page()];
    const old = new Stream(half);
    live.connect("a", old);
    await live.attach("a", { id: "one", sessionId: "s" });
    const second = new Stream(current);
    live.connect("a", second);
    second.destroy();
    half.end();
    await delay(GRACE * 3);
    expect(killed).toEqual([false]);
    current.end();
    await delay(GRACE * 3);
    expect(killed).toEqual([true]);
  });

  it("ends a parked draft of a page dropped before its socket ended", async () => {
    const page = new Page();
    const stream = new Stream(page);
    live.connect("a", stream);
    await live.attach("a", { id: "draft" });
    stream.destroy();
    live.park("a", "draft");
    await delay(GRACE * 3);
    expect(killed).toEqual([false]);
    page.end();
    await delay(GRACE * 3);
    expect(killed).toEqual([true]);
  });

  it("ends a replaced stream for good, so it does not come back and take the place again", async () => {
    const page = new Page();
    const [old, current] = [new Stream(page), new Stream(page)];
    live.connect("a", old);
    live.connect("a", current);
    expect([old.ended, old.dropped]).toEqual([1, 0]);
    // A sink of today is cut, as before: its connection may be dead.
    const [sse, next] = [new Stream(), new Stream()];
    live.connect("b", sse);
    live.connect("b", next);
    expect([sse.ended, sse.dropped]).toEqual([0, 1]);
  });

  it("starts the grace at the end of the stream when the sink has no page signal", async () => {
    const stream = new Stream();
    live.connect("a", stream);
    await live.attach("a", { id: "one", sessionId: "s" });
    stream.destroy();
    await delay(GRACE * 3);
    expect(killed).toEqual([true]);
  });

  it("lets a paused program run when its page is dropped but its socket is still open", async () => {
    const ptys: Array<{ paused: boolean; pauses: number; resumes: number; data: (text: string) => void }> = [];
    const module = {
      spawn: () => {
        const listeners: Array<(text: string) => void> = [];
        const pty = {
          paused: false,
          pauses: 0,
          resumes: 0,
          data: (text: string) => listeners.forEach((listener) => listener(text)),
        };
        ptys.push(pty);
        return {
          pid: 2000 + ptys.length,
          onData: (listener: (text: string) => void) => (listeners.push(listener), { dispose: () => undefined }),
          onExit: () => ({ dispose: () => undefined }),
          write: () => undefined,
          resize: () => undefined,
          kill: () => undefined,
          pause: () => {
            pty.paused = true;
            pty.pauses += 1;
          },
          resume: () => {
            pty.paused = false;
            pty.resumes += 1;
          },
        };
      },
    };
    live.configure({
      backend: new NodePtyBackend({ loader: async () => ({ ok: true, module: module as any }) }),
      workspaceRoot: root,
      graceMs: GRACE,
      stallMs: 60_000,
    });
    const page = new Page();
    const stream = new Stream(page);
    stream.stalled = true;
    live.connect("a", stream);
    await live.attach("a", { id: "one", sessionId: "s" });
    ptys[0].data("burst");
    expect(ptys[0].paused).toBe(true);
    // The stream of the page is dropped; the socket of the page is still there.
    stream.destroy();
    expect(ptys[0].paused).toBe(false);
    expect(ptys[0].pauses).toBe(1);
    expect(ptys[0].resumes).toBe(1);
  });
});
