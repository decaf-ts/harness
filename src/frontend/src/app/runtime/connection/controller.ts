import { HarnessError } from "@decaf-ts/harness/shared";
import { Logging } from "@decaf-ts/logging";
import { resolveConnectionConfig } from "./recovery";
import type { ConnectionRecoveryConfig } from "./recovery";

const log = Logging.for("HarnessConnectionController");

export interface ConnectionHostInfo {
  readonly home: string;
}

export interface ConnectionGeneration {
  readonly id: number;
  readonly host: ConnectionHostInfo;
}

export type ConnectionState = "connected" | "disconnected" | "connecting";

export interface ConnectionSinks {
  onConnected?: (host: ConnectionHostInfo) => void;
  onStateChange?: (state: ConnectionState) => void;
  onReconnectRequested?: () => void;
}

export type ConnectionGenerationSource = (
  signal: AbortSignal,
  ready: (host: ConnectionHostInfo) => void,
) => Promise<void>;

const MANUAL_RECONNECT = new HarnessError(
  "connection: manual reconnect requested",
  "ConnectionManualReconnect",
  499,
);
const NETWORK_STATE_CHANGED = new HarnessError(
  "connection: browser network state changed",
  "ConnectionNetworkStateChanged",
  499,
);

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
  });
}

function waitForAbort(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    signal.addEventListener("abort", () => resolve(), { once: true });
  });
}

export class ConnectionController {
  private generation = 0;
  private attempt = 0;
  private current: AbortController | null = null;
  private retryDelay: AbortController | null = null;
  private running = false;
  private immediateRetry = false;
  private networkAvailable = true;
  private lastState: ConnectionState | undefined;
  private readonly config: Required<ConnectionRecoveryConfig>;

  constructor(
    private readonly source: ConnectionGenerationSource,
    private readonly sinks: ConnectionSinks = {},
    config: ConnectionRecoveryConfig = {},
  ) {
    this.config = resolveConnectionConfig(config);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.loop();
  }

  stop(): void {
    this.running = false;
    this.current?.abort();
    this.current = null;
    this.retryDelay?.abort();
    this.retryDelay = null;
  }

  reconnect(): void {
    if (!this.running) return;
    this.attempt = 0;
    this.immediateRetry = true;
    this.emitState("connecting");
    if (!this.isRunning()) return;
    this.current?.abort(MANUAL_RECONNECT);
    this.retryDelay?.abort(MANUAL_RECONNECT);
  }

  setNetworkAvailable(available: boolean): void {
    if (this.networkAvailable === available) return;
    this.networkAvailable = available;
    this.attempt = 0;
    this.immediateRetry = false;
    if (!this.running) return;
    this.emitState(available ? "connecting" : "disconnected");
    if (!this.isRunning()) return;
    this.current?.abort(NETWORK_STATE_CHANGED);
    this.retryDelay?.abort(NETWORK_STATE_CHANGED);
  }

  private backoffCap(attempt: number): number {
    const { backoffBaseMs, backoffFactor, backoffMaxMs } = this.config;
    return Math.min(
      backoffMaxMs,
      backoffBaseMs * backoffFactor ** Math.max(0, attempt - 1),
    );
  }

  private backoffDelay(attempt: number): number {
    const cap = this.backoffCap(attempt);
    return cap / 2 + Math.random() * (cap / 2);
  }

  private isRetryInterrupted(immediate: boolean): boolean {
    return this.immediateRetry || (!this.networkAvailable && !immediate);
  }

  private isRunning(): boolean {
    return this.running;
  }

  private isGenerationActive(controller: AbortController): boolean {
    return this.isRunning() && !controller.signal.aborted;
  }

