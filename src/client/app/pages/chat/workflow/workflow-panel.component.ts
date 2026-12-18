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
import {
  AgentTranslateFallbackPipe,
  ChatIconComponent,
} from "@decaf-ts/for-angular/agent";
import {
  ReconnectingSseStream,
  type SseFrame,
} from "../../../core/connection";
import { HarnessApiClient } from "../../../services/harness-api.client";
import { HarnessApprovalAccessService } from "../../../services/harness-approval-access.service";
import { HarnessApprovalCredentialPromptComponent } from "../../plugins/approval-credential-prompt.component";
import { asError } from "../../../utils/errors";
import { HarnessWorkflowApi } from "./workflow-api";
import {
  WorkflowController,
  emptyWorkflowState,
  type WorkflowControllerState,
} from "./workflow.controller";
import {
  formatInstant,
  formatScheduleTiming,
  goalPhaseFallback,
  goalPhaseKey,
  isInteractionActionable,
  jobStatusFallback,
  type InteractionCard,
  type InteractionQuestionLike,
  type ScheduleEntry,
  type ScheduleTimingView,
  type TeamTaskEntry,
} from "./workflow-state";

export type WorkflowTab =
  | "plan"
  | "goal"
  | "schedule"
  | "permission"
  | "jobs"
  | "team";

interface WorkflowTabDefinition {
  key: WorkflowTab;
  labelKey: string;
  fallback: string;
}

let workflowPanelSequence = 0;

@Component({
  selector: "ngx-harness-workflow-panel",
  templateUrl: "./workflow-panel.component.html",
  styleUrls: ["./workflow-panel.component.scss"],
  imports: [
    AgentTranslateFallbackPipe,
    ChatIconComponent,
    HarnessApprovalCredentialPromptComponent,
  ],
  standalone: true,
})
export class HarnessWorkflowPanelComponent {
  private readonly api = inject(HarnessApiClient);
  private readonly workflowApi = inject(HarnessWorkflowApi);
  /** Shared human approval credential service gating approval actions. */
  readonly approvalAccess = inject(HarnessApprovalAccessService);
  private readonly log = Logging.for("HarnessWorkflowPanel");

  readonly sessionId = input<string | null>(null);

  readonly panelId = `harness-workflow-panel-${++workflowPanelSequence}`;
  readonly open = signal(false);
  readonly activeTab = signal<WorkflowTab>("plan");
  readonly state = signal<WorkflowControllerState>(emptyWorkflowState());

  readonly planReviewCards = computed(() =>
    this.state().workflow.interactions.filter((card) => card.planReview)
  );
  readonly approvalCards = computed(() =>
    this.state().workflow.interactions.filter((card) => card.kind === "approval")
  );
  readonly questionCards = computed(() =>
    this.state().workflow.interactions.filter(
      (card) => card.kind === "question" && !card.planReview
    )
  );
  readonly actionableCount = computed(
    () =>
      this.state().workflow.interactions.filter((card) =>
        isInteractionActionable(card)
      ).length
  );
  readonly runningJobs = computed(
    () =>
      this.state().workflow.jobs.jobs.filter(
        (job) => job.status === "running" || job.status === "stopping"
      ).length
  );

  readonly tabs: WorkflowTabDefinition[] = [
    { key: "plan", labelKey: "harness.workflow.tab.plan", fallback: "Plan" },
    { key: "goal", labelKey: "harness.workflow.tab.goal", fallback: "Goal" },
    {
      key: "schedule",
      labelKey: "harness.workflow.tab.schedule",
      fallback: "Schedule",
    },
    {
      key: "permission",
      labelKey: "harness.workflow.tab.permission",
      fallback: "Permission",
    },
    { key: "jobs", labelKey: "harness.workflow.tab.jobs", fallback: "Jobs" },
    { key: "team", labelKey: "harness.workflow.tab.team", fallback: "Team" },
  ];

  readonly toggleButton =
    viewChild<ElementRef<HTMLButtonElement>>("toggleButton");

  private readonly controller: WorkflowController;

  constructor() {
    this.controller = new WorkflowController({
      history: { history: (sessionId) => this.api.history(sessionId) },
      interactions: {
        list: (sessionId) => this.workflowApi.interactions(sessionId),
        answer: (id, answer, reason) => {
          const card = this.state().workflow.interactions.find(
            (entry) => entry.id === id
          );
          const kind =
            card?.kind ??
            (typeof answer["approved"] === "boolean"
              ? "approval"
              : "question");
          return this.workflowApi.answerInteraction(id, answer, reason, {
            kind,
          });
        },
        cancel: (id, reason) => {
          const card = this.state().workflow.interactions.find(
            (entry) => entry.id === id
          );
          return this.workflowApi.cancelInteraction(
            id,
            reason,
            card ? { kind: card.kind } : {}
          );
        },
      },
      jobs: { list: (sessionId) => this.workflowApi.jobs(sessionId) },
      now: () => Date.now(),
    });
    this.controller.subscribe((state) => this.state.set(state));

    effect(() => {
      void this.controller.load(this.sessionId());
    });

    effect((onCleanup) => {
      const sessionId = this.sessionId();
      if (!sessionId || !this.open()) return;
      const stream = new ReconnectingSseStream({
        open: ({ cursor, signal }) =>
          this.api.openSessionStream(sessionId, cursor, signal),
        onFrame: (frame) => this.ingest(frame, sessionId),
        onError: (error) => {
          this.log.error("Workflow panel stream failed", asError(error));
        },
      });
      stream.start();
      const timer = setInterval(() => {
        void this.controller.refresh();
      }, 10_000);
      onCleanup(() => {
        clearInterval(timer);
        stream.stop();
      });
    });
  }

