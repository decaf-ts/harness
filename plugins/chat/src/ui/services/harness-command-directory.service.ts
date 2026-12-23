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
import type {
  CommandDescriptor,
  SkillCatalogEntry,
  SkillTransport,
} from '@decaf-ts/harness/shared';
import { AGENT_COMMAND_TRANSPORT } from '../tokens/agent-chat.tokens';
import { AGENT_SKILL_TRANSPORT } from '../tokens/agent-skill.tokens';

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
  private readonly skillTransport = inject<SkillTransport | null>(
    AGENT_SKILL_TRANSPORT,
    { optional: true }
  );
  private readonly destroyRef = inject(DestroyRef);
  private readonly rows = signal<readonly CommandDescriptor[]>([]);
  private readonly skillRows = signal<readonly SkillCatalogEntry[]>([]);
  private readonly state = signal<HarnessCommandDirectoryStatus>('cold');
  private sessionId: string | undefined;
  private epoch = 0;
  private readonly unsubscribeCatalog: () => void;
  private readonly onlineListener = (): void => {
    void this.refresh();
  };

  /** Current catalogue rows, sorted as the server returned them. */
  readonly commands = this.rows.asReadonly();
  /** Merged skill catalog read with the catalogue, or empty without a skill transport. */
  readonly skills = this.skillRows.asReadonly();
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
   * @description Reload the catalogue and the merged skill catalog for the current conversation key
   * @summary Only the latest pull publishes its outcome; a failed command pull
   * leaves an empty catalogue with status `failed`, while a failed skill read
   * leaves the skill list empty without hiding the commands. Without a skill
   * transport the skill list stays empty.
   * @return {Promise<readonly CommandDescriptor[]>} the current rows.
   */
  async refresh(): Promise<readonly CommandDescriptor[]> {
    const epoch = ++this.epoch;
    if (this.state() !== 'ready') this.state.set('pending');
    const loadCommands = this.transport.list(this.sessionId).then(
      (rows) => ({ ok: true as const, rows }),
      () => ({ ok: false as const, rows: [] as CommandDescriptor[] })
    );
    const loadSkills: Promise<{
      rows: readonly SkillCatalogEntry[];
    }> = this.skillTransport
      ? this.skillTransport.catalog().then(
          (rows) => ({ rows: Array.isArray(rows) ? rows : [] }),
          () => ({ rows: [] as SkillCatalogEntry[] })
        )
      : Promise.resolve({ rows: [] as SkillCatalogEntry[] });
    const [commands, skills] = await Promise.all([loadCommands, loadSkills]);
    if (epoch !== this.epoch) return this.rows();
    this.rows.set(Array.isArray(commands.rows) ? commands.rows : []);
    this.skillRows.set(Array.isArray(skills.rows) ? skills.rows : []);
    this.state.set(commands.ok ? 'ready' : 'failed');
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
    this.skillRows.set([]);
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