  private async loop(): Promise<void> {
    let retry = false;
    while (this.running) {
      if (!this.networkAvailable && !this.immediateRetry) {
        const retryDelay = new AbortController();
        this.retryDelay = retryDelay;
        this.emitState("disconnected");
        await waitForAbort(retryDelay.signal);
        if (this.retryDelay === retryDelay) this.retryDelay = null;
        if (!this.isRunning()) return;
        retry = true;
        continue;
      }

      let manualAttempt = false;
      if (retry) {
        const immediate = this.immediateRetry;
        this.immediateRetry = false;
        if (immediate) this.attempt = 0;
        manualAttempt = immediate;
        const attempt = ++this.attempt;
        this.emitState("connecting");
        if (!this.isRunning()) return;
        if (this.isRetryInterrupted(immediate)) continue;
        if (!immediate) {
          const retryDelay = new AbortController();
          this.retryDelay = retryDelay;
          await sleep(this.backoffDelay(attempt), retryDelay.signal);
          if (this.retryDelay === retryDelay) this.retryDelay = null;
          if (!this.isRunning()) return;
          if (retryDelay.signal.aborted) continue;
        }
        log.warn(`connection lost, retry #${attempt}`);
        this.callSink(() => this.sinks.onReconnectRequested?.());
        if (!this.isRunning()) return;
      }

      const generation = ++this.generation;
      const controller = new AbortController();
      this.current = controller;

      let sourceReady = false;
      let resolveReady!: (host: ConnectionHostInfo) => void;
      let rejectReady!: (error: Error) => void;
      let rejectSourceLost!: (error: Error) => void;
      const ready = new Promise<ConnectionHostInfo>((resolve, reject) => {
        resolveReady = resolve;
        rejectReady = reject;
      });
      const sourceLost = new Promise<never>((_resolve, reject) => {
        rejectSourceLost = reject;
      });
      const reportReady = (host: ConnectionHostInfo): void => {
        if (
          sourceReady ||
          generation !== this.generation ||
          !this.isGenerationActive(controller)
        ) {
          return;
        }
        sourceReady = true;
        resolveReady(host);
      };

      const failed = new Promise<void>((resolve) => {
        const settle = (): void => {
          if (generation === this.generation && !controller.signal.aborted) {
            controller.abort();
          }
          resolve();
        };
        void Promise.resolve()
          .then(() => this.source(controller.signal, reportReady))
          .then(
            () => {
              const error = new HarnessError(
                "connection generation ended",
                "ConnectionGenerationEnded",
                502,
              );
              if (!sourceReady) rejectReady(error);
              rejectSourceLost(error);
              settle();
            },
            (error: unknown) => {
              const failure =
                error instanceof Error
                  ? error
                  : new HarnessError(error, "ConnectionGenerationFailed", 502);
              if (!sourceReady) rejectReady(failure);
              rejectSourceLost(failure);
              settle();
            },
          );
      });

      try {
        const host = await Promise.race([
          waitForReady(ready, this.config, controller.signal),
          sourceLost,
        ]);
        if (controller.signal.aborted) {
          throw new HarnessError(
            "generation aborted during readiness handshake",
            "ConnectionGenerationAborted",
            499,
          );
        }
        this.attempt = 0;
        this.emitState("connected");
        if (this.isGenerationActive(controller)) {
          this.callSink(() => this.sinks.onConnected?.(host));
        }
      } catch (error) {
        if (!controller.signal.aborted) controller.abort(error);
      }

      await failed;
      if (!this.isRunning()) return;
      if (manualAttempt) this.attempt = 0;
      retry = true;
    }
  }

  private emitState(state: ConnectionState): void {
    if (this.lastState === state) return;
    this.lastState = state;
    this.callSink(() => this.sinks.onStateChange?.(state));
  }

  private callSink(fn: () => void): void {
    try {
      fn();
    } catch (error) {
      log.error("connection sink failed", error as Error);
    }
  }
}

function waitForReady<T>(
  ready: Promise<T>,
  config: Required<ConnectionRecoveryConfig>,
  signal: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const warning = setTimeout(() => {
      log.warn(`generation is still not ready after ${config.generationReadyWarnMs}ms`);
    }, config.generationReadyWarnMs);
    const timeout = setTimeout(() => {
      const error = new HarnessError(
        `connection generation was not ready within ${config.generationReadyTimeoutMs}ms`,
        "ConnectionReadyTimeout",
        504,
      );
      log.warn(`${error.message}; cancelling generation`);
      finish({ error });
    }, config.generationReadyTimeoutMs);
    const aborted = (): void => {
      finish({
        error: new HarnessError(
          new Error("connection generation aborted", {
            cause: signal.reason,
          }),
          "ConnectionGenerationAborted",
          499,
        ),
      });
    };
    const finish = (outcome: { readonly value: T } | { readonly error: Error }): void => {
      if (settled) return;
      settled = true;
      clearTimeout(warning);
      clearTimeout(timeout);
      signal.removeEventListener("abort", aborted);
      if ("error" in outcome) reject(outcome.error);
      else resolve(outcome.value);
    };
    signal.addEventListener("abort", aborted, { once: true });
    void ready.then(
      (value) => finish({ value }),
      (error: unknown) => finish({ error: error as Error }),
    );
  });
}
