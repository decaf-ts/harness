import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import type { DswSessionStatus } from "@decaf-ts/for-angular/agent";
import {
  HarnessSessionActivitiesComponent,
  projectSessionActivitySections,
  type HarnessSessionActivitySection,
} from "@decaf-ts/for-angular/harness-ui";
import { ContributionRegistry } from "../../../plugins/contribution-registry";
import { SessionStatsFold } from "@decaf-ts/harness/shared";
import type { SessionStatsProjection } from "@decaf-ts/harness/shared";
import {
  ReconnectingSseStream,
  type ConnectionState,
  type SseFrame,
} from "../../../runtime/connection";
import {
  HarnessApiClient,
  type HarnessSession,
  type HarnessSessionEvent,
} from "../../../services/harness-api.client";
import { asError } from "../../../utils/errors";
import { isSecretKey } from "../../settings/settings.support";
import {
  deriveLiveStatus,
  formatDuration,
  projectTrajectoryRows,
  toSessionEvent,
  type HarnessTrajectoryEvent,
} from "./session-trajectory";
import { HarnessTrajectoryComponent } from "./trajectory.component";

let sessionPanelSequence = 0;

const SAFE_SESSION_SETTING_KEYS = new Set(["label", "model", "priority"]);

const SECRET_LIKE_VALUE_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z0-9 ]+-----/i,
  /\bsk-[A-Za-z0-9_-]+/i,
  /(?:^|[\s;])[A-Za-z_][A-Za-z0-9_]*\s*=\s*\S/,
  /\bbearer[\s:]+[A-Za-z0-9._~+/-]{2,}=*/i,
];

function looksLikeSecretValue(value: string): boolean {
  return SECRET_LIKE_VALUE_PATTERNS.some((pattern) => pattern.test(value));
}

/**
 * @description One session-scoped setting row rendered by the panel
 * @summary Carries the raw setting key, its translation key and fallback label,
 * and the display value projected from the persisted session row.
 * @interface SessionSettingEntry
 * @category Client
 */
interface SessionSettingEntry {
  /** Raw setting key or scope field name. */
  readonly label: string;
  /** Translation key for the setting label. */
  readonly labelKey: string;
  /** Fallback label used when the translation key is missing. */
  readonly labelFallback: string;
  /** Display value for the setting. */
  readonly value: string;
}

/**
 * @description Trajectory and session panel for the active conversation
 * @summary A live, whole-log read model beside the transcript. It follows the
 * session's durable SSE stream (cold read then live, with reconnect), folds the
 * complete log through the shared core `SessionStatsFold` so figures match the
 * server's `sessionStats` projection, derives the live turn/step status, and
 * renders the activity ledger through {@link HarnessTrajectoryComponent}, whose
 * virtualization window keeps long sessions bounded in the DOM.
 *
 * The toggle is a native button with truthful `aria-expanded`/`aria-controls`;
 * Escape closes the panel and returns focus to the toggle. The panel never
 * edits the log — it is a read-only projection of durable events.
 * @class HarnessSessionPanelComponent
 * @example
 * ```html
 * <ngx-harness-session-panel
 *   [sessionId]="sessionId()"
 *   [running]="chat()?.running() ?? false"
 * />
 * ```
 * @category Client
 */
@Component({
  selector: "ngx-harness-session-panel",
  templateUrl: "./session-panel.component.html",
  styleUrls: ["./session-panel.component.scss"],
  imports: [
    AgentTranslateFallbackPipe,
    HarnessSessionActivitiesComponent,
    HarnessTrajectoryComponent,
  ],
  standalone: true,
})
export class HarnessSessionPanelComponent {
  private readonly api = inject(HarnessApiClient);
  private readonly contributions = inject(ContributionRegistry);
  private readonly log = Logging.for("HarnessSessionPanel");

  /** Session whose log is projected; no stream is opened while null. */
  readonly sessionId = input<string | null>(null);
  /** Whether the chat transport reports an in-flight turn. */
  readonly running = input<boolean>(false);

