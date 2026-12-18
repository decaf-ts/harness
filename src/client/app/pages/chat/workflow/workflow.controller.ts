import { approvalErrorKey } from "../../../utils/errors";
import {
  PLAN_APPROVE_LABEL,
  PLAN_KEEP_PLANNING_LABEL,
  foldWorkflowState,
  isInteractionActionable,
  type InteractionCard,
  type InteractionSnapshotLike,
  type JobEntry,
  type WorkflowEventLike,
  type WorkflowState,
} from "./workflow-state";

export interface WorkflowHistorySource {
  history(sessionId: string): Promise<WorkflowEventLike[]>;
}

export interface WorkflowInteractionSource {
  list(sessionId: string): Promise<InteractionSnapshotLike[]>;
  answer(
    id: string,
    answer: Record<string, any>,
    reason?: string
  ): Promise<InteractionSnapshotLike>;
  cancel(id: string, reason?: string): Promise<InteractionSnapshotLike>;
}

export interface WorkflowJobsSource {
  list(sessionId: string): Promise<JobEntry[]>;
}

export interface WorkflowControllerOptions {
  history: WorkflowHistorySource;
  interactions?: WorkflowInteractionSource;
  jobs?: WorkflowJobsSource;
  now?: () => number;
}

export interface WorkflowControllerState {
  sessionId: string | null;
  events: WorkflowEventLike[];
  workflow: WorkflowState;
  loading: boolean;
  error: string | null;
  pending: Record<string, boolean>;
  errors: Record<string, string | null>;
}

export interface WorkflowActionResult {
  ok: boolean;
  error?: string;
  card?: InteractionCard;
}

type Listener = (state: WorkflowControllerState) => void;

function messageOf(error: unknown): string {
  return (
    approvalErrorKey(error) ??
    (error instanceof Error ? error.message : String(error))
  );
}

function emptyWorkflow(now: number): WorkflowState {
  return foldWorkflowState([], { now });
}

export function emptyWorkflowState(
  sessionId: string | null = null,
  now: number = Date.now()
): WorkflowControllerState {
  return {
    sessionId,
    events: [],
    workflow: emptyWorkflow(now),
    loading: false,
    error: null,
    pending: {},
    errors: {},
  };
}

export class WorkflowController {
  private readonly historySource: WorkflowHistorySource;
  private readonly interactionSource?: WorkflowInteractionSource;
  private readonly jobsSource?: WorkflowJobsSource;
  private readonly clock: () => number;
  private readonly listeners = new Set<Listener>();
  private state: WorkflowControllerState;
  private events: WorkflowEventLike[] = [];
  private seen = new Set<number>();
  private interactions: InteractionSnapshotLike[] = [];
  private jobs: JobEntry[] = [];
  private generation = 0;
  private disposed = false;

  constructor(options: WorkflowControllerOptions) {
    this.historySource = options.history;
    this.interactionSource = options.interactions;
    this.jobsSource = options.jobs;
    this.clock = options.now ?? Date.now;
    this.state = emptyWorkflowState(null, this.clock());
  }

