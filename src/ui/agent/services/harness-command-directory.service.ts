/**
 * @module for-angular/agent/services/harness-command-directory.service
 * @description Per-session slash-command catalogue cache for the command menu.
 * @summary Fetches the effective catalogue through {@link AGENT_COMMAND_TRANSPORT}
 * (`GET /sessions/:id/commands`, falling back to `GET /commands` before a session
 * exists), invalidates it on the `plugin.catalog` SSE channel and on browser
 * reconnect, and resolves typed names and aliases through the shared parser rule.
 */
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { resolveCommand } from '@decaf-ts/harness/shared';
import type { CommandDescriptor } from '@decaf-ts/harness/shared';
import { AGENT_COMMAND_TRANSPORT } from '../tokens/agent-chat.tokens';

/** Load lifecycle of the cached command catalogue. */
export type HarnessCommandDirectoryStatus =
  | 'cold'
  | 'pending'
  | 'ready'
  | 'failed';

/**
 * @description Root-provided catalogue cache of the slash-command plane
 * @summary One snapshot is kept for the current conversation. `load(sessionId)`
 * replaces it for that conversation; a catalogue change or reconnect refreshes
 * the same key while a stale in-flight response is discarded.
 * @class DcfHarnessCommandDirectoryService
 * @category Agent
 */
@Injectable({ providedIn: 'root' })
export class DcfHarnessCommandDirectoryService {
  private readonly transport = inject(AGENT_COMMAND_TRANSPORT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly rows = signal<readonly CommandDescriptor[]>([]);
  private readonly state = signal<HarnessCommandDirectoryStatus>('cold');
  private sessionId: string | undefined;
  private epoch = 0;
  private readonly unsubscribeCatalog: () => void;
  private readonly onlineListener = (): void => {
    void this.refresh();
  };

  /** Current catalogue rows, sorted as the server returned them. */
  readonly commands = this.rows.asReadonly();
  /** Current load lifecycle state. */
  readonly status = this.state.asReadonly();

  constructor() {
    this.unsubscribeCatalog = this.transport.onCatalogChange(() => {
      void this.refresh();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onlineListener);
    }
    this.destroyRef.onDestroy(() => {
      this.unsubscribeCatalog?.();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', this.onlineListener);
      }
    });
  }

  /**
   * @description Load the catalogue for one conversation
   * @summary Without a session id (a new conversation) the transport reads the
   * global `GET /commands` catalogue and creates nothing on the server.
   * @param {string | null} [sessionId] - conversation id, or null/undefined before one exists.
   * @return {Promise<readonly CommandDescriptor[]>} the loaded rows.
   */
  async load(
    sessionId?: string | null
  ): Promise<readonly CommandDescriptor[]> {
    this.sessionId = sessionId ?? undefined;
    return this.refresh();
  }

  /**
   * @description Reload the catalogue for the current conversation key
   * @summary Only the latest pull publishes its outcome; a failed pull leaves
   * an empty catalogue without throwing.
   * @return {Promise<readonly CommandDescriptor[]>} the current rows.
   */
  async refresh(): Promise<readonly CommandDescriptor[]> {
    const epoch = ++this.epoch;
    if (this.state() !== 'ready') this.state.set('pending');
    try {
      const rows = await this.transport.list(this.sessionId);
      if (epoch !== this.epoch) return this.rows();
      this.rows.set(Array.isArray(rows) ? rows : []);
      this.state.set('ready');
    } catch {
      if (epoch !== this.epoch) return this.rows();
      this.rows.set([]);
      this.state.set('failed');
    }
    return this.rows();
  }

  /** Drop the cached snapshot and reload it for the current conversation key. */
  invalidate(): void {
    void this.refresh();
  }

  /** Forget the current conversation's snapshot. */
  clear(): void {
    this.epoch += 1;
    this.sessionId = undefined;
    this.rows.set([]);
    this.state.set('cold');
  }

  /**
   * @description Resolve a typed command token against the cached catalogue
   * @summary Exact registered names win; an English or Portuguese alias
   * resolves to its first-party definition id.
   * @param {string} token - typed token without the leading slash.
   * @return {CommandDescriptor | undefined} the matching row, when present.
   */
  resolve(token: string): CommandDescriptor | undefined {
    return resolveCommand(token, this.rows());
  }
}