  /** Panel instance id for the toggle's `aria-controls`. */
  readonly panelId = `harness-session-panel-${++sessionPanelSequence}`;

  /** Whether the panel is expanded. */
  readonly open = signal(false);
  /** Durable events received so far, in sequence order. */
  readonly events = signal<HarnessTrajectoryEvent[]>([]);
  /** Folded whole-log statistics, or null before the first frame. */
  readonly stats = signal<SessionStatsProjection | null>(null);
  /** Stream connection state. */
  readonly connection = signal<ConnectionState | undefined>(undefined);
  /** Whether the initial cold read is still in flight. */
  readonly loading = signal(false);
  /** Last stream error message, when the stream failed. */
  readonly error = signal<string | null>(null);
  /** Enabled `session-activity` sections projected for this session. */
  readonly activitySections = signal<HarnessSessionActivitySection[]>([]);

  /** The persisted session row, used for session-scoped settings. */
  readonly session = signal<HarnessSession | null>(null);

  /**
   * @description Whether the session panel has content to show
   * @summary True while a turn is running or the session carries settings or
   * activity sections. An idle session with no session state keeps the panel
   * hidden instead of showing an empty shell.
   * @type {Signal<boolean>}
   */
  readonly visible = computed(
    () =>
      this.running() ||
      this.sessionSettings().length > 0 ||
      this.activitySections().length > 0,
  );

  /**
   * @description Session-specific settings scoped to this conversation
   * @summary Projects the session's project, workspace and task-root scope
   * identifiers, each omitted when absent or when its value looks secret-like,
   * followed by persisted `session.settings` entries restricted to the
   * `label`, `model` and `priority` allowlist. Setting keys matching the shared
   * `isSecretKey` predicate are skipped, non-scalar or blank values are skipped,
   * and values matching secret-like patterns (PEM blocks, `sk-` tokens,
   * `KEY=value` assignments, Bearer tokens) are omitted. Unknown keys are
   * neither masked nor emitted; the result is empty when nothing qualifies, so
   * the settings section stays hidden instead of inventing values.
   * @type {Signal<SessionSettingEntry[]>}
   */
  readonly sessionSettings = computed<SessionSettingEntry[]>(() => {
    const session = this.session();
    if (!session) return [];
    const entries: SessionSettingEntry[] = [];
    if (session.projectId && !looksLikeSecretValue(session.projectId)) {
      entries.push({
        label: "project",
        labelKey: "harness.sessionPanel.settings.project",
        labelFallback: "Project",
        value: session.projectId,
      });
    }
    if (session.workspaceId && !looksLikeSecretValue(session.workspaceId)) {
      entries.push({
        label: "workspace",
        labelKey: "harness.sessionPanel.settings.workspace",
        labelFallback: "Workspace",
        value: session.workspaceId,
      });
    }
    if (session.rootTaskId && !looksLikeSecretValue(session.rootTaskId)) {
      entries.push({
        label: "task",
        labelKey: "harness.sessionPanel.settings.task",
        labelFallback: "Task root",
        value: session.rootTaskId,
      });
    }
    const settings = session.settings;
    if (settings && typeof settings === "object" && !Array.isArray(settings)) {
      for (const [key, value] of Object.entries(settings)) {
        if (isSecretKey(key)) continue;
        if (!SAFE_SESSION_SETTING_KEYS.has(key)) continue;
        if (
          typeof value !== "string" &&
          typeof value !== "number" &&
          typeof value !== "boolean"
        ) {
          continue;
        }
        const displayValue = String(value);
        if (!displayValue.trim()) continue;
        if (looksLikeSecretValue(displayValue)) continue;
        entries.push({
          label: key,
          labelKey: `harness.sessionPanel.settings.field.${key}`,
          labelFallback: key,
          value: displayValue,
        });
      }
    }
    return entries;
  });