  toggle(): void {
    const next = !this.open();
    this.open.set(next);
    if (next) void this.controller.refresh();
  }

  close(): void {
    this.open.set(false);
    this.toggleButton()?.nativeElement.focus();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && this.open()) {
      event.preventDefault();
      this.close();
    }
  }

  selectTab(tab: WorkflowTab): void {
    this.activeTab.set(tab);
  }

  onTabKeydown(event: KeyboardEvent, index: number): void {
    let next: number;
    if (event.key === "ArrowRight") next = (index + 1) % this.tabs.length;
    else if (event.key === "ArrowLeft") {
      next = (index - 1 + this.tabs.length) % this.tabs.length;
    } else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = this.tabs.length - 1;
    else return;
    event.preventDefault();
    const tab = this.tabs[next];
    this.activeTab.set(tab.key);
    const element = (event.currentTarget as HTMLElement | null)?.parentElement?.querySelectorAll<HTMLElement>(
      '[role="tab"]'
    )[next];
    element?.focus();
  }

  refresh(): void {
    void this.controller.refresh();
  }

  /**
   * @description Answer a pending approval card with an explicit decision
   * @summary Does nothing until a human approval credential is ready.
   * @param {InteractionCard} card The approval interaction card.
   * @param {boolean} approved Whether the human approved the request.
   * @return {void}
   * @method
   */
  answerApproval(card: InteractionCard, approved: boolean): void {
    if (!this.approvalAccess.ready()) return;
    void this.controller.answerApproval(card.id, approved);
  }

  answerOption(
    card: InteractionCard,
    question: InteractionQuestionLike,
    label: string
  ): void {
    void this.controller.answerQuestion(card.id, [
      {
        ...(question.id === undefined ? {} : { id: question.id }),
        selected: [label],
      },
    ]);
  }

  /**
   * @description Cancel a pending interaction card
   * @summary Approval cancellations do nothing until a human approval
   * credential is ready; question cancellations stay unauthenticated.
   * @param {InteractionCard} card The interaction card to cancel.
   * @return {void}
   * @method
   */
  cancelInteraction(card: InteractionCard): void {
    if (card.kind === "approval" && !this.approvalAccess.ready()) return;
    void this.controller.cancelInteraction(card.id);
  }

  pending(card: InteractionCard): boolean {
    return this.state().pending[card.id] === true;
  }

  errorFor(card: InteractionCard): string | null {
    return this.state().errors[card.id] ?? null;
  }

  actionable(card: InteractionCard): boolean {
    return isInteractionActionable(card);
  }

  timingLabel(timing: ScheduleTimingView | undefined): string {
    return formatScheduleTiming(timing);
  }

  instant(value: number | undefined): string {
    return value === undefined ? "—" : formatInstant(value);
  }

  goalPhaseKey(phase: string): string {
    return goalPhaseKey(phase as never);
  }

  goalPhaseFallback(phase: string): string {
    return goalPhaseFallback(phase as never);
  }

  jobStatus(status: string): string {
    return jobStatusFallback(status);
  }

  scheduleStatus(status: string): string {
    if (status.length === 0) return "Unknown";
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  teamStatus(status: string): string {
    return status === "in_progress"
      ? "In progress"
      : status.charAt(0).toUpperCase() + status.slice(1);
  }

  trackPlan(_index: number, plan: { callId: string }): string {
    return plan.callId;
  }

  trackSchedule(_index: number, schedule: ScheduleEntry): string {
    return schedule.id;
  }

  trackTask(_index: number, task: TeamTaskEntry): string {
    return task.id;
  }

  private ingest(frame: SseFrame, sessionId: string): void {
    if (frame.channel !== "session/event") return;
    const data = frame.data ?? {};
    const record =
      typeof data["seq"] === "number" && typeof data["type"] === "string"
        ? data
        : (data["event"] as Record<string, any> | undefined);
    if (!record) return;
    if (typeof record["seq"] !== "number" || typeof record["type"] !== "string") {
      return;
    }
    if (typeof record["sessionId"] === "string" && record["sessionId"] !== sessionId) {
      return;
    }
    this.controller.ingest({
      seq: record["seq"],
      type: record["type"],
      payload:
        record["payload"] && typeof record["payload"] === "object"
          ? (record["payload"] as Record<string, any>)
          : {},
      ts: typeof record["ts"] === "number" ? record["ts"] : undefined,
    });
  }
}
