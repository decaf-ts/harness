import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { GoalService } from "../../../../src/backend/core/goal/GoalService";
import { GoalRoundDriverService } from "../../../../src/backend/core/goal/GoalRoundDriverService";
import {
  removeDir,
  tempDir,
  waitFor,
} from "../../../unit/core/tools/support";
import { afterEach, describe, expect, it } from "vitest";

interface FsAdapterLike {
  writeRecord(
    tableName: string,
    id: unknown,
    record: Record<string, any>
  ): Promise<void>;
}

describe("integration: goal pause starts inside the session append queue", () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()?.();
  });

  it("pauses while a goal round message is being written without corrupting the log", async () => {
    const root = await tempDir("harness-goal-pause-fs-");
    const alias = `harness-goal-pause-fs-${randomUUID()}`;
    const bus = new EventBus();
    bus.clear();
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias });
    cleanups.push(async () => {
      bus.clear();
      Adapter.unregister(alias);
      await removeDir(root);
    });
    const tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const selector = new LlmSelector();
    await selector.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
    });
    const mock = selector.providerService as MockLlmService;
    const loop = new AgentLoopService();
    const goals = new GoalService();
    const disposeGoals = goals.initialize({ sessions, bus });
    cleanups.push(disposeGoals);
    const driver = new GoalRoundDriverService();
    const disposeDriver = driver.initialize({
      goals,
      agents: loop,
      sessions,
      bus,
    });
    cleanups.push(disposeDriver);
    const session = await sessions.createSession({
      title: "goal pause race",
      provider: "mock",
      model: "mock-model",
    });
    const sessionId = session.sessionId;
    await new Promise<void>((resolve) => {
      const dispose = bus.register("agent/created", "emit", () => {
        dispose();
        resolve();
      });
      loop.createAgent({ sessionId, model: "mock-model" });
    });
    mock.enqueue({ text: "round one answer", finishReason: "stop" });

    const adapter = Adapter.get(alias) as unknown as FsAdapterLike;
    const original = adapter.writeRecord.bind(adapter);
    let reached!: () => void;
    const reachedRoundWrite = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let release!: () => void;
    const roundWriteGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let blocked = false;
    adapter.writeRecord = async (tableName, id, record) => {
      if (
        !blocked &&
        record?.type === "user/message" &&
        record?.payload?.source?.kind === "goal"
      ) {
        blocked = true;
        reached();
        await roundWriteGate;
      }
      return original(tableName, id, record);
    };
    cleanups.push(async () => {
      adapter.writeRecord = original;
      release();
    });

    const goal = await goals.create(sessionId, {
      objective: "pause at round start",
      maxGoalRounds: 3,
    });
    await Promise.race([
      reachedRoundWrite,
      new Promise<void>((_, reject) =>
        setTimeout(
          () => reject(new Error("goal round message was never written")),
          5000
        )
      ),
    ]);
    const pause = goals
      .pause(sessionId, { id: goal.id, revision: goal.revision })
      .then(() => "paused" as const);
    let pauseSettled = false;
    void pause.then(() => {
      pauseSettled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(pauseSettled).toBe(false);
    release();
    await pause;
    const paused = await waitFor(
      () => goals.getFresh(sessionId),
      (view) => view?.phase === "paused",
      5000
    );
    expect(paused.roundsStarted).toBe(1);
    expect(paused.activation).toBe("disarmed");
    const replay = await goals.replay(sessionId);
    expect(replay.goal?.phase).toBe("paused");
    await waitFor(
      async () =>
        (await sessions.history(sessionId)).filter(
          (event) => event.type === "turn/end"
        ).length,
      (count) => count >= 1,
      5000
    );
    const events = await sessions.history(sessionId);
    expect(
      events.filter(
        (event) =>
          event.type === "user/message" &&
          (event.payload as Record<string, any>).source?.kind === "goal"
      )
    ).toHaveLength(1);
  });
});
