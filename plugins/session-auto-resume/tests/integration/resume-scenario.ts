import { expect, vi } from "vitest";
import "reflect-metadata";
import { Context, ModelService } from "@decaf-ts/core";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  toSessionTurnTail,
  type TurnTailState,
} from "../../../../src/backend/core/session/turnTracking";
import {
  SESSION_AUTO_RESUME_CONTINUATION_TEXT,
  SESSION_AUTO_RESUME_EVENT_CHANNEL,
} from "../../src/contracts";
import {
  SessionAutoResumeService,
  type EventBusLike,
  type SessionAutoResumeDeps,
  type TurnTrackingLike,
} from "../../src/services/SessionAutoResumeService";
import {
  AutoResumeMarker,
  AutoResumeState,
  SESSION_AUTO_RESUME_STATE_ID,
} from "../../src/models/auto-resume.models";

class FakeBus implements EventBusLike {
  readonly handlers = new Map<string, Array<(payload: any) => unknown>>();

  register(
    event: string,
    _mode: string,
    handler: (payload: any) => unknown
  ): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return () => {
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  }

  async dispatch(event: string, payload: any): Promise<any> {
    for (const handler of [...(this.handlers.get(event) ?? [])]) {
      await handler(payload);
    }
    return payload;
  }

  observable(): undefined {
    return undefined;
  }
}

export class SilentSessionBus {
  async dispatch(): Promise<void> {
    return undefined;
  }
}

function waitFor<T>(
  probe: () => Promise<T> | T,
  predicate: (value: T) => boolean,
  timeoutMs = 3_000
): Promise<T> {
  const started = Date.now();
  return (async () => {
    for (;;) {
      const value = await probe();
      if (predicate(value)) return value;
      if (Date.now() - started > timeoutMs) {
        throw new Error("Timed out waiting for the restoration to finish");
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  })();
}

async function markerOf(
  sessionId: string
): Promise<AutoResumeMarker | undefined> {
  try {
    return await ModelService.forModel(AutoResumeMarker).read(sessionId);
  } catch {
    return undefined;
  }
}

/**
 * Replays the crash artefacts of a killed harness against the given session
 * log and asserts the restart resumes the interrupted session exactly once.
 */
export async function exerciseResumeRestart(
  sessions: SessionLogService
): Promise<void> {
  const session = await sessions.createSession({
    title: "Crashed deploy",
    model: "model-1",
  });
  const sessionId = session.sessionId;
  await sessions.append(sessionId, "turn/start", { turnId: "turn-1" });
  await sessions.append(sessionId, "user/message", {
    id: "seed-user",
    role: "user",
    content: [{ type: "text", text: "Deploy the service" }],
  });

  await ModelService.forModel(AutoResumeState).create(
    new AutoResumeState({
      id: SESSION_AUTO_RESUME_STATE_ID,
      settled: false,
      startedAt: Date.now(),
      updatedAt: Date.now(),
    })
  );
  await ModelService.forModel(AutoResumeMarker).create(
    new AutoResumeMarker({
      sessionId,
      title: "Crashed deploy",
      awaitingDecision: false,
      updatedAt: Date.now(),
    })
  );

  const turnTracking: TurnTrackingLike = {
    attach: () => () => undefined,
    isTurnInProgress: () => false,
    tail: async (id: string) => {
      const history = await sessions.history(id);
      const row = await sessions.getSession(id);
      return toSessionTurnTail(
        id,
        history as Array<{ type: string; payload?: Record<string, any> | null }>,
        row.title
      ) as { sessionId: string; interrupted: boolean; state: TurnTailState };
    },
  };
  const runTurn = vi.fn(
    async (id: string, input: { content: string; message: Record<string, any> }) => {
      await sessions.append(id, "turn/start", { turnId: "continuation" });
      await sessions.append(id, "user/message", input.message);
      await sessions.append(id, "assistant/message", {
        id: "continuation-assistant",
        role: "assistant",
        content: [{ type: "text", text: "Continuing the deployment" }],
      });
      await sessions.append(id, "turn/end", { status: "completed" });
      return { ok: true };
    }
  );
  const dependency: SessionAutoResumeDeps = {
    bus: new FakeBus(),
    sessions,
    agents: { agentStatus: () => undefined, runTurn },
    turnTracking,
    context: new Context().accumulate({ operation: "plugin" }),
  };

  const first = new SessionAutoResumeService();
  first.configure({
    policy: "resume",
    unsettledPolicy: "resume",
    settleMs: 60_000,
    concurrency: 2,
    selectionLimit: 10,
  });
  first.attach(dependency);
  await first.start();

  await waitFor(
    () => first.view().items,
    (items) =>
      items.length === 1 &&
      items[0].sessionId === sessionId &&
      items[0].status === "resumed"
  );

  expect(first.view().previousRun).toBe("unsettled");
  expect(runTurn).toHaveBeenCalledTimes(1);

  const history = await sessions.history(sessionId);
  const continuationMessages = history.filter(
    (event) =>
      event.type === "user/message" &&
      event.payload?.source?.kind === "session-auto-resume"
  );
  expect(continuationMessages).toHaveLength(1);
  expect(JSON.stringify(continuationMessages[0].payload.content)).toContain(
    SESSION_AUTO_RESUME_CONTINUATION_TEXT
  );

  const turnStarts = history.filter((event) => event.type === "turn/start");
  const turnEnds = history.filter((event) => event.type === "turn/end");
  expect(turnStarts).toHaveLength(2);
  expect(turnEnds).toHaveLength(1);
  expect(await markerOf(sessionId)).toBeUndefined();

  const sealed = toSessionTurnTail(
    sessionId,
    history as Array<{ type: string; payload?: Record<string, any> | null }>
  );
  expect(sealed.state).toBe("ended");
  expect(sealed.interrupted).toBe(false);

  await first.stop();
  expect(
    dependency.bus.handlers.get(SESSION_AUTO_RESUME_EVENT_CHANNEL) ?? []
  ).toHaveLength(0);

  const thirdRunTurn = vi.fn(async () => undefined);
  const thirdDependency: SessionAutoResumeDeps = {
    bus: new FakeBus(),
    sessions,
    agents: { agentStatus: () => undefined, runTurn: thirdRunTurn },
    turnTracking,
    context: new Context().accumulate({ operation: "plugin" }),
  };
  const third = new SessionAutoResumeService();
  third.configure({
    policy: "resume",
    unsettledPolicy: "resume",
    settleMs: 60_000,
  });
  third.attach(thirdDependency);
  await third.start();
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(third.view().items).toEqual([]);
  expect(thirdRunTurn).not.toHaveBeenCalled();
  expect(await sessions.history(sessionId)).toHaveLength(history.length);

  await third.stop();
}
