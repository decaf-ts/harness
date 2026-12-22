/**
 * CDP (Chrome DevTools Protocol) Client
 *
 * Wraps one protocol session of the driver for easier use.
 * Provides a unified event interface compatible with the settle-monitor.
 */

import { EventEmitter } from "node:events";
import type { ICdpSession } from "../browser/driver.js";

/** Options of {@link CDPClient}. */
export interface CDPClientOptions {
  debug?: boolean;
}

// CDP events we need to listen to for settle-monitor and OOPIF tracking
const CDP_EVENTS_TO_FORWARD = [
  "Network.requestWillBeSent",
  "Network.loadingFinished",
  "Network.loadingFailed",
  "Network.responseReceived",
  "DOM.childNodeInserted",
  "DOM.childNodeRemoved",
  "DOM.childNodeCountUpdated",
  "DOM.attributeModified",
  "DOM.attributeRemoved",
  "DOM.characterDataModified",
  "Target.attachedToTarget",
];

/**
 * Adapter that converts the per-method events of a protocol session
 * into Electron-style unified 'message' events.
 * Used by PageSettleMonitor which expects `on('message', (event, method, params) => ...)`.
 */
class CDPEventBridge extends EventEmitter {
  private session: ICdpSession;
  private handlers = new Map<string, (params: any) => void>();

  constructor(session: ICdpSession) {
    super();
    this.session = session;
  }

  startForwarding(): void {
    for (const method of CDP_EVENTS_TO_FORWARD) {
      const handler = (params: any) => {
        this.emit("message", null, method, params ?? {});
      };
      this.handlers.set(method, handler);
      this.session.on(method, handler);
    }
  }

  stopForwarding(): void {
    for (const [method, handler] of this.handlers) {
      this.session.off(method, handler);
    }
    this.handlers.clear();
  }
}

/** Protocol client of one tab, with its frames in other processes. */
export class CDPClient {
  private session: ICdpSession;
  private debug: boolean;
  private eventBridge: CDPEventBridge;
  private closed = false;

  constructor(session: ICdpSession, options: CDPClientOptions = {}) {
    this.session = session;
    this.debug = options.debug ?? process.env.CDP_DEBUG === "true";
    this.eventBridge = new CDPEventBridge(session);
    this.eventBridge.startForwarding();
  }

  async sendCommand<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    timeout = 10000,
    sessionId?: string
  ): Promise<T> {
    return this.dispatch<T>(method, params, timeout, sessionId);
  }

  /**
   * Resolve the session a command must run in.
   *
   * Out-of-process iframes have a session of their own, kept by the driver. Commands aimed at a
   * frame have to go through its session: sending them on the page session silently answers for
   * the main frame instead, which is worse than failing, so an unknown sessionId throws.
   */
  private sessionFor(sessionId: string | undefined, method: string): ICdpSession {
    if (!sessionId) return this.session;
    const child = this.session.child?.(sessionId);
    if (!child) throw new Error(`[CDP] No session ${sessionId} for ${method} (frame detached?)`);
    return child;
  }

  private async dispatch<T>(
    method: string,
    params: Record<string, unknown> | undefined,
    timeout: number,
    sessionId: string | undefined
  ): Promise<T> {
    if (this.closed) throw new Error("[CDP] Session is closed");
    const target = this.sessionFor(sessionId, method);

    // Cleared in the finally below: the DOM pipeline fires thousands of concurrent commands, and
    // leaked timers keep their closures alive for the full timeout window.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`[CDP] Command timeout after ${timeout}ms: ${method}`));
        }, timeout);
      });
      return (await Promise.race([target.send(method, params), timeoutPromise])) as T;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (errorMessage.includes("timeout")) {
        throw new Error(`[CDP] Command timed out after ${timeout}ms: ${method}`, { cause: error });
      }
      throw new Error(`[CDP] Command failed (${method}): ${errorMessage}`, { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }

  async sendCommandWithRetry<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    options: {
      maxRetries?: number;
      retryDelay?: number;
      timeout?: number;
      sessionId?: string;
    } = {}
  ): Promise<T> {
    const { maxRetries = 2, retryDelay = 1000, timeout = 10000, sessionId } = options;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.sendCommand<T>(method, params, timeout, sessionId);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (lastError.message.includes("closed")) throw lastError;
        if (attempt === maxRetries) break;
        await new Promise((resolve) => setTimeout(resolve, retryDelay));
      }
    }

    throw lastError || new Error("[CDP] Command failed after all retries");
  }

  isDebuggerAttached(): boolean {
    return !this.closed;
  }

  /**
   * Returns the event bridge that emits unified 'message' events.
   * Compatible with settle-monitor's CdpDebugger interface.
   */
  getDebugger(): CDPEventBridge {
    return this.eventBridge;
  }

  getSession(): ICdpSession {
    return this.session;
  }

  async cleanup(): Promise<void> {
    this.eventBridge.stopForwarding();
    this.closed = true;
    await this.session.detach().catch(() => {});
  }
}