  private fold: SessionStatsFold | null = null;
  private seen = new Set<number>();
  private eventList: HarnessTrajectoryEvent[] = [];
  private flushPending = false;
  private reloadToken: string | null = null;

  /** Toggle button, used to restore focus when the panel closes. */
  readonly toggleButton =
    viewChild<ElementRef<HTMLButtonElement>>("toggleButton");

  /** Ordered trajectory rows projected from the durable log. */
  readonly rows = computed(() => projectTrajectoryRows(this.events()));

  /** Normalized statistics with zeroed defaults for an empty log. */
  readonly view = computed(() => {
    const stats = this.stats();
    return {
      turns: stats?.turns ?? 0,
      steps: stats?.stepsCompleted ?? 0,
      messages: stats?.messages ?? 0,
      toolCalls: stats?.toolCalls ?? 0,
      inputTokens: stats?.inputTokens ?? 0,
      outputTokens: stats?.outputTokens ?? 0,
      llmMs: stats?.llmMs ?? 0,
      toolMs: stats?.toolMs ?? 0,
      durationMs: stats?.durationMs ?? 0,
    };
  });

  /** Current live status of the session. */
  readonly liveStatus = computed<DswSessionStatus>(() => {
    const stats = this.stats();
    return deriveLiveStatus(
      {
        turns: stats?.turns ?? 0,
        turnsCompleted: stats?.turnsCompleted ?? 0,
        steps: stats?.steps ?? 0,
        stepsCompleted: stats?.stepsCompleted ?? 0,
      },
      this.running(),
    );
  });

  constructor() {
    effect(() => {
      if (!this.visible() && this.open()) this.open.set(false);
    });

    effect(() => {
      this.activitySections.set(
        projectSessionActivitySections(
          this.contributions.sessionActivities(),
          this.sessionId() ?? undefined,
        ),
      );
    });

    effect((onCleanup) => {
      const sessionId = this.sessionId();
      if (!sessionId) {
        this.resetData(null);
        this.connection.set(undefined);
        return;
      }
      this.resetData(sessionId);
      void this.loadSession(sessionId);
      const stream = new ReconnectingSseStream({
        open: ({ cursor, signal }) =>
          this.api.openSessionStream(sessionId, cursor, signal),
        onFrame: (frame) => this.ingest(frame, sessionId),
        onError: (error) => {
          const mapped = asError(error);
          this.log.error("Session panel stream failed", mapped);
          this.error.set(mapped.message);
        },
        onStateChange: (state) => {
          this.connection.set(state);
          if (state === "connected") this.loading.set(false);
        },
      });
      stream.start();
      onCleanup(() => stream.stop());
    });
  }

  /** Opens or closes the panel. */
  toggle(): void {
    this.open.update((value) => !value);
  }

  /** Closes the panel and returns focus to the toggle. */
  close(): void {
    this.open.set(false);
    this.toggleButton()?.nativeElement.focus();
  }

  /** Handles Escape while the panel is open. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && this.open()) {
      event.preventDefault();
      this.close();
    }
  }

  /** Translation key for a live status. */
  statusLabelKey(status: DswSessionStatus): string {
    return `harness.sessionPanel.status.${status}`;
  }

  /** Fallback label for a live status. */
  statusLabelFallback(status: DswSessionStatus): string {
    switch (status) {
      case "running":
        return "Running";
      case "done":
        return "Idle";
      case "error":
        return "Error";
      default:
        return "Idle";
    }
  }

  /** Formats a millisecond duration for the template. */
  formatMs(ms: number): string {
    return formatDuration(ms);
  }

  private ingest(frame: SseFrame, sessionId: string): void {
    if (frame.channel !== "session/event") return;
    const event = this.normalizeEvent(frame.data);
    if (!event) return;
    if (event.sessionId && event.sessionId !== sessionId) return;
    if (this.seen.has(event.seq)) return;
    if (!this.fold) this.fold = new SessionStatsFold(sessionId);
    const revision = this.fold.logRevision;
    if (event.seq < revision) return;
    if (event.seq !== revision) {
      void this.reload(sessionId);
      return;
    }
    this.fold.apply(toSessionEvent(event, sessionId));
    this.seen.add(event.seq);
    this.eventList.push(event);
    this.scheduleFlush();
  }

