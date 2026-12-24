import { Logging } from "@decaf-ts/logging";
import { HarnessError } from "@decaf-ts/harness/shared";
import { ConnectionController } from "./controller";
import type { ConnectionState } from "./controller";
import type { ConnectionRecoveryConfig } from "./recovery";

const log = Logging.for("HarnessReconnectingSseStream");

export interface SseFrame {
  readonly id?: string;
  readonly channel: string;
  readonly data: Record<string, any>;
}

export interface SseOpenOptions {
  readonly cursor: number | undefined;
  readonly signal: AbortSignal;
}

export interface ReconnectingSseOptions {
  readonly open: (options: SseOpenOptions) => Promise<Response>;
  readonly onFrame: (frame: SseFrame) => void;
  readonly onError?: (error: unknown) => void;
  readonly onStateChange?: (state: ConnectionState) => void;
  readonly onConnected?: (cursor: number | undefined) => void;
  readonly recovery?: ConnectionRecoveryConfig;
  readonly initialCursor?: number;
}

export class ReconnectingSseStream {
  private cursor: number | undefined;
  private readonly controller: ConnectionController;
  private readonly listeners = new Set<() => void>();
  private state: ConnectionState | undefined;
  private stopped = false;

  constructor(private readonly options: ReconnectingSseOptions) {
    this.cursor = options.initialCursor;
    this.controller = new ConnectionController(
      (signal, ready) => this.openGeneration(signal, ready),
      {
        onConnected: () => {
          this.state = "connected";
          this.notify();
          this.options.onConnected?.(this.cursor);
        },
        onStateChange: (state) => {
          this.state = state;
          this.notify();
          this.options.onStateChange?.(state);
        },
      },
      options.recovery,
    );
  }

  start(): void {
    if (this.stopped) return;
    this.controller.start();
  }

  stop(): void {
    this.stopped = true;
    this.controller.stop();
    this.listeners.clear();
  }

  reconnect(): void {
    if (this.stopped) return;
    this.controller.reconnect();
  }

  setNetworkAvailable(available: boolean): void {
    this.controller.setNetworkAvailable(available);
  }

  getState(): ConnectionState | undefined {
    return this.state;
  }

  getCursor(): number | undefined {
    return this.cursor;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async openGeneration(
    signal: AbortSignal,
    ready: (host: { home: string }) => void,
  ): Promise<void> {
    let response: Response;
    try {
      response = await this.options.open({ cursor: this.cursor, signal });
    } catch (error) {
      if (!signal.aborted) this.options.onError?.(error);
      throw error;
    }
    if (!response.ok || !response.body) {
      const error = new HarnessError(
        `event stream rejected with status ${response.status}`,
        "EventStreamError",
        response.status,
      );
      this.options.onError?.(error);
      throw error;
    }
    ready({ home: "" });
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const chunk = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const frame = parseSseChunk(chunk);
          if (frame) this.consumeFrame(frame);
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch (error) {
      if (!signal.aborted) this.options.onError?.(error);
      throw error;
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // The reader may already be released when the stream ended.
      }
    }
  }

  private consumeFrame(frame: SseFrame): void {
    // Only durable frames carry a sequence; the id of a live one can end in a timestamp.
    if (frame.id !== undefined && frame.channel === "session/event") {
      const cursor = cursorOfFrameId(frame.id);
      if (cursor !== undefined) this.cursor = Math.max(cursor, this.cursor ?? cursor);
    }
    try {
      this.options.onFrame(frame);
    } catch (error) {
      log.error("SSE frame handler failed", error as Error);
    }
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        log.error("SSE state listener failed", error as Error);
      }
    }
  }
}

export function cursorOfFrameId(id: string): number | undefined {
  const separator = id.lastIndexOf(":");
  const raw = separator >= 0 ? id.slice(separator + 1) : id;
  if (!/^\d+$/u.test(raw)) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : undefined;
}

export function parseSseChunk(raw: string): SseFrame | null {
  const lines = raw.split(/\r?\n/u);
  let channel = "message";
  let id: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator >= 0 ? line.slice(0, separator) : line;
    const value =
      separator >= 0 ? line.slice(separator + 1).replace(/^ /u, "") : "";
    if (field === "event") channel = value;
    else if (field === "data") dataLines.push(value);
    else if (field === "id" && value.length) id = value;
  }
  if (!dataLines.length) return null;
  const payload = dataLines.join("\n");
  let data: Record<string, any>;
  try {
    const parsed: unknown = JSON.parse(payload);
    data =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, any>)
        : { value: parsed };
  } catch {
    data = { value: payload };
  }
  return id === undefined ? { channel, data } : { id, channel, data };
}
