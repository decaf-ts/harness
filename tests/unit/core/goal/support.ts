import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { GoalService } from "../../../../src/backend/core/goal/GoalService";
import type { GoalSnapshotChange } from "../../../../src/backend/core/goal/types";
import type { SessionEvent } from "../../../../src/shared/session/models";

export {
  installReporter,
  newReport,
  submitReport,
  toolCall,
} from "../tools/support";

export interface GoalHarness {
  bus: EventBus;
  sessions: SessionLogService;
  goals: GoalService;
  alias: string;
  sessionId: string;
  dispose: () => Promise<void>;
}

/**
 * Boots the real goal service over an isolated RAM session log and event bus.
 */
export async function bootGoalHarness(
  title = "goal unit"
): Promise<GoalHarness> {
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  const alias = `harness-goal-unit-${randomUUID()}`;
  await sessions.initialize({ adapter: "ram", alias });
  const goals = new GoalService();
  const disposeGoals = goals.initialize({ sessions, bus });
  const session = await sessions.createSession({ title });
  return {
    bus,
    sessions,
    goals,
    alias,
    sessionId: session.sessionId,
    dispose: async () => {
      disposeGoals();
      bus.clear();
      Adapter.unregister(alias);
    },
  };
}

/** Builds a goal-sourced user message for one admitted continuation round. */
export function goalRoundMessage(
  goalId: string,
  revision: number,
  round: number,
  content = `goal round ${round}`
): Record<string, any> {
  return {
    id: `goal-round-${goalId}-${round}-${randomUUID()}`,
    role: "user",
    content,
    source: { kind: "goal", goalId, revision, round },
  };
}

/** Builds an ordinary direct-human user message. */
export function humanMessage(content = "direct human request"): Record<string, any> {
  return {
    id: `user-${randomUUID()}`,
    role: "user",
    content,
  };
}

/** Appends one admitted goal round directly to the durable session log. */
export async function admitGoalRound(
  sessions: SessionLogService,
  sessionId: string,
  goalId: string,
  revision: number,
  round: number
): Promise<void> {
  await sessions.append(
    sessionId,
    "user/message",
    goalRoundMessage(goalId, revision, round)
  );
}

/**
 * Opens a synthetic turn authority window by appending a `turn/start` and the
 * first `user/message` of that turn.
 */
export async function openTurn(
  sessions: SessionLogService,
  sessionId: string,
  message: Record<string, any>
): Promise<void> {
  await sessions.append(sessionId, "turn/start", {
    turnId: randomUUID(),
    sessionId,
  });
  await sessions.append(sessionId, "user/message", message);
}

/** Builds one whole-value goal snapshot change event payload. */
export function snapshotChange(
  operation: GoalSnapshotChange["operation"],
  goal: GoalSnapshotChange["goal"],
  roundsStarted: number,
  createdAt: number,
  updatedAt: number
): GoalSnapshotChange {
  return {
    kind: "goal/change",
    version: 1,
    operation,
    goal,
    roundsStarted,
    createdAt,
    updatedAt,
  };
}

/** Wraps a durable change payload as a foldable session event. */
export function goalChangeEvent(
  change: Record<string, any>
): Pick<SessionEvent, "type" | "payload"> {
  return { type: "goal/change", payload: change };
}

/** Wraps a user message as a foldable session event. */
export function userMessageEvent(
  message: Record<string, any>
): Pick<SessionEvent, "type" | "payload"> {
  return { type: "user/message", payload: message };
}

/** Captures the reason of a thrown goal error for reporting. */
export async function captureError(
  body: () => Promise<unknown>
): Promise<any> {
  try {
    await body();
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}