  getState(): WorkflowControllerState {
    return {
      ...this.state,
      events: [...this.state.events],
      pending: { ...this.state.pending },
      errors: { ...this.state.errors },
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async load(sessionId: string | null): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.generation;
    if (!sessionId) {
      this.events = [];
      this.seen = new Set();
      this.interactions = [];
      this.jobs = [];
      this.state = emptyWorkflowState(null, this.clock());
      this.emit();
      return;
    }
    this.events = [];
    this.seen = new Set();
    this.interactions = [];
    this.jobs = [];
    this.state = {
      ...emptyWorkflowState(sessionId, this.clock()),
      loading: true,
    };
    this.emit();
    try {
      const [events, interactions, jobs] = await Promise.all([
        this.historySource.history(sessionId),
        this.safeInteractions(sessionId),
        this.safeJobs(sessionId),
      ]);
      if (this.isStale(generation)) return;
      this.events = [...events].sort((left, right) => left.seq - right.seq);
      this.seen = new Set(this.events.map((event) => event.seq));
      this.interactions = interactions;
      this.jobs = jobs;
      this.state = {
        ...this.state,
        loading: false,
        error: null,
      };
      this.recompute();
    } catch (error) {
      if (this.isStale(generation)) return;
      this.state = {
        ...this.state,
        loading: false,
        error: messageOf(error),
      };
      this.recompute();
    }
  }

  async refresh(): Promise<void> {
    if (this.disposed || !this.state.sessionId) return;
    const sessionId = this.state.sessionId;
    const [interactions, jobs] = await Promise.all([
      this.safeInteractions(sessionId),
      this.safeJobs(sessionId),
    ]);
    if (this.state.sessionId !== sessionId) return;
    this.interactions = interactions;
    this.jobs = jobs;
    this.recompute();
  }

  ingest(event: WorkflowEventLike): void {
    if (this.disposed) return;
    if (!Number.isFinite(event.seq) || typeof event.type !== "string") return;
    if (this.seen.has(event.seq)) return;
    this.seen.add(event.seq);
    this.events.push(event);
    this.events.sort((left, right) => left.seq - right.seq);
    this.recompute();
  }

  expireNow(): void {
    if (this.disposed) return;
    this.recompute();
  }

  async answerApproval(
    cardId: string,
    approved: boolean,
    reason?: string
  ): Promise<WorkflowActionResult> {
    const card = this.findCard(cardId);
    if (!card) return { ok: false, error: "Approval card was not found." };
    if (!isInteractionActionable(card)) {
      return { ok: false, error: this.inactiveMessage(card) };
    }
    if (!this.interactionSource) {
      return { ok: false, error: "The approval channel is unavailable." };
    }
    return this.submit(card, { approved, ...(reason ? { reason } : {}) }, reason);
  }

  async answerPlanReview(
    cardId: string,
    approve: boolean,
    feedback?: string
  ): Promise<WorkflowActionResult> {
    const card = this.findCard(cardId);
    if (!card) return { ok: false, error: "Plan review was not found." };
    if (!isInteractionActionable(card)) {
      return { ok: false, error: this.inactiveMessage(card) };
    }
    if (!this.interactionSource) {
      return { ok: false, error: "The plan review channel is unavailable." };
    }
    const questionId = card.questions[0]?.id;
    const trimmed = feedback?.trim() ?? "";
    const answer = {
      answers: [
        {
          ...(questionId === undefined ? {} : { id: questionId }),
          selected: [
            approve ? PLAN_APPROVE_LABEL : PLAN_KEEP_PLANNING_LABEL,
          ],
          ...(trimmed.length > 0 ? { custom: trimmed } : {}),
        },
      ],
    };
    return this.submit(card, answer, trimmed.length > 0 ? trimmed : undefined);
  }

  async answerQuestion(
    cardId: string,
    answers: ReadonlyArray<{ id?: string; selected: string[]; custom?: string }>,
    reason?: string
  ): Promise<WorkflowActionResult> {
    const card = this.findCard(cardId);
    if (!card) return { ok: false, error: "Question card was not found." };
    if (!isInteractionActionable(card)) {
      return { ok: false, error: this.inactiveMessage(card) };
    }
    if (!this.interactionSource) {
      return { ok: false, error: "The question channel is unavailable." };
    }
    return this.submit(
      card,
      { answers: answers.map((entry) => ({ ...entry })) },
      reason
    );
  }

  async cancelInteraction(
    cardId: string,
    reason?: string
  ): Promise<WorkflowActionResult> {
    const card = this.findCard(cardId);
    if (!card) return { ok: false, error: "Interaction card was not found." };
    if (!isInteractionActionable(card)) {
      return { ok: false, error: this.inactiveMessage(card) };
    }
    if (!this.interactionSource) {
      return { ok: false, error: "The interaction channel is unavailable." };
    }
    this.setPending(cardId, true);
    try {
      const updated = await this.interactionSource.cancel(cardId, reason);
      this.upsertInteraction(updated);
      return { ok: true, card: this.findCard(cardId) };
    } catch (error) {
      this.setError(cardId, messageOf(error));
      return { ok: false, error: messageOf(error) };
    } finally {
      this.setPending(cardId, false);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }

  private async submit(
    card: InteractionCard,
    answer: Record<string, any>,
    reason?: string
  ): Promise<WorkflowActionResult> {
    this.setPending(card.id, true);
    try {
      const updated = await this.interactionSource!.answer(
        card.id,
        answer,
        reason
      );
      this.upsertInteraction(updated);
      return { ok: true, card: this.findCard(card.id) };
    } catch (error) {
      this.setError(card.id, messageOf(error));
      return { ok: false, error: messageOf(error) };
    } finally {
      this.setPending(card.id, false);
    }
  }

  private async safeInteractions(
    sessionId: string
  ): Promise<InteractionSnapshotLike[]> {
    if (!this.interactionSource) return [];
    try {
      return await this.interactionSource.list(sessionId);
    } catch {
      return [];
    }
  }

  private async safeJobs(sessionId: string): Promise<JobEntry[]> {
    if (!this.jobsSource) return [];
    try {
      return await this.jobsSource.list(sessionId);
    } catch {
      return [];
    }
  }

  private upsertInteraction(snapshot: InteractionSnapshotLike): void {
    const index = this.interactions.findIndex((entry) => entry.id === snapshot.id);
    if (index >= 0) this.interactions[index] = snapshot;
    else this.interactions.push(snapshot);
    this.recompute();
  }

  private findCard(cardId: string): InteractionCard | undefined {
    return this.state.workflow.interactions.find((card) => card.id === cardId);
  }

  private inactiveMessage(card: InteractionCard): string {
    if (card.expired) return "This card has expired.";
    return "This card is no longer pending.";
  }

  private setPending(cardId: string, pending: boolean): void {
    const next = { ...this.state.pending };
    if (pending) next[cardId] = true;
    else delete next[cardId];
    this.state = { ...this.state, pending: next };
    this.emit();
  }

  private setError(cardId: string, error: string | null): void {
    this.state = {
      ...this.state,
      errors: { ...this.state.errors, [cardId]: error },
    };
    this.emit();
  }

  private recompute(): void {
    const workflow = foldWorkflowState(this.events, {
      now: this.clock(),
      interactions: this.interactions,
      jobs: this.jobs,
    });
    this.state = {
      ...this.state,
      events: [...this.events],
      workflow,
    };
    this.emit();
  }

  private isStale(generation: number): boolean {
    return this.disposed || generation !== this.generation;
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of [...this.listeners]) {
      listener(snapshot);
    }
  }
}