  private normalizeEvent(
    data: Record<string, any> | undefined,
  ): HarnessTrajectoryEvent | null {
    const record =
      data && typeof data === "object"
        ? typeof data["seq"] === "number" && typeof data["type"] === "string"
          ? data
          : (data["event"] as Record<string, any> | undefined)
        : undefined;
    if (!record || typeof record !== "object") return null;
    if (typeof record["seq"] !== "number" || typeof record["type"] !== "string") {
      return null;
    }
    return {
      id: typeof record["id"] === "string" ? record["id"] : undefined,
      sessionId:
        typeof record["sessionId"] === "string" ? record["sessionId"] : undefined,
      seq: record["seq"],
      type: record["type"],
      payload:
        record["payload"] && typeof record["payload"] === "object"
          ? (record["payload"] as Record<string, any>)
          : {},
      ts: typeof record["ts"] === "number" ? record["ts"] : 0,
    };
  }

  private async reload(sessionId: string): Promise<void> {
    if (this.reloadToken === sessionId) return;
    this.reloadToken = sessionId;
    try {
      const records = await this.api.history(sessionId);
      if (this.sessionId() !== sessionId) return;
      this.applyFullHistory(sessionId, records);
    } catch (error) {
      const mapped = asError(error);
      this.log.error(`Failed to load history for session "${sessionId}"`, mapped);
      this.error.set(mapped.message);
    } finally {
      if (this.reloadToken === sessionId) this.reloadToken = null;
    }
  }

  private applyFullHistory(
    sessionId: string,
    records: readonly HarnessSessionEvent[],
  ): void {
    const ordered = records
      .map((record) =>
        this.normalizeEvent(record as unknown as Record<string, any>),
      )
      .filter((record): record is HarnessTrajectoryEvent => record !== null)
      .sort((left, right) => left.seq - right.seq);
    this.eventList = ordered;
    this.seen = new Set(ordered.map((record) => record.seq));
    this.fold = new SessionStatsFold(sessionId);
    for (const record of ordered) {
      if (record.seq !== this.fold.logRevision) break;
      this.fold.apply(toSessionEvent(record, sessionId));
    }
    this.scheduleFlush();
  }

  /**
   * @description Loads the persisted session row for session-scoped settings.
   * @summary Applies the loaded row only when `sessionId` still matches the
   * current input, ignoring stale responses. Failures degrade to no settings
   * and are logged at debug level with only the error status (never the raw
   * error message or session payload) so a missing session row never breaks the
   * live event stream.
   * @param {string} sessionId - the session whose row should be loaded.
   * @returns {Promise<void>} resolves when the load settles.
   * @method
   */
  private async loadSession(sessionId: string): Promise<void> {
    try {
      const session = await this.api.getSession(sessionId);
      if (this.sessionId() === sessionId) this.session.set(session);
    } catch (error) {
      const status = (error as { status?: unknown } | null)?.status;
      this.log.debug(
        `Session settings unavailable for "${sessionId}"${typeof status === "number" ? ` (status ${status})` : ""}.`,
      );
    }
  }

  private resetData(sessionId: string | null): void {
    this.session.set(null);
    this.eventList = [];
    this.seen = new Set();
    this.fold = sessionId ? new SessionStatsFold(sessionId) : null;
    this.reloadToken = null;
    this.events.set([]);
    this.stats.set(null);
    this.error.set(null);
    this.loading.set(Boolean(sessionId));
  }

  private scheduleFlush(): void {
    if (this.flushPending) return;
    this.flushPending = true;
    queueMicrotask(() => {
      this.flushPending = false;
      this.events.set(this.eventList.slice());
      this.stats.set(this.fold?.snapshot() ?? null);
      this.loading.set(false);
    });
  }
}
