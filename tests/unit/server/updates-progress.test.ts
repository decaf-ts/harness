/**
 * @module harness/tests/unit/server/updates-progress
 * @summary The entry tells a slow page from a dead one by the bytes still leaving the socket, also
 * while one large piece (a terminal history) is being written to a slow link.
 */
import "reflect-metadata";
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { UpdateSourceService } from "../../../src/backend/core/updates/UpdateSourceService";
import { UpdateSubscriptions } from "../../../src/backend/server/updates/UpdateSubscriptions";
import { WebSocketUpdates } from "../../../src/backend/server/updates/WebSocketUpdates";
import { UPDATES_LIMITS, updateTopic } from "../../../src/shared/updates";
import { waitFor } from "../core/tools/support";

/** A WebSocket whose one large message leaves at a controlled, slow pace. */
class SlowSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  terminated = false;
  readonly sent: string[] = [];
  readonly _socket = { _handle: { writeQueueSize: 0 } };
  private timer: ReturnType<typeof setInterval> | undefined;

  send(text: string, callback?: (error?: Error) => void): void {
    this.sent.push(text);
    const bytes = Buffer.byteLength(text);
    if (bytes < 100_000) {
      callback?.();
      return;
    }
    // A slow link: the kernel queue receives a little at a time, while `bufferedAmount` stays at
    // the whole message until the callback fires.
    this.bufferedAmount = bytes;
    this._socket._handle.writeQueueSize = bytes;
    const step = Math.ceil(bytes / 20);
    this.timer = setInterval(() => {
      this._socket._handle.writeQueueSize = Math.max(0, this._socket._handle.writeQueueSize - step);
      if (this._socket._handle.writeQueueSize > 0) return;
      clearInterval(this.timer);
      this.timer = undefined;
      this.bufferedAmount = 0;
      callback?.();
    }, 10);
  }

  close(): void {
    this.readyState = 3;
    this.emit("close");
  }

  terminate(): void {
    this.terminated = true;
    clearInterval(this.timer);
    this.close();
  }

  ping(): void {}
}

describe("updates entry on a slow link", () => {
  it("keeps a 1 MiB piece going while bytes leave the socket", async () => {
    const limits = UPDATES_LIMITS as unknown as { stalledMs: number };
    const original = limits.stalledMs;
    limits.stalledMs = 150;
    const sources = new UpdateSourceService();
    const subscriptions = new UpdateSubscriptions(sources);
    const updates = new WebSocketUpdates({ sources, subscriptions, tokenAllowed: () => true });
    let changed: ((data?: unknown) => Promise<void>) | undefined;
    const take = sources.register({
      name: "Slow",
      check: async () => undefined,
      open: async (_id, change) => {
        changed = change;
        return () => undefined;
      },
    });
    const socket = new SlowSocket();
    try {
      (updates as unknown as { accept(socket: SlowSocket): void }).accept(socket);
      socket.emit("message", Buffer.from(JSON.stringify({ token: "token", topics: [`${updateTopic("Slow", "big")}.*`] })));
      await waitFor(async () => changed, (value) => value !== undefined, 2_000, 5);
      const big = "x".repeat(1024 * 1024);
      const started = Date.now();
      await changed!(big);
      const elapsed = Date.now() - started;
      expect(socket.terminated).toBe(false);
      expect(elapsed).toBeGreaterThanOrEqual(180);
      const message = socket.sent.map((text) => JSON.parse(text) as unknown[]).find((frame) => frame[3]);
      expect(message).toBeDefined();
      expect((message![3] as { data: string }).data).toBe(big);
    } finally {
      limits.stalledMs = original;
      take();
      sources.stop();
      updates.close();
    }
  });
});
