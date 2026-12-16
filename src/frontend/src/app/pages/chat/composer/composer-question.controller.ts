/**
 * Framework-free round-trip controller for composer question cards.
 *
 * Owns loading pending agent questions for a session, submitting structured
 * answers, cancelling, expiry, and disposal. The transport is injected so tests
 * can drive it with in-memory fakes and an injected clock.
 */
import type { TerminalQuestionResult } from "@decaf-ts/for-angular/terminal";
import {
  composerQuestionCard,
  composerQuestionCards,
  isComposerQuestionActionable,
  nextComposerQuestion,
  type ComposerQuestionCard,
  type ComposerQuestionSnapshotLike,
} from "./composer-question-card";

/** Data seam the controller depends on. */
export interface ComposerQuestionTransport {
  list(sessionId?: string): Promise<ComposerQuestionSnapshotLike[]>;
  answer(
    id: string,
    answer: TerminalQuestionResult,
    reason?: string
  ): Promise<ComposerQuestionSnapshotLike>;
  cancel(id: string, reason?: string): Promise<ComposerQuestionSnapshotLike>;
}

/** Observable controller state. */
export interface ComposerQuestionControllerState {
  sessionId: string | null;
  cards: ComposerQuestionCard[];
  activeId: string | null;
  loading: boolean;
  error: string | null;
  submittingId: string | null;
}

/** Constructor options. */
export interface ComposerQuestionControllerOptions {
  transport: ComposerQuestionTransport;
  now?: () => number;
}

type ComposerQuestionListener = (
  state: ComposerQuestionControllerState
) => void;

/** Empty state helper. */
export function emptyComposerQuestionState(
  sessionId: string | null = null
): ComposerQuestionControllerState {
  return {
    sessionId,
    cards: [],
    activeId: null,
    loading: false,
    error: null,
    submittingId: null,
  };
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  if (typeof error === "string" && error.length > 0) return error;
  return "Question request failed";
}

/** Coordinates pending composer questions for one session at a time. */
export class ComposerQuestionController {
  private readonly transport: ComposerQuestionTransport;
  private readonly now: () => number;
  private readonly listeners = new Set<ComposerQuestionListener>();
  private state: ComposerQuestionControllerState = emptyComposerQuestionState();
  private generation = 0;
  private disposed = false;

  constructor(options: ComposerQuestionControllerOptions) {
    this.transport = options.transport;
    this.now = options.now ?? (() => Date.now());
  }

  /** Current state snapshot (defensive copy). */
  getState(): ComposerQuestionControllerState {
    return {
      ...this.state,
      cards: [...this.state.cards],
    };
  }

  /** Subscribe to state changes; returns an unsubscribe. */
  subscribe(listener: ComposerQuestionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Load pending questions for a session.
   *
   * @param sessionId - Session id, or `null` for the unfiltered list.
   */
  async load(sessionId: string | null): Promise<void> {
    const generation = ++this.generation;
    this.state = {
      ...this.state,
      sessionId,
      loading: true,
      error: null,
    };
    this.emit();
    try {
      const snapshots = await this.transport.list(sessionId ?? undefined);
      if (this.isStale(generation)) return;
      this.state = {
        ...this.state,
        cards: this.project(snapshots),
        loading: false,
      };
      this.recomputeActive();
    } catch (error) {
      if (this.isStale(generation)) return;
      this.state = { ...this.state, loading: false, error: messageOf(error) };
      this.emit();
    }
  }

  /** Re-load the current session. */
  refresh(): Promise<void> {
    return this.load(this.state.sessionId);
  }

  /** Merge one pushed/answered snapshot into the state. */
  ingest(snapshot: ComposerQuestionSnapshotLike): void {
    if (this.disposed) return;
    const card = composerQuestionCard(snapshot, this.now());
    const cards = this.state.cards.filter((entry) => entry.id !== snapshot.id);
    if (card) cards.push(card);
    this.state = {
      ...this.state,
      cards: this.projectOrder(cards),
    };
    this.recomputeActive();
  }

  /**
   * Submit an answer for one question card.
   *
   * @param id - Interaction id.
   * @param answer - Structured answer.
   * @returns True when the server accepted the answer.
   */
  async answer(id: string, answer: TerminalQuestionResult): Promise<boolean> {
    if (this.disposed || this.state.submittingId) return false;
    this.state = { ...this.state, submittingId: id, error: null };
    this.emit();
    try {
      const snapshot = await this.transport.answer(id, answer);
      if (this.disposed) return false;
      this.ingest(snapshot);
      this.state = { ...this.state, submittingId: null };
      this.emit();
      return true;
    } catch (error) {
      if (this.disposed) return false;
      this.state = {
        ...this.state,
        submittingId: null,
        error: messageOf(error),
      };
      this.emit();
      return false;
    }
  }

  /**
   * Cancel a pending question.
   *
   * @param id - Interaction id.
   * @param reason - Optional cancellation reason.
   * @returns True when the server accepted the cancellation.
   */
  async cancel(id: string, reason?: string): Promise<boolean> {
    if (this.disposed || this.state.submittingId) return false;
    this.state = { ...this.state, submittingId: id, error: null };
    this.emit();
    try {
      const snapshot = await this.transport.cancel(id, reason);
      if (this.disposed) return false;
      this.ingest(snapshot);
      this.state = { ...this.state, submittingId: null };
      this.emit();
      return true;
    } catch (error) {
      if (this.disposed) return false;
      this.state = {
        ...this.state,
        submittingId: null,
        error: messageOf(error),
      };
      this.emit();
      return false;
    }
  }

  /** Re-derive expiry flags against the current clock and recompute the active card. */
  expireNow(): void {
    if (this.disposed) return;
    const now = this.now();
    this.state = {
      ...this.state,
      cards: this.state.cards.map((card) => ({
        ...card,
        expired: card.expiresAt !== undefined && card.expiresAt <= now,
      })),
    };
    this.recomputeActive();
  }

  /** The active actionable card, or `null`. */
  activeCard(): ComposerQuestionCard | null {
    if (!this.state.activeId) return null;
    return (
      this.state.cards.find((card) => card.id === this.state.activeId) ?? null
    );
  }

  /** Whether any card is actionable right now. */
  hasActionable(): boolean {
    const now = this.now();
    return this.state.cards.some((card) =>
      isComposerQuestionActionable(card, now)
    );
  }

  /** Stop timers/listeners and drop references. */
  dispose(): void {
    this.disposed = true;
    this.generation += 1;
    this.listeners.clear();
  }

  private project(
    snapshots: readonly ComposerQuestionSnapshotLike[]
  ): ComposerQuestionCard[] {
    return composerQuestionCards(snapshots, this.now());
  }

  private projectOrder(cards: ComposerQuestionCard[]): ComposerQuestionCard[] {
    const now = this.now();
    return [...cards].sort((a, b) => {
      const actionable =
        Number(isComposerQuestionActionable(b, now)) -
        Number(isComposerQuestionActionable(a, now));
      if (actionable !== 0) return actionable;
      return a.createdAt - b.createdAt;
    });
  }

  private recomputeActive(): void {
    const next = nextComposerQuestion(this.state.cards, this.now());
    this.state = { ...this.state, activeId: next ? next.id : null };
    this.emit();
  }

  private isStale(generation: number): boolean {
    return this.disposed || generation !== this.generation;
  }

  private emit(): void {
    if (this.listeners.size === 0) return;
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  }
}
