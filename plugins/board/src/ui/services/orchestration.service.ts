/**
 * @module harness-board/ui/services/orchestration
 * @description State of the orchestration page: the open lead conversation, the team and the first message.
 * @summary Reads the open conversation through `HARNESS_WORKSPACE_PAGE`; while the page is mounted it
 * registers the creator of a first conversation (`registerNewSessionCreator`) and the isolation provider
 * (`registerNewSessionIsolation`) that keeps the conversation in its workspace and notes the worktree box.
 * A wide lead answered with `401` asks for the credential through its own owner; the message stays open
 * until the retry settles it or the question is cancelled or the page is left.
 */
import { Injector, Injectable, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import {
  DcfHarnessApprovalService,
  HARNESS_PAGE_UPDATES,
  HARNESS_WORKSPACE_PAGE,
  HarnessUiApi,
  currentNewSessionIsolation,
  harnessErrorMessage,
  registerNewSessionCreator,
  registerNewSessionIsolation,
} from "@decaf-ts/harness-core/ui/common";
import type {
  BoardView,
  HarnessApprovalOwner,
  HarnessSession,
  TaskView,
} from "@decaf-ts/harness-core/ui/common";
import { BOARD_UPDATES, HarnessError } from "@decaf-ts/harness/shared";
import { orchestrationAddress } from "../helpers/address";
import { OrchestrationHeadingHandler } from "../handlers/orchestration-heading.handler";
import { OrchestrationTeamHandler } from "../handlers/orchestration-team.handler";
import { OrchestrationWaitingHandler } from "../handlers/orchestration-waiting.handler";

/** One option of the team selector. */
export interface OrchestrationTeamOption {
  readonly value: string;
  readonly text: string;
}

/** Storage key of the last team chosen for a workspace. */
const TEAM_KEY = "dcf-harness-orchestration-team:";

/** HTTP status of a refusal, from a harness error or an HTTP failure. */
function statusOf(error: unknown): number {
  const candidate = error as { status?: unknown; code?: unknown } | null;
  const value = typeof candidate?.status === "number" ? candidate.status : candidate?.code;
  return typeof value === "number" ? value : 500;
}

/**
 * @description State of the orchestration page
 * @summary In the root injector, as the handlers of the bar read it by the injector of its select; `enter`
 * holds the two registrations and `leave` takes both back.
 * @class DcfHarnessBoardOrchestrationService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessBoardOrchestrationService {
  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
  private readonly approvals = inject(DcfHarnessApprovalService);
  /** Injector used by the handlers to bind their effects to the state. */
  readonly injector = inject(Injector);
  /** The approval question of a wide lead for the present visit of the page. */
  approval: HarnessApprovalOwner = this.approvals.owner();

  /** Team options read from the hierarchies of the agents. */
  readonly teams = signal<OrchestrationTeamOption[]>([]);
  /** Whether the teams were answered once. */
  readonly teamsRead = signal(false);
  /** Whether the last reading of the teams failed. */
  readonly teamsFailed = signal(false);
  /** Every task of the board that waits for the person: questions first, then the rest, in column order. */
  readonly waitingTasks = signal<readonly TaskView[]>([]);
  /** The model of the lead that really runs, read with the board of the open orchestration. */
  readonly lead = signal<BoardView["lead"] | undefined>(undefined);

  private readonly picked = signal<string | null>(null);
  private readonly pickedFor = signal<string | null>(null);
  private disposeCreator?: () => void;
  private disposeIsolation?: () => void;
  private disposeWaiting?: () => void;
  private waitingTurn = 0;
  private readonly cleanups: (() => void)[] = [];
  private pendingReject: (() => void) | null = null;
  /** Whether the worktree box was on for the request on its way. */
  private isolated = false;
  private teamsTurn = 0;

  constructor() {
    this.pickedFor.set(this.page?.activeWorkspaceId() ?? null);
  }

  /** The open conversation when it is an orchestration; else `null`. */
  readonly open = computed<HarnessSession | null>(() => {
    const page = this.page;
    if (!page) return null;
    const id = page.activeSessionId();
    if (!id) return null;
    const session = page.sessions().find((entry) => entry.sessionId === id);
    return session?.orchestration ? session : null;
  });

  /** The team of the open orchestration, else the last choice of this workspace. */
  readonly team = computed<string>(() => {
    const open = this.open();
    if (open?.orchestration) return open.orchestration.teamId;
    const workspaceId = this.page?.activeWorkspaceId() ?? null;
    if (this.pickedFor() === workspaceId && this.picked() !== null) return this.picked()!;
    return this.readChoice(workspaceId);
  });

  /**
   * @description Keeps the team chosen for the next orchestration of this workspace
   * @summary Does nothing while an orchestration is open: its team cannot change.
   * @param {string} id - team id chosen.
   * @return {void}
   */
  pickTeam(id: string): void {
    if (this.open()) return;
    const workspaceId = this.page?.activeWorkspaceId() ?? null;
    this.pickedFor.set(workspaceId);
    this.picked.set(id);
    if (!workspaceId) return;
    try {
      localStorage.setItem(`${TEAM_KEY}${workspaceId}`, id);
    } catch {
      // Storage may be unavailable; the choice stays in memory.
    }
  }

  /** Opens the conversation of the open orchestration in the Workspace page. */
  openWorkspace(): void {
    const open = this.open();
    if (!open) return;
    const workspaceId = open.workspaceId ?? this.page?.activeWorkspaceId() ?? "";
    if (!workspaceId) return;
    void this.router.navigate(["/workspace", workspaceId], { queryParams: { sessionId: open.sessionId } });
  }

  /** Starts a new conversation in the window of the lead of a team. */
  newOrchestration(): void {
    void this.page?.newSession();
  }

  /** Text of the waiting count button, translated for the present count. */
  waitingText(): string {
    const count = this.waitingTasks().length;
    return count > 0
      ? String(this.translate.instant("harness.board.topbar.waiting", { n: count }))
      : String(this.translate.instant("harness.board.topbar.waitingNone"));
  }

  /** Text of the model line of the team: empty with no orchestration open or no model known. */
  leadModelText(): string {
    if (!this.open()) return "";
    const lead = this.lead();
    const model = lead?.model;
    if (!model) return "";
    const agent = lead?.agentModel;
    return agent
      ? String(
          this.translate.instant("harness.board.drawer.modelDiffers", {
            model: model.model,
            agent: agent.model,
          })
        )
      : String(
          this.translate.instant("harness.board.drawer.model", {
            model: model.model,
          })
        );
  }

  /**
   * @description Goes to the next task that waits for the person
   * @summary The first click opens the first task; each next click opens the next, the address
   * keeping its other query parameters.
   * @return {void}
   */
  openNextWaiting(): void {
    const waiting = this.waitingTasks();
    if (!waiting.length) return;
    const current = orchestrationAddress(this.router.url).task;
    const index = waiting.findIndex((task) => task.id === current);
    const next = waiting[(index + 1) % waiting.length];
    void this.router.navigate([], {
      queryParams: { task: next.id },
      queryParamsHandling: "merge",
    });
  }

  /**
   * @description Starts the page: reads the teams and registers the creator and the isolation provider
   * @summary Called when the views of the page are made.
   * @return {void}
   */
  enter(): void {
    if (this.disposeCreator) return;
    this.approval = this.approvals.owner();
    this.isolated = false;
    void this.loadTeams();
    void this.loadWaiting();
    OrchestrationHeadingHandler.state = this;
    OrchestrationTeamHandler.state = this;
    OrchestrationWaitingHandler.state = this;
    this.disposeWaiting = this.updates?.observe(BOARD_UPDATES, "all", () => {
      void this.loadWaiting();
    });
    this.disposeCreator = registerNewSessionCreator((input) => this.create(input));
    const wrapped = currentNewSessionIsolation();
    this.disposeIsolation = registerNewSessionIsolation({
      inspect: async (workspaceId) => {
        this.isolated = false;
        const info = wrapped ? await wrapped.inspect(workspaceId) : null;
        return {
          available: info?.available ?? false,
          defaultEnabled: await this.defaultWorktrees(),
        };
      },
      isolate: async (workspaceId) => {
        this.isolated = true;
        return workspaceId;
      },
    });
  }

  /**
   * @description Registers what the page must tear down when it is left
   * @summary The handlers hand their effects here, so no effect outlives the visit of the page.
   * @param {() => void} cleanup - called once, by {@link leave}.
   * @return {void}
   */
  onLeave(cleanup: () => void): void {
    this.cleanups.push(cleanup);
  }

  /**
   * @description Leaves the page: takes both registrations back and settles the open question
   * @summary Called when the views of the page are destroyed. A message still waiting for the
   * credential is refused, and the effects of the bar are torn down.
   * @return {void}
   */
  leave(): void {
    for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
    this.disposeIsolation?.();
    this.disposeIsolation = undefined;
    this.disposeWaiting?.();
    this.disposeWaiting = undefined;
    this.waitingTurn += 1;
    this.waitingTasks.set([]);
    this.lead.set(undefined);
    this.disposeCreator?.();
    this.disposeCreator = undefined;
    this.isolated = false;
    OrchestrationHeadingHandler.state = undefined;
    OrchestrationTeamHandler.state = undefined;
    OrchestrationWaitingHandler.state = undefined;
    this.approval.release();
    this.rejectPending();
  }

  /** Closes the approval question and refuses the message that waited for its credential. */
  cancel(): void {
    this.approval.cancel();
    this.rejectPending();
  }

  /** Refuses the message that waited for the credential with the error that first asked for it. */
  private rejectPending(): void {
    const reject = this.pendingReject;
    this.pendingReject = null;
    this.isolated = false;
    reject?.();
  }

  /** Reads the board with the scope of the page and keeps what waits for the person. */
  private async loadWaiting(): Promise<void> {
    const turn = ++this.waitingTurn;
    const sessionId = this.open()?.sessionId ?? null;
    const workspaceId = sessionId ? null : this.page?.activeWorkspaceId() ?? null;
    try {
      const view = await firstValueFrom(this.api.board(null, workspaceId, sessionId));
      if (turn !== this.waitingTurn) return;
      const tasks = (view?.columns ?? []).flatMap((column) => column.tasks ?? []);
      const waiting = tasks.filter((task) => {
        const on = task.waiting?.on;
        return on === "person" || task.waiting?.who === "person";
      });
      const asked = waiting.filter((task) => Boolean(task.waiting?.messageId));
      const others = waiting.filter((task) => !task.waiting?.messageId);
      this.waitingTasks.set([...asked, ...others]);
      this.lead.set(view?.lead ?? undefined);
    } catch {
      // A failed read keeps the count already shown.
    }
  }

  /** Reads the teams of the agents plugin. */
  private async loadTeams(): Promise<void> {
    const turn = ++this.teamsTurn;
    this.teamsRead.set(false);
    this.teamsFailed.set(false);
    try {
      const list = await firstValueFrom(this.api.hierarchies());
      if (turn !== this.teamsTurn) return;
      this.teams.set((list ?? []).map(({ id, name }) => ({ value: id, text: name })));
    } catch {
      if (turn !== this.teamsTurn) return;
      this.teams.set([]);
      this.teamsFailed.set(true);
    } finally {
      if (turn === this.teamsTurn) this.teamsRead.set(true);
    }
  }

  /** The worktree default of the agents settings, `true` when it cannot be read. */
  private async defaultWorktrees(): Promise<boolean> {
    try {
      const settings = await firstValueFrom(this.api.agentsSettings());
      return typeof settings?.worktrees === "boolean" ? settings.worktrees : true;
    } catch {
      return true;
    }
  }

  /** The team kept for a workspace. */
  private readChoice(workspaceId: string | null): string {
    if (!workspaceId) return "";
    try {
      return localStorage.getItem(`${TEAM_KEY}${workspaceId}`) ?? "";
    } catch {
      return "";
    }
  }

  /** Creates the conversation of the first message with the team and the worktree box. */
  private create(input: { sessionId: string; title?: string; workspaceId?: string }): Promise<HarnessSession> {
    const teamId = this.team();
    if (!teamId) {
      return Promise.reject(
        new HarnessError(
          this.translate.instant("harness.board.topbar.chooseTeam") as string,
          "OrchestrationTeamRequiredError",
          400
        )
      );
    }
    const workspaceId = input.workspaceId ?? this.page?.activeWorkspaceId() ?? "";
    const body = {
      sessionId: input.sessionId,
      workspaceId,
      teamId,
      worktrees: this.isolated,
      ...(input.title ? { title: input.title } : {}),
    };
    return new Promise<HarnessSession>((resolve, reject) => {
      this.send(body, { resolve, reject });
    });
  }

  /** Sends the orchestration creation and asks for the credential on a `401`. */
  private send(
    body: {
      sessionId: string;
      workspaceId: string;
      teamId: string;
      worktrees: boolean;
      title?: string;
    },
    settle: { resolve: (session: HarnessSession) => void; reject: (error: HarnessError) => void }
  ): void {
    const headers = this.approval.headers();
    const request =
      headers.pin || headers.token
        ? this.api.createOrchestration(body, headers)
        : this.api.createOrchestration(body);
    firstValueFrom(request).then(
      (session) => {
        this.isolated = false;
        this.pendingReject = null;
        void this.page?.refresh();
        settle.resolve(session);
      },
      async (error: unknown) => {
        const failure = this.failureOf(error);
        if (failure.code !== 401) {
          this.isolated = false;
          settle.reject(failure);
          return;
        }
        const asked = await this.approval.request(
          error,
          () => firstValueFrom(this.api.approvalAccess()),
          () => {
            this.pendingReject = null;
            this.send(body, settle);
          }
        );
        if (asked) this.pendingReject = () => settle.reject(failure);
        else {
          this.isolated = false;
          settle.reject(failure);
        }
      }
    );
  }

  /** The refusal as a harness error, with its readable text and its status. */
  private failureOf(error: unknown): HarnessError {
    if (error instanceof HarnessError && typeof error.code === "number") {
      return new HarnessError(harnessErrorMessage(error), error.name, error.code);
    }
    return new HarnessError(harnessErrorMessage(error), "OrchestrationError", statusOf(error));
  }
}
