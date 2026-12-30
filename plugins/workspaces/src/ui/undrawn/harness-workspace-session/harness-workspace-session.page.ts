import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import type { AgenticSessionEvent, ProjectView, SessionSummary, WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import type { HarnessCostRow } from "@decaf-ts/harness-core/ui/common";
import { summarizeCostRows } from "@decaf-ts/harness-core/ui/common";
import { RunGraphMini } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { projectWorkspaceSession } from "../../helpers/workspace-session-model";
import type { IHarnessWorkspaceSessionTheme } from "./theme";
import { harnessWorkspaceSessionTheme } from "./theme";

type InspectorTab = "graph" | "files" | "usage" | "checks";

/**
 * @description Workspace session surface (`ngx-decaf-harness-workspace-session`).
 * @summary The `/workspaces/:workspaceId` detail: a workspace header, the
 * workspace's sessions, the selected session rendered as a read-only transcript
 * (text, reasoning, tool cards, and inline diffs), and a right inspector with
 * Run graph / Files / Usage / Checks tabs. Everything is read from the durable
 * session log (`GET /sessions/:id/events`) and the cost ledger
 * (`GET /ai/cost`); nothing is fabricated — a section with no recorded data
 * renders an explicit empty state.
 *
 * Data-testids (`workspace-session-page`, `workspace-session`, `workspace-session-tab-*`,
 * `workspace-session-changed`, `workspace-session-check`) are the verification
 * contract.
 * @class HarnessWorkspaceSessionPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-session",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    RouterLink,
    DcfTranslatePipe,
    RunGraphMini,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./harness-workspace-session.page.html",
  styleUrl: "./harness-workspace-session.page.scss",
})
export class HarnessWorkspaceSessionPage {
  /** Theme slots of the workspace session page. */
  readonly theme: IHarnessWorkspaceSessionTheme = harnessWorkspaceSessionTheme;
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);

  /** Workspace id from the `:workspaceId` route param (component input binding). */
  readonly workspaceId = input<string | null>(null);

  readonly workspaces = signal<WorkspaceView[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly active = computed<WorkspaceView | null>(
    () =>
      this.workspaces().find(
        (workspace) => workspace.workspaceId === this.workspaceId()
      ) ?? null
  );

  readonly projects = signal<ProjectView[]>([]);
  readonly sessions = signal<SessionSummary[]>([]);
  readonly sessionsError = signal<string | null>(null);
  readonly activeSessionId = signal<string | null>(null);
  readonly selectedSession = computed<SessionSummary | null>(
    () =>
      this.sessions().find(
        (session) => session.sessionId === this.activeSessionId()
      ) ?? null
  );

  readonly events = signal<AgenticSessionEvent[]>([]);
  readonly transcriptLoading = signal(false);
  readonly transcriptError = signal<string | null>(null);
  readonly projection = computed(() => projectWorkspaceSession(this.events()));

  readonly tab = signal<InspectorTab>("graph");
  readonly tabs: readonly { id: InspectorTab }[] = [
    { id: "graph" },
    { id: "files" },
    { id: "usage" },
    { id: "checks" },
  ];

  readonly costRows = signal<HarnessCostRow[]>([]);
  readonly costLoading = signal(false);
  readonly costError = signal<string | null>(null);
  readonly costTotals = computed(() => summarizeCostRows(this.costRows()));
  readonly tokenTotals = computed(() => {
    let input = 0;
    let output = 0;
    let reasoning = 0;
    for (const row of this.costRows()) {
      input += row.inputTokens ?? 0;
      output += row.outputTokens ?? 0;
      reasoning += row.reasoningTokens ?? 0;
    }
    return { input, output, reasoning };
  });
  private readonly maxTokens = computed(() => {
    const totals = this.tokenTotals();
    return Math.max(totals.input, totals.output, totals.reasoning, 1);
  });

  readonly projectId = computed(() => this.projects()[0]?.id ?? null);

  private resolvedFor: string | null = null;

  constructor() {
    this.loadWorkspaces();
    effect(() => {
      const id = this.workspaceId();
      const workspaces = this.workspaces();
      if (!id || !workspaces.length) return;
      const workspace = workspaces.find((item) => item.workspaceId === id);
      if (!workspace || this.resolvedFor === id) return;
      untracked(() => {
        this.resolvedFor = id;
        this.hydrate(workspace);
      });
    });
  }

  formatTime(ts: number): string {
    if (!Number.isFinite(ts)) return "";
    return new Date(ts).toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  tokenWidth(value: number): number {
    const max = this.maxTokens();
    if (!max || value <= 0) return 0;
    return Math.min(100, Math.round((value / max) * 100));
  }

  /**
   * @description Maps a percentage width to the precompiled 5% theme bucket.
   * @param {number} percent - Percentage width in the 0-100 range.
   * @return {number} Bucket index in the 0-20 range for `theme.barWidth`.
   */
  barStep(percent: number): number {
    return Math.max(0, Math.min(20, Math.round(percent / 5)));
  }

  private loadWorkspaces(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .workspaces()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workspaces) => {
          this.workspaces.set(workspaces);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  private hydrate(workspace: WorkspaceView): void {
    this.projects.set([]);
    this.sessions.set([]);
    this.sessionsError.set(null);
    this.activeSessionId.set(null);
    this.events.set([]);
    this.transcriptError.set(null);
    this.costRows.set([]);
    this.costError.set(null);
    this.loadProjects(workspace.workspaceId);
    this.loadSessions(workspace);
  }

  private loadProjects(workspaceId: string): void {
    this.api
      .workspaceProjects(workspaceId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (projects) => this.projects.set(projects),
        error: () => this.projects.set([]),
      });
  }

  private loadSessions(workspace: WorkspaceView): void {
    const ids = workspace.sessionIds ?? [];
    if (!ids.length) {
      this.sessions.set([]);
      return;
    }
    const resolve = (list: SessionSummary[]): void => {
      const byId = new Map(list.map((session) => [session.sessionId, session]));
      const ordered = ids.map(
        (id) =>
          byId.get(id) ?? {
            sessionId: id,
            title: id,
            createdAt: 0,
            updatedAt: 0,
          }
      );
      this.sessions.set(ordered);
      const first = ordered[0];
      if (first) this.selectSession(first.sessionId);
    };
    this.api
      .sessions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: resolve,
        error: () => {
          this.sessionsError.set(null);
          resolve([]);
        },
      });
  }

  selectSession(sessionId: string): void {
    this.activeSessionId.set(sessionId);
    this.loadEvents(sessionId);
    this.loadCost(sessionId);
  }

  private loadEvents(sessionId: string): void {
    this.events.set([]);
    this.transcriptLoading.set(true);
    this.transcriptError.set(null);
    this.api
      .sessionEvents(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (events) => {
          this.events.set(events);
          this.transcriptLoading.set(false);
        },
        error: (error: unknown) => {
          this.transcriptError.set(harnessErrorMessage(error));
          this.transcriptLoading.set(false);
        },
      });
  }

  private loadCost(sessionId: string): void {
    this.costRows.set([]);
    this.costError.set(null);
    this.costLoading.set(true);
    this.api
      .aiCostRows(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.costRows.set(rows);
          this.costLoading.set(false);
        },
        error: (error: unknown) => {
          this.costError.set(harnessErrorMessage(error));
          this.costLoading.set(false);
        },
      });
  }
}
