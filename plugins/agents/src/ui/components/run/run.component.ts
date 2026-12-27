/**
 * @module harness-agents/ui/components/run
 * @description The team-run screen: run a team in a workspace, follow its agents and conversations, and see waiting approvals.
 * @summary Started from `/studio/team-run?team=<id>` (or by `?hierarchy=`), the team of the address is chosen, its
 * main agent is the orchestrator, and the workspace it works in is asked for and sent. The screen draws one title
 * line, the request card (main agent, workspace, request, state with tokens and the buttons), the alerts under it,
 * the waiting approvals, and after the first run the agents on the left and the conversation of the chosen one on
 * the right. A wide start asks for the PIN or the configured credential first. The run is followed through
 * `HARNESS_PAGE_UPDATES`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import { NgStyle } from "@angular/common";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { AGENTIC_RUN_UPDATES, UPDATES_LIMITS } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import {
  DcfHarnessApprovalService,
  HARNESS_PAGE_UPDATES,
  harnessErrorMessage,
  isRefusedRead,
} from "@decaf-ts/harness-core/ui/common";
import type {
  AgenticRunEventFrame,
  AgenticRunStatus,
  AgenticRunUsage,
  AgenticRunView,
  AgenticSessionMeta,
  WorkspaceApprovalRequest,
  WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessApprovalQuestionComponent, DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { initialsOf } from "../../helpers/values";
import {
  agenticStatusKey,
  buildDelegationTree,
  entryFromFrame,
  entryFromSessionEvent,
  flattenDelegations,
  type AgenticFlatDelegation,
  type AgenticTranscriptEntry,
} from "../../helpers/run";
import { AGENTS_TRANSPORT, type AgentsTransport } from "../../transport/agents.transport";
import { DcfHarnessAgentsRunConversationComponent } from "./conversation.component";
import { harnessRunTheme, type IHarnessRunTheme } from "./theme";

type StreamState = "idle" | "connecting" | "live" | "closed" | "error";

const ZERO_USAGE: AgenticRunUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

/**
 * @description Team-run screen (`ngx-decaf-harness-agents-run`)
 * @summary Chooses the team of the address (or an orchestrator), asks the workspace it works in, starts and stops
 * the run, follows its tree through `HARNESS_PAGE_UPDATES`, and draws the waiting approvals with a link to the
 * conversation. A start wider than the default asks for the approval PIN or credential first.
 * @class DcfHarnessAgentsRunComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-run",
  standalone: true,
  imports: [
    NgStyle,
    DcfAlertComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfCardTitleComponent,
    DcfHarnessAgentsRunConversationComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./run.component.html",
  styleUrl: "./run.component.scss",
})
export class DcfHarnessAgentsRunComponent implements OnInit, OnDestroy {
  /** Theme slots of the team-run screen. */
  readonly theme: IHarnessRunTheme = harnessRunTheme;
  /** The library card draws its body without an inset where the rows have their own. */
  readonly cardTheme = { bodyWrap: (): string => "", bodyContent: "" };
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly transport = inject<AgentsTransport>(AGENTS_TRANSPORT);
  private readonly updates = inject(HARNESS_PAGE_UPDATES);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  /** The shared approval question flow: the PIN once, the credential for the page. */
  protected readonly approval = inject(DcfHarnessApprovalService).owner();
  /** Stable id prefix of this component. */
  readonly uid = `harness-agents-run-${generateRandomValue()}`;
  private stopLive: (() => void) | undefined;
  private followedRunId: string | undefined;
  /** Address of the Agents section, for the back action. */
  readonly backHref = "/settings/agents";

  /** Run id bound for deep links (`/studio/team-run/:runId`). */
  readonly runId = input<string | undefined>(undefined);
  /** Conversation id (query `?session=`) to open first. */
  readonly session = input<string | undefined>(undefined);
  /** Team id bound by the address query (`?team=`). */
  readonly team = input<string | undefined>(undefined);
  /** Team id given as an input (older `hierarchy` name, kept for the stories). */
  readonly hierarchy = input<string | undefined>(undefined);

  /** The agents the run may start from. */
  readonly agents = signal<AgentProfileView[]>([]);
  /** The teams of the address, once read. */
  readonly teamId = signal<string | undefined>(undefined);
  /** Name of the team of the address or of the run. */
  readonly teamName = signal<string | undefined>(undefined);
  /** The workspaces a run may work in. */
  readonly workspaces = signal<WorkspaceView[]>([]);
  /** Workspace the run works in. */
  readonly workspaceId = signal("");
  /** Tool calls of the run's conversations waiting for a human. */
  readonly approvals = signal<WorkspaceApprovalRequest[]>([]);

  readonly orchestratorId = signal("");
  readonly request = signal("");
  readonly run = signal<AgenticRunView | undefined>(undefined);
  readonly selectedSessionId = signal<string | undefined>(undefined);
  readonly conversations = signal<Record<string, AgenticTranscriptEntry[]>>({});
  readonly childStatus = signal<Record<string, string>>({});
  readonly loadingAgents = signal(false);
  readonly starting = signal(false);
  readonly canceling = signal(false);
  readonly loadingConversation = signal(false);
  readonly error = signal<string | undefined>(undefined);
  readonly warning = signal<string | undefined>(undefined);
  readonly streamState = signal<StreamState>("idle");

  readonly status = computed<AgenticRunStatus | "idle">(() => this.run()?.status ?? "idle");
  readonly isRunning = computed(() => this.status() === "running");
  readonly busy = computed(() => this.loadingAgents() || this.starting() || this.isRunning());
  readonly usage = computed(() => this.run()?.usage ?? ZERO_USAGE);
  readonly displayError = computed(() => this.error() ?? this.run()?.error ?? undefined);
  readonly teamLocked = computed(() => !!this.teamId());
  readonly hierarchyName = computed(() => this.run()?.hierarchyName ?? this.teamName());
  readonly canRun = computed(
    () =>
      this.orchestratorId().length > 0 &&
      this.request().trim().length > 0 &&
      !this.isRunning() &&
      !this.starting()
  );
  readonly delegationRows = computed(() => flattenDelegations(buildDelegationTree(this.run()?.sessions ?? [])));
  readonly selectedSession = computed(() => {
    const id = this.selectedSessionId();
    return this.run()?.sessions.find((session) => session.sessionId === id);
  });
  readonly transcript = computed(() => this.conversations()[this.selectedSessionId() ?? ""] ?? []);
  readonly statusKey = computed(() => agenticStatusKey(this.status()));
  /** The stream is mentioned only when it fails during a run. */
  readonly streamLost = computed(() => !!this.run() && this.status() === "running" && this.streamState() === "error");

  ngOnInit(): void {
    const inputTeam = this.team() ?? this.hierarchy();
    if (inputTeam) this.selectTeam(inputTeam);
    const inputRun = this.runId();
    if (inputRun) this.followRun(inputRun);
    const query = this.route?.snapshot?.queryParamMap;
    const snapshotTeam = query?.get("team") ?? query?.get("hierarchy");
    if (snapshotTeam) this.selectTeam(snapshotTeam);
    const snapshotRun = this.route?.snapshot?.paramMap?.get("runId") ?? query?.get("runId");
    if (snapshotRun) this.followRun(snapshotRun);
    this.route?.paramMap?.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const runId = params.get("runId");
      if (runId) this.followRun(runId);
    });
    this.route?.queryParamMap?.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const teamId = params.get("team") ?? params.get("hierarchy");
      if (teamId) this.selectTeam(teamId);
    });
    void this.loadAgents();
    void this.loadWorkspaces();
  }

  /** Selects the team of the address, when it changed, and reads its root and name. */
  private selectTeam(teamId: string): void {
    if (teamId === this.teamId()) return;
    this.teamId.set(teamId);
    void this.loadTeam(teamId);
  }

  /** Follows a run by its id, when it is not the one already followed. */
  private followRun(runId: string): void {
    if (!runId || runId === this.followedRunId) return;
    this.followedRunId = runId;
    this.streamState.set("connecting");
    this.beginStream(runId);
  }

  ngOnDestroy(): void {
    this.stopStream();
    this.approval.release();
  }

  /** Stable id of a control of this screen. */
  fieldId(key: string): string {
    return `${this.uid}-${key}`;
  }

  /** Value of a library field event or bare value, as text. */
  valueOf(value: unknown): string {
    const raw =
      value && typeof value === "object" && "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /** Select options of the orchestrator: every agent profile. */
  agentOptions(): Array<{ value: string; text: string }> {
    return this.agents().map((agent) => ({ value: agent.id, text: agent.name }));
  }

  /** Select options of the workspace: its title and path. */
  workspaceOptions(): Array<{ value: string; text: string }> {
    return this.workspaces().map((workspace) => ({
      value: workspace.workspaceId,
      text: workspace.title || workspace.path || workspace.workspaceId,
    }));
  }

  /** Number in the language of the page: `12.400` in Portuguese. */
  number(value: number): string {
    return new Intl.NumberFormat(this.translate?.getCurrentLang() || undefined).format(value ?? 0);
  }

  /** Initials of an agent name, for the avatar of a row. */
  initials(name: string): string {
    return initialsOf(name);
  }

  /** State of a row of the agents: a waiting approval, the child status or the state of the run. */
  agentState(row: AgenticFlatDelegation): string {
    if (this.approvals().some((approval) => approval.sessionId === row.sessionId)) return "waiting";
    const recorded = this.childStatus()[row.sessionId];
    if (recorded) return recorded;
    if (row.level === 0) return this.status();
    return this.isRunning() ? "running" : this.status();
  }

  /** Translation key of a row state. */
  agentStatusKey(state: string): string {
    return agenticStatusKey(state);
  }

  /** Starts the run of the chosen team or orchestrator in the workspace chosen. */
  start(): void {
    if (!this.canRun()) return;
    const rootAgentId = this.orchestratorId();
    const prompt = this.request().trim();
    const teamId = this.teamId();
    const workspaceId = this.workspaceId();
    this.error.set(undefined);
    this.warning.set(undefined);
    this.run.set(undefined);
    this.approvals.set([]);
    this.conversations.set({});
    this.childStatus.set({});
    this.selectedSessionId.set(undefined);
    this.streamState.set("connecting");
    this.starting.set(true);
    void this.transport
      .startRun(
        {
          rootAgentId,
          prompt,
          ...(teamId ? { hierarchyId: teamId } : {}),
          ...(workspaceId ? { workspaceId } : {}),
        },
        this.approval.headers()
      )
      .then((view) => {
        this.starting.set(false);
        this.ingestRun(view);
        this.selectedSessionId.set(view.rootSessionId);
        this.followedRunId = view.runId;
        this.writeRunAddress(view);
        this.beginStream(view.runId);
      })
      .catch(async (failure: unknown) => {
        this.starting.set(false);
        if (await this.approval.request(failure, () => this.transport.approvalAccess(), () => this.start())) return;
        this.streamState.set("error");
        this.error.set(this.reasonOf(failure));
      });
  }

  /** Stops the running run. */
  stop(): void {
    const run = this.run();
    if (!run || run.status !== "running" || this.canceling()) return;
    this.canceling.set(true);
    void this.transport
      .cancelRun(run.runId, "cancelled from the team-run screen")
      .then(() => {
        this.canceling.set(false);
        this.run.update((current) => (current ? { ...current, status: "cancelled" } : current));
      })
      .catch((failure: unknown) => {
        this.canceling.set(false);
        this.error.set(this.reasonOf(failure));
      });
  }

  /** Shows the conversation of a place of the run. */
  selectSession(sessionId: string): void {
    if (!sessionId) return;
    this.selectedSessionId.set(sessionId);
    if ((this.conversations()[sessionId] ?? []).length === 0) void this.loadConversation(sessionId);
  }

  /** Puts the run in the address, so a reload follows the same run. */
  private writeRunAddress(view: AgenticRunView): void {
    if (!this.router || !this.route?.snapshot?.routeConfig) return;
    const teamId = this.teamId() ?? view.hierarchyId;
    void this.router
      .navigate(["/studio/team-run", view.runId], {
        queryParams: teamId ? { team: teamId } : {},
        replaceUrl: true,
      })
      .catch(() => undefined);
  }

  private reasonOf(error: unknown): string {
    return harnessErrorMessage(error).replace(/^(?:\[[^\]]*\]\s*)+/, "");
  }

  private async loadTeam(teamId: string): Promise<void> {
    try {
      const team = await this.transport.hierarchy(teamId);
      this.teamName.set(team.name);
      this.orchestratorId.set(team.rootAgentId);
    } catch (error: unknown) {
      this.teamName.set(undefined);
      if (this.teamId() === teamId) this.teamId.set(undefined);
      this.error.set(this.reasonOf(error));
    }
  }

  private async loadAgents(): Promise<void> {
    this.loadingAgents.set(true);
    try {
      const agents = await this.transport.list();
      this.agents.set(agents);
      if (!this.orchestratorId() && agents.length) this.orchestratorId.set(agents[0].id);
    } catch (error: unknown) {
      this.error.set(this.reasonOf(error));
    } finally {
      this.loadingAgents.set(false);
    }
  }

  private async loadWorkspaces(): Promise<void> {
    try {
      const workspaces = await this.transport.workspaces();
      this.workspaces.set(workspaces);
      if (!this.workspaceId() && workspaces.length) this.workspaceId.set(workspaces[0].workspaceId);
    } catch {
      this.workspaces.set([]);
    }
  }

  private approvalRead: Promise<void> | undefined;
  private approvalAgain = false;

  /** Reads the tool calls waiting for a human; one read at a time, reading again when a frame arrived meanwhile. */
  private refreshApprovals(): void {
    const sessionId = this.run()?.rootSessionId;
    if (!sessionId) {
      this.approvals.set([]);
      return;
    }
    if (this.approvalRead) {
      this.approvalAgain = true;
      return;
    }
    this.approvalRead = this.transport
      .sessionApprovals(sessionId)
      .then((list) => this.approvals.set(Array.isArray(list) ? list : []))
      .catch((error: unknown) => {
        if (isRefusedRead(error)) this.approvals.set([]);
      })
      .finally(() => {
        this.approvalRead = undefined;
        if (this.approvalAgain) {
          this.approvalAgain = false;
          this.refreshApprovals();
        }
      });
  }

  private ingestRun(view: AgenticRunView): void {
    this.run.set(view);
    if (view.hierarchyName) this.teamName.set(view.hierarchyName);
    if (!this.selectedSessionId()) {
      this.selectedSessionId.set(this.session() ?? view.rootSessionId);
    }
    if (view.error) this.error.set(view.error);
    if (view.status !== "running") this.streamState.set("closed");
    this.refreshApprovals();
  }

  /** The address of the conversation where a waiting approval is answered. */
  protected approvalLink(
    approval: WorkspaceApprovalRequest
  ): { commands: string[]; queryParams: Record<string, string> } | null {
    const workspaceId = this.workspaceId();
    const sessionId = approval.sessionId || this.run()?.rootSessionId;
    if (!workspaceId || !sessionId) return null;
    return { commands: ["/workspace", workspaceId], queryParams: { sessionId } };
  }

  /**
   * Follow an agentic run through the updates entry.
   * @summary At each `changed()` reads the run, then the events of each conversation of it, then the frames that
   * waited while the read was owed; entries are deduplicated by conversation and `seq`. A failed read keeps what
   * arrives waiting and tries again; a refusal shows its reason and ends the follow. It stops at a final status.
   * @param {string} runId - the run id to follow.
   */
  private beginStream(runId: string): void {
    this.stopStream();
    let closed = false;
    let reading = false;
    let again = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay: number = UPDATES_LIMITS.retryMinMs;
    let waiting: AgenticRunEventFrame[] = [];
    let stopObserving: () => void = () => undefined;

    const close = (): void => {
      if (closed) return;
      closed = true;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      waiting = [];
      stopObserving();
    };
    this.stopLive = close;

    const apply = (frame: AgenticRunEventFrame): void => {
      if (closed) return;
      this.applyRunFrame(frame);
    };

    const finishIfTerminal = (): void => {
      if (closed) return;
      const status = this.run()?.status;
      if (status && status !== "running") close();
    };

    const readOnce = async (): Promise<void> => {
      this.loadingConversation.set(true);
      const view = await this.transport.run(runId);
      if (closed) return;
      this.ingestRun(view);
      if (!view.error) this.error.set(undefined);
      if (view.status === "running") this.streamState.set("live");
      const sessions = new Set<string>();
      for (const session of view.sessions ?? []) sessions.add(session.sessionId);
      for (const session of this.run()?.sessions ?? []) sessions.add(session.sessionId);
      for (const sessionId of sessions) {
        const events = await this.transport.sessionEvents(sessionId);
        if (closed) return;
        for (const event of events ?? []) {
          const entry = entryFromSessionEvent(event);
          if (entry) this.appendEntry(event.sessionId ?? sessionId, entry);
        }
      }
      this.loadingConversation.set(false);
    };

    const runRead = async (): Promise<void> => {
      reading = true;
      while (!closed) {
        again = false;
        try {
          await readOnce();
        } catch (error: unknown) {
          if (closed) return;
          this.loadingConversation.set(false);
          this.streamState.set("error");
          this.error.set(this.reasonOf(error));
          if (isRefusedRead(error)) {
            this.approvals.set([]);
            reading = false;
            close();
            return;
          }
          retryTimer = setTimeout(() => {
            retryTimer = undefined;
            if (!closed) void runRead();
          }, retryDelay);
          retryDelay = Math.min(UPDATES_LIMITS.retryMaxMs, retryDelay * 2);
          return;
        }
        if (closed) return;
        retryDelay = UPDATES_LIMITS.retryMinMs;
        const pending = waiting;
        waiting = [];
        for (const frame of pending) {
          apply(frame);
          if (closed) return;
        }
        const status = this.run()?.status;
        if (status && status !== "running") {
          reading = false;
          close();
          return;
        }
        if (!again) {
          reading = false;
          return;
        }
      }
    };

    const requestRead = (): void => {
      if (closed) return;
      if (reading) {
        again = true;
        return;
      }
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      void runRead();
    };

    stopObserving = this.updates.observe(AGENTIC_RUN_UPDATES, runId, (piece) => {
      if (closed) return;
      if (piece === undefined) {
        requestRead();
        return;
      }
      const frame = piece as AgenticRunEventFrame;
      if (reading) {
        waiting.push(frame);
        return;
      }
      apply(frame);
      finishIfTerminal();
    });
    requestRead();
  }

  private applyRunFrame(frame: AgenticRunEventFrame): void {
    if (this.streamState() === "connecting" || this.streamState() === "idle") this.streamState.set("live");
    this.refreshApprovals();
    switch (frame.type) {
      case "agentic/run-start": {
        this.run.update((current) => (current ? { ...current, status: "running" } : current));
        return;
      }
      case "agentic/delegate": {
        this.mergeChild(frame);
        this.appendFrameEntry(frame);
        return;
      }
      case "agentic/child-end": {
        const childSessionId = this.stringValue(frame.payload["childSessionId"]);
        const status = this.stringValue(frame.payload["status"]) ?? "done";
        if (childSessionId) this.markChild(childSessionId, status);
        this.appendFrameEntry(frame);
        return;
      }
      case "agentic/run-end": {
        this.completeRun(frame.payload);
        this.appendFrameEntry(frame);
        return;
      }
      case "agentic/cancel": {
        this.run.update((current) => (current ? { ...current, status: "cancelled" } : current));
        return;
      }
      case "agentic/error": {
        const message =
          this.stringValue(frame.payload["message"]) ??
          this.stringValue(frame.payload["error"]) ??
          "Agentic run failed";
        this.error.set(message);
        this.streamState.set("error");
        return;
      }
      case "agentic/warning": {
        const message = this.stringValue(frame.payload["message"]);
        if (message) this.warning.set(message);
        return;
      }
      case "agentic/session": {
        this.mergeSessionFrame(frame);
        return;
      }
      default: {
        this.appendFrameEntry(frame);
      }
    }
  }

  private appendFrameEntry(frame: AgenticRunEventFrame): void {
    if (!frame.sessionId) return;
    const entry = entryFromFrame(frame);
    if (entry) this.appendEntry(frame.sessionId, entry);
  }

  private appendEntry(sessionId: string, entry: AgenticTranscriptEntry): void {
    this.conversations.update((conversations) => {
      const existing = conversations[sessionId] ?? [];
      if (existing.some((candidate) => candidate.id === entry.id)) return conversations;
      return { ...conversations, [sessionId]: [...existing, entry] };
    });
  }

  private mergeChild(frame: AgenticRunEventFrame): void {
    const childSessionId = this.stringValue(frame.payload["childSessionId"]) ?? frame.sessionId;
    if (!childSessionId) return;
    const child: AgenticSessionMeta = {
      sessionId: childSessionId,
      parentSessionId: this.stringValue(frame.payload["parentSessionId"]) ?? frame.sessionId,
      agentId: this.stringValue(frame.payload["agentId"]) ?? frame.agentId,
      label: this.stringValue(frame.payload["label"]) ?? childSessionId,
      depth: this.numberValue(frame.payload["depth"]) ?? frame.depth + 1,
    };
    this.run.update((current) =>
      current
        ? {
            ...current,
            sessions: [
              ...current.sessions.filter((session) => session.sessionId !== child.sessionId),
              child,
            ].sort((a, b) => a.depth - b.depth),
          }
        : current
    );
    this.markChild(child.sessionId, "running");
  }

  private mergeSessionFrame(frame: AgenticRunEventFrame): void {
    const sessionId = this.stringValue(frame.payload["sessionId"]) ?? frame.sessionId;
    if (!sessionId) return;
    this.run.update((current) =>
      current
        ? {
            ...current,
            sessions: current.sessions.some((session) => session.sessionId === sessionId)
              ? current.sessions
              : [
                  ...current.sessions,
                  {
                    sessionId,
                    parentSessionId: this.stringValue(frame.payload["parentSessionId"]) ?? null,
                    agentId: this.stringValue(frame.payload["agentId"]) ?? frame.agentId,
                    label: this.stringValue(frame.payload["label"]) ?? sessionId,
                    depth: this.numberValue(frame.payload["depth"]) ?? frame.depth,
                  },
                ],
          }
        : current
    );
  }

  private markChild(sessionId: string, status: string): void {
    this.childStatus.update((map) => ({ ...map, [sessionId]: status }));
  }

  private completeRun(payload: Record<string, unknown>): void {
    this.run.update((current) => {
      if (!current) return current;
      const sessions = Array.isArray(payload["sessions"])
        ? (payload["sessions"] as AgenticSessionMeta[])
        : current.sessions;
      return {
        ...current,
        status: (this.stringValue(payload["status"]) as AgenticRunStatus) ?? "done",
        usage: (payload["usage"] as AgenticRunUsage | undefined) ?? current.usage,
        sessions,
        budgetExceeded:
          typeof payload["budgetExceeded"] === "boolean" ? payload["budgetExceeded"] : current.budgetExceeded,
        error: this.stringValue(payload["error"]) ?? current.error,
        updatedAt: this.numberValue(payload["finishedAt"]) ?? Date.now(),
      };
    });
    this.streamState.set("closed");
    this.refreshApprovals();
  }

  private stopStream(): void {
    this.stopLive?.();
    this.stopLive = undefined;
  }

  private loadConversation(sessionId: string): void {
    this.loadingConversation.set(true);
    void this.transport
      .sessionEvents(sessionId)
      .then((events) => {
        this.loadingConversation.set(false);
        for (const event of events) {
          const entry = entryFromSessionEvent(event);
          if (entry) this.appendEntry(sessionId, entry);
        }
      })
      .catch(() => this.loadingConversation.set(false));
  }

  private stringValue(value: unknown): string | undefined {
    return typeof value === "string" && value.length > 0 ? value : undefined;
  }

  private numberValue(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  }
}
