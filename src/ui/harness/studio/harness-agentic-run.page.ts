import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { NgStyle } from "@angular/common";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import {
  DcfButtonComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { firstValueFrom } from "rxjs";
import { AGENTIC_RUN_UPDATES, UPDATES_LIMITS } from "@decaf-ts/harness/shared";
import { HarnessUiApi } from "../api/harness-api.service";
import { harnessErrorMessage } from "../api/errors";
import { HARNESS_PAGE_UPDATES } from "../api/page-updates";
import type {
  AgentProfileView,
  AgenticRunEventFrame,
  AgenticRunStatus,
  AgenticRunUsage,
  AgenticRunView,
  AgenticSessionMeta,
} from "../api/types";
import {
  agenticStatusKey,
  buildDelegationTree,
  entryFromFrame,
  entryFromSessionEvent,
  flattenDelegations,
  type AgenticTranscriptEntry,
} from "./harness-agentic-model";
import type { IHarnessAgenticTheme } from "./theme";
import { harnessAgenticTheme } from "./theme";

let nextAgenticRunId = 0;

type StreamState = "idle" | "connecting" | "live" | "closed" | "error";

/** HTTP statuses of a read the server refused; reading again will not change the answer. */
const REFUSED_STATUSES = new Set([400, 401, 403, 404]);

/** Whether a read failure is a refusal that ends the follow. */
function isRefusedRead(error: unknown): boolean {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return typeof status === "number" && REFUSED_STATUSES.has(status);
}

const ZERO_USAGE: AgenticRunUsage = {
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
};

/**
 * @description Studio agentic "Team run" surface (`ngx-decaf-harness-agentic-run`).
 * @summary Lets the user choose an orchestrator agent, send a request, and watch
 * the run streamed from the P9-B SSE contract: the main-agent transcript, a
 * parent→child delegation tree, each child's conversation, run status/usage,
 * cancel, and explicit error states. It is contributed by the
 * `harness-studio-agents` plugin, so disabling that plugin removes the route.
 *
 * The `data-testid` selectors (`studio-agentic-page`, `agentic-orchestrator`,
 * `agentic-request`, `agentic-run`, `agentic-stop`, `agentic-status`,
 * `agentic-error`, `agentic-delegation-tree`, `agentic-delegation`,
 * `agentic-transcript`, `agentic-conversation`) are the P9-E e2e contract.
 *
 * @class HarnessAgenticRunPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agentic-run",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgStyle,
    RouterLink,
    DcfButtonComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./harness-agentic-run.page.html",
  styleUrl: "./harness-agentic-run.page.scss",
})
export class HarnessAgenticRunPage implements OnInit, OnDestroy {
  /** Theme slots of the team-run page. */
  readonly theme: IHarnessAgenticTheme = harnessAgenticTheme;
  private readonly api = inject(HarnessUiApi);
  private readonly updates = inject(HARNESS_PAGE_UPDATES);
  private readonly destroyRef = inject(DestroyRef);
  private readonly uid = `harness-agentic-run-${nextAgenticRunId++}`;
  private readonly transcriptEl =
    viewChild<ElementRef<HTMLElement>>("transcriptEl");
  private stopLive: (() => void) | undefined;

  /** Optional run id bound from `/studio/team-run/:runId` for deep links. */
  readonly runId = input<string | undefined>(undefined);

  /** Optional session id (query `?session=`) to open a specific conversation. */
  readonly session = input<string | undefined>(undefined);

  /**
   * Optional hierarchy id bound from `?hierarchy=` when launched from the
   * Studio hierarchy builder. When present the run resolves its children and
   * per-node instructions from that persisted tree, and the orchestrator is
   * preselected to the hierarchy root.
   */
  readonly hierarchy = input<string | undefined>(undefined);

  /** Display name of the hierarchy bound through the `?hierarchy=` query. */
  readonly hierarchyName = signal<string | undefined>(undefined);

  readonly agents = signal<AgentProfileView[]>([]);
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

  readonly status = computed<AgenticRunStatus | "idle">(
    () => this.run()?.status ?? "idle"
  );
  readonly isRunning = computed(() => this.status() === "running");
  readonly busy = computed(
    () => this.loadingAgents() || this.starting() || this.isRunning()
  );
  readonly usage = computed(() => this.run()?.usage ?? ZERO_USAGE);
  readonly displayError = computed(
    () => this.error() ?? this.run()?.error ?? undefined
  );
  readonly canRun = computed(
    () =>
      this.orchestratorId().length > 0 &&
      this.request().trim().length > 0 &&
      !this.isRunning() &&
      !this.starting()
  );
  readonly delegationRows = computed(() =>
    flattenDelegations(buildDelegationTree(this.run()?.sessions ?? []))
  );
  readonly selectedSession = computed(() => {
    const id = this.selectedSessionId();
    return this.run()?.sessions.find((session) => session.sessionId === id);
  });
  readonly transcript = computed(
    () => this.conversations()[this.selectedSessionId() ?? ""] ?? []
  );
  readonly statusKey = computed(() => agenticStatusKey(this.status()));
  readonly streamKey = computed(
    () => `harness.studio.agentic.stream.${this.streamState()}`
  );

  constructor() {
    effect(() => {
      const count = this.transcript().length;
      if (count === 0) return;
      const element = this.transcriptEl()?.nativeElement;
      if (!element) return;
      queueMicrotask(() => {
        element.scrollTop = element.scrollHeight;
      });
    });
  }

  ngOnInit(): void {
    this.loadAgents();
    const hierarchyId = this.hierarchy();
    if (hierarchyId) this.loadHierarchyContext(hierarchyId);
    const runId = this.runId();
    if (runId) this.openRun(runId);
  }

  private loadHierarchyContext(hierarchyId: string): void {
    this.api
      .hierarchy(hierarchyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.hierarchyName.set(hierarchy.name);
          this.orchestratorId.set(hierarchy.rootAgentId);
        },
        error: () => this.hierarchyName.set(undefined),
      });
  }

  private openRun(runId: string): void {
    this.streamState.set("connecting");
    this.beginStream(runId);
  }

  ngOnDestroy(): void {
    this.stopStream();
  }

  private loadAgents(): void {
    this.loadingAgents.set(true);
    this.api
      .agents()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (agents) => {
          this.agents.set(agents);
          this.loadingAgents.set(false);
          if (!this.orchestratorId() && agents.length) {
            this.orchestratorId.set(agents[0].id);
          }
        },
        error: (error: unknown) => {
          this.error.set(harnessErrorMessage(error));
          this.loadingAgents.set(false);
        },
      });
  }

  roleKey(entry: AgenticTranscriptEntry): string {
    return `harness.studio.agentic.role.${entry.role ?? "assistant"}`;
  }

  /**
   * @description Translation key for a child status marker.
   * @param {string} status - the child status recorded by the run.
   * @return {string} the translation key.
   */
  childStatusKey(status: string): string {
    return agenticStatusKey(status);
  }

  /**
   * @description Select options for the orchestrator picker.
   * @return {{ value: string; text: string }[]} one option per loaded agent profile.
   */
  agentOptions(): Array<{ value: string; text: string }> {
    return this.agents().map((agent) => ({
      value: agent.id,
      text: agent.name,
    }));
  }

  /**
   * @description Build a uid-derived control id.
   * @param {string} key - stable suffix naming the control.
   * @return {string} the unique control id.
   */
  fieldId(key: string): string {
    return `${this.uid}-${key}`;
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @return {string} the normalized string value.
   */
  valueOf(value: unknown): string {
    const raw =
      value &&
      typeof value === "object" &&
      "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  start(): void {
    if (!this.canRun()) return;
    const rootAgentId = this.orchestratorId();
    const prompt = this.request().trim();
    this.error.set(undefined);
    this.warning.set(undefined);
    this.run.set(undefined);
    this.conversations.set({});
    this.childStatus.set({});
    this.selectedSessionId.set(undefined);
    this.streamState.set("connecting");
    this.starting.set(true);
    const hierarchyId = this.hierarchy();
    this.api
      .startAgenticRun({
        rootAgentId,
        prompt,
        ...(hierarchyId ? { hierarchyId } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.starting.set(false);
          this.ingestRun(view);
          this.selectedSessionId.set(view.rootSessionId);
          this.beginStream(view.runId);
        },
        error: (error: unknown) => {
          this.starting.set(false);
          this.streamState.set("error");
          this.error.set(harnessErrorMessage(error));
        },
      });
  }

  stop(): void {
    const run = this.run();
    if (!run || run.status !== "running" || this.canceling()) return;
    this.canceling.set(true);
    this.api
      .cancelAgenticRun(run.runId, "cancelled from the Studio team-run surface")
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.canceling.set(false);
          this.run.update((current) =>
            current ? { ...current, status: "cancelled" } : current
          );
        },
        error: (error: unknown) => {
          this.canceling.set(false);
          this.error.set(harnessErrorMessage(error));
        },
      });
  }

  selectSession(sessionId: string): void {
    if (!sessionId) return;
    this.selectedSessionId.set(sessionId);
    if ((this.conversations()[sessionId] ?? []).length === 0) {
      this.loadConversation(sessionId);
    }
  }

  private ingestRun(view: AgenticRunView): void {
    this.run.set(view);
    if (!this.selectedSessionId()) {
      this.selectedSessionId.set(this.session() ?? view.rootSessionId);
    }
    if (view.error) this.error.set(view.error);
    if (view.status !== "running") {
      this.streamState.set("closed");
    }
  }

  /**
   * @description Follow an agentic run through the updates entry.
   * @summary At each `changed()` reads the run, then the events of each conversation of it
   * (`GET /sessions/:id/events`), then the frames that waited while the read was owed; entries
   * are deduplicated by conversation and `seq`, so an event that comes by the read and by a piece
   * is one line. A failed read keeps what arrives waiting and tries again; a refusal shows its
   * reason and ends the follow. It stops at a final status.
   * @param {string} runId - the run id to follow.
   * @return {void}
   * @method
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
      const view = await firstValueFrom(this.api.agenticRun(runId));
      if (closed) return;
      this.ingestRun(view);
      if (!view.error) this.error.set(undefined);
      if (view.status === "running") this.streamState.set("live");
      const sessions = new Set<string>();
      for (const session of view.sessions ?? []) sessions.add(session.sessionId);
      for (const session of this.run()?.sessions ?? []) {
        sessions.add(session.sessionId);
      }
      for (const sessionId of sessions) {
        const events = await firstValueFrom(this.api.sessionEvents(sessionId));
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
          this.error.set(harnessErrorMessage(error));
          if (isRefusedRead(error)) {
            reading = false;
            close();
            return;
          }
          // The read is still owed: the frames that arrive meanwhile wait for the retry.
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
    // The entry is silent about a refused item: the first read by its own route tells a refusal.
    requestRead();
  }

  private applyRunFrame(frame: AgenticRunEventFrame): void {
    if (this.streamState() === "connecting" || this.streamState() === "idle") {
      this.streamState.set("live");
    }
    switch (frame.type) {
      case "agentic/run-start": {
        this.run.update((current) =>
          current ? { ...current, status: "running" } : current
        );
        return;
      }
      case "agentic/delegate": {
        this.mergeChild(frame);
        this.appendFrameEntry(frame);
        return;
      }
      case "agentic/child-end": {
        const childSessionId = this.stringValue(
          frame.payload["childSessionId"]
        );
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
        this.run.update((current) =>
          current ? { ...current, status: "cancelled" } : current
        );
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
      if (existing.some((candidate) => candidate.id === entry.id)) {
        return conversations;
      }
      return { ...conversations, [sessionId]: [...existing, entry] };
    });
  }

  private mergeChild(frame: AgenticRunEventFrame): void {
    const childSessionId =
      this.stringValue(frame.payload["childSessionId"]) ?? frame.sessionId;
    if (!childSessionId) return;
    const child: AgenticSessionMeta = {
      sessionId: childSessionId,
      parentSessionId:
        this.stringValue(frame.payload["parentSessionId"]) ?? frame.sessionId,
      agentId: this.stringValue(frame.payload["agentId"]) ?? frame.agentId,
      label: this.stringValue(frame.payload["label"]) ?? childSessionId,
      depth: this.numberValue(frame.payload["depth"]) ?? frame.depth + 1,
    };
    this.run.update((current) =>
      current
        ? {
            ...current,
            sessions: [
              ...current.sessions.filter(
                (session) => session.sessionId !== child.sessionId
              ),
              child,
            ].sort((a, b) => a.depth - b.depth),
          }
        : current
    );
    this.markChild(child.sessionId, "running");
  }

  private mergeSessionFrame(frame: AgenticRunEventFrame): void {
    const sessionId =
      this.stringValue(frame.payload["sessionId"]) ?? frame.sessionId;
    if (!sessionId) return;
    this.run.update((current) =>
      current
        ? {
            ...current,
            sessions: current.sessions.some(
              (session) => session.sessionId === sessionId
            )
              ? current.sessions
              : [
                  ...current.sessions,
                  {
                    sessionId,
                    parentSessionId:
                      this.stringValue(frame.payload["parentSessionId"]) ??
                      null,
                    agentId:
                      this.stringValue(frame.payload["agentId"]) ??
                      frame.agentId,
                    label:
                      this.stringValue(frame.payload["label"]) ?? sessionId,
                    depth:
                      this.numberValue(frame.payload["depth"]) ?? frame.depth,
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
        status:
          (this.stringValue(payload["status"]) as AgenticRunStatus) ?? "done",
        usage:
          (payload["usage"] as AgenticRunUsage | undefined) ?? current.usage,
        sessions,
        budgetExceeded:
          typeof payload["budgetExceeded"] === "boolean"
            ? payload["budgetExceeded"]
            : current.budgetExceeded,
        error: this.stringValue(payload["error"]) ?? current.error,
        updatedAt: this.numberValue(payload["finishedAt"]) ?? Date.now(),
      };
    });
    this.streamState.set("closed");
  }

  /**
   * @description End the follow of the open run.
   * @return {void}
   * @method
   */
  private stopStream(): void {
    this.stopLive?.();
    this.stopLive = undefined;
  }

  private loadConversation(sessionId: string): void {
    this.loadingConversation.set(true);
    this.api
      .sessionEvents(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (events) => {
          this.loadingConversation.set(false);
          for (const event of events) {
            const entry = entryFromSessionEvent(event);
            if (entry) this.appendEntry(sessionId, entry);
          }
        },
        error: () => this.loadingConversation.set(false),
      });
  }

  private stringValue(value: unknown): string | undefined {
    return typeof value === "string" && value.length > 0 ? value : undefined;
  }

  private numberValue(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value)
      ? value
      : undefined;
  }
}
