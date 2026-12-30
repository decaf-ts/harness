import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { CommandRegistry } from "../../../../src/backend/plugins/commands/CommandRegistry";
import type { CommandInvocation } from "../../../../src/backend/plugins/commands/types";
import { CommandDispatcherService } from "../../../../src/backend/server/services/CommandDispatcherService";
import {
  createGoalCommandHandler,
  GOAL_USAGE,
} from "../../../../src/backend/plugins/commands/handlers/goal.command";
import {
  createCompactCommandHandler,
  createFeedbackCommandHandler,
  createModelCommandHandler,
  createPermissionCommandHandler,
  createPlanCommandHandler,
} from "../../../../src/backend/plugins/commands/handlers/session.commands";
import { GoalError } from "../../../../src/backend/core/goal/errors";
import type { GoalView } from "../../../../src/backend/core/goal/types";
import {
  COMMAND_DONE_EVENT,
  COMMAND_RUN_EVENT,
  FEEDBACK_RECORD_EVENT,
  registerCommandEventTypes,
} from "../../../../src/shared/commands/types";
import { sessionEventTypes } from "../../../../src/shared/session/models";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { describe, it, expect, vi } from "vitest";

function invocation(
  rawInput: string,
  extra: Partial<CommandInvocation> = {}
): CommandInvocation {
  return {
    commandId: "harness.command.test",
    pluginId: "",
    name: "test",
    sessionId: "session-1",
    args: rawInput.trimStart(),
    rawInput,
    raw: `/test${rawInput}`,
    attachments: [],
    signal: new AbortController().signal,
    emit: () => undefined,
    ...extra,
  };
}

function goalView(overrides: Partial<GoalView> = {}): GoalView {
  return {
    id: "goal-1",
    revision: 2,
    objective: "ship it",
    phase: "active",
    maxGoalRounds: 3,
    roundsStarted: 1,
    createdAt: 1,
    updatedAt: 2,
    activation: "armed",
    ...overrides,
  };
}

function goalDependencies(current?: GoalView) {
  const goal = goalView();
  const next = { ...goal };
  const goals = {
    get: vi.fn(async () => current),
    create: vi.fn(async (_sessionId: string, request: { objective: string }) => ({
      ...next,
      revision: 1,
      objective: request.objective,
      phase: "active" as const,
      roundsStarted: 0,
      activation: "armed" as const,
    })),
    edit: vi.fn(
      async (
        _sessionId: string,
        _ref: { id: string; revision: number },
        request: { objective: string }
      ) => ({ ...next, revision: 3, objective: request.objective })
    ),
    pause: vi.fn(async () => ({
      ...next,
      revision: 3,
      phase: "paused" as const,
      activation: "disarmed" as const,
    })),
    resume: vi.fn(async () => ({ ...next, revision: 3 })),
    clear: vi.fn(async (_sessionId: string, ref: { id: string; revision: number }) => ({
      id: ref.id,
      revision: ref.revision + 1,
    })),
    clearCorrupt: vi.fn(async () => ({ id: "goal-1", revision: 3 })),
  };
  return { goals, goal };
}

describe("built-in first-party commands (unit)", () => {
  it("C25 goal grammar maps each input to its GoalService call", async () => {
    const empty = goalDependencies(undefined);
    const emptyHandler = createGoalCommandHandler({ goals: empty.goals });

    const usage = await emptyHandler(invocation(""));
    expect(usage).toEqual({
      kind: "success",
      text: `No goal is currently set.\n${GOAL_USAGE}`,
    });
    expect(empty.goals.get).toHaveBeenCalledWith("session-1");

    const created = await emptyHandler(invocation(" ship it"));
    expect(empty.goals.create).toHaveBeenCalledWith("session-1", {
      objective: "ship it",
    });
    expect(created.kind).toBe("success");
    expect(created.text).toContain("Goal created");
    expect(created.text).toContain("Objective: ship it");
    expect(created.text).toContain("Rounds: 0/3");
    expect(created.text).toContain("Activation: armed");
    expect(created.text).toContain(
      "Commands: /goal edit <objective>, /goal pause, /goal clear"
    );

    const pauseAfter = await emptyHandler(invocation(" pause after verification"));
    expect(empty.goals.create).toHaveBeenLastCalledWith("session-1", {
      objective: "pause after verification",
    });
    expect(pauseAfter.kind).toBe("success");

    const missingPause = await emptyHandler(invocation(" pause"));
    expect(missingPause).toEqual({
      kind: "error",
      text: `No goal is currently set; /goal pause requires one. ${GOAL_USAGE}`,
    });
    expect(empty.goals.pause).not.toHaveBeenCalled();

    const existing = goalDependencies(goalView());
    const handler = createGoalCommandHandler({ goals: existing.goals });

    const show = await handler(invocation(""));
    expect(show.kind).toBe("success");
    expect(show.text).toContain("Status: active");
    expect(show.text).toContain("Objective: ship it");
    expect(show.text).toContain("Rounds: 1/3");
    expect(show.text).toContain("Commands: /goal edit <objective>, /goal pause, /goal clear");

    const already = await handler(invocation(" another"));
    expect(already.kind).toBe("error");
    expect(already.text).toContain("already active");
    expect(existing.goals.create).not.toHaveBeenCalled();

    const edited = await handler(invocation(" edit new objective"));
    expect(existing.goals.edit).toHaveBeenCalledWith(
      "session-1",
      { id: "goal-1", revision: 2 },
      { objective: "new objective" }
    );
    expect(edited.text).toContain("Goal updated");
    expect(edited.text).toContain("Objective: new objective");

    const invalidEdit = await handler(invocation(" edit"));
    expect(invalidEdit.kind).toBe("error");
    expect(invalidEdit.text).toContain("Goal editing requires a replacement objective.");

    const paused = await handler(invocation(" pause"));
    expect(existing.goals.pause).toHaveBeenCalledWith("session-1", {
      id: "goal-1",
      revision: 2,
    });
    expect(paused.text).toContain("Goal paused");
    expect(paused.text).toContain("Status: paused");

    const resumed = await handler(invocation(" resume"));
    expect(existing.goals.resume).toHaveBeenCalledWith("session-1", {
      id: "goal-1",
      revision: 2,
    });
    expect(resumed.text).toContain("Goal resumed");

    const cleared = await handler(invocation(" clear"));
    expect(existing.goals.clear).toHaveBeenCalledWith("session-1", {
      id: "goal-1",
      revision: 2,
    });
    expect(cleared).toEqual({ kind: "success", text: "Goal cleared." });

    const stale = goalDependencies(goalView());
    stale.goals.pause.mockRejectedValueOnce(
      new GoalError("goal goal-1 revision 2 is stale", "GOAL_STALE_REVISION")
    );
    const staleResult = await createGoalCommandHandler({ goals: stale.goals })(
      invocation(" pause")
    );
    expect(staleResult).toEqual({
      kind: "error",
      text: "The goal command is not valid for the current state. Run /goal to view available commands.",
    });
    expect(staleResult.text).not.toContain("goal-1");
    expect(staleResult.text).not.toContain("revision 2");

    const corrupt = goalDependencies(goalView());
    const corruptError = new GoalError(
      "stored goal state is corrupt",
      "GOAL_STATE_CORRUPT"
    );
    corrupt.goals.pause.mockRejectedValueOnce(corruptError);
    await expect(
      createGoalCommandHandler({ goals: corrupt.goals })(invocation(" pause"))
    ).rejects.toBe(corruptError);

    const recoverable = goalDependencies(goalView());
    recoverable.goals.get.mockRejectedValueOnce(corruptError);
    const recovered = await createGoalCommandHandler({
      goals: recoverable.goals,
    })(invocation(" clear"));
    expect(recovered).toEqual({ kind: "success", text: "Goal cleared." });
    expect(recoverable.goals.clearCorrupt).toHaveBeenCalledWith("session-1");
  });

  it("C26 goal attachments become one user followup only on create or edit", async () => {
    const { goals } = goalDependencies(undefined);
    const attachments = {
      get: vi.fn(async () => ({ id: "a" })),
      composeUserMessage: vi.fn(
        async (input: { text?: string; attachmentIds: readonly string[] }) => ({
          id: "user-1",
          role: "user",
          content: [
            ...(input.text ? [{ type: "text", text: input.text }] : []),
            ...input.attachmentIds.map((id) => ({
              type: "text",
              text: `Attachment ${id}`,
            })),
          ],
        })
      ),
    };
    const sessions = { append: vi.fn(async () => ({ seq: 1 })) };
    const handler = createGoalCommandHandler({
      goals,
      attachments,
      sessions,
    });

    const created = await handler(
      invocation(" ship it", {
        attachments: [{ id: "a" }, { id: "b" }],
      })
    );
    expect(created.kind).toBe("success");
    expect(attachments.get).toHaveBeenCalledWith("a");
    expect(attachments.get).toHaveBeenCalledWith("b");
    expect(attachments.get.mock.invocationCallOrder[0]).toBeLessThan(
      goals.create.mock.invocationCallOrder[0]
    );
    expect(attachments.composeUserMessage).toHaveBeenCalledWith(
      {
        attachmentIds: ["a", "b"],
        text: "Reference attachments for the goal objective.",
      }
    );
    expect(sessions.append).toHaveBeenCalledTimes(1);
    const [sessionId, type, message] = sessions.append.mock.calls[0];
    expect(sessionId).toBe("session-1");
    expect(type).toBe("user/message");
    expect(message.content).toEqual([
      {
        type: "text",
        text: "Reference attachments for the goal objective.",
      },
      { type: "text", text: "Attachment a" },
      { type: "text", text: "Attachment b" },
    ]);

    sessions.append.mockClear();
    attachments.composeUserMessage.mockClear();
    goals.create.mockClear();
    const refused = await handler(
      invocation(" pause", { attachments: [{ id: "a" }] })
    );
    expect(refused).toEqual({
      kind: "error",
      text: "Attachments only accompany a goal objective: /goal <objective> or /goal edit <objective>.",
    });
    expect(goals.create).not.toHaveBeenCalled();
    expect(goals.pause).not.toHaveBeenCalled();
    expect(attachments.composeUserMessage).not.toHaveBeenCalled();
    expect(sessions.append).not.toHaveBeenCalled();

    const editDeps = goalDependencies(goalView());
    const editSessions = { append: vi.fn(async () => ({ seq: 2 })) };
    const edited = await createGoalCommandHandler({
      goals: editDeps.goals,
      attachments,
      sessions: editSessions,
    })(invocation(" edit revised", { attachments: [{ id: "a" }] }));
    expect(edited.kind).toBe("success");
    expect(editDeps.goals.edit).toHaveBeenCalled();
    expect(editSessions.append).toHaveBeenCalledTimes(1);
  });

  it("C27 compact reports savings and returns the dsh usage and unavailable texts", async () => {
    const compaction = {
      compact: vi.fn(async () => ({
        compacted: true,
        coveredMessageCount: 3,
        tokensBefore: 120,
        tokensAfter: 45,
        event: { seq: 9 },
      })),
    };
    const sessions = { isTurnRunning: vi.fn(() => false) };
    const handler = createCompactCommandHandler({ compaction, sessions });

    const compacted = await handler(invocation(""));
    expect(compaction.compact).toHaveBeenCalledWith("session-1", {
      reason: "manual",
    });
    expect(compacted).toEqual({
      kind: "success",
      text: "Compacted 3 history items (~75 tokens).",
      sourceEventSeq: 9,
    });

    compaction.compact.mockResolvedValueOnce({
      compacted: false,
      tokensBefore: 10,
      tokensAfter: 10,
    });
    expect(await handler(invocation(""))).toEqual({
      kind: "success",
      text: "No compactable history yet.",
    });

    expect(await handler(invocation(" x"))).toEqual({
      kind: "error",
      text: "Usage: /compact (no arguments)",
    });

    compaction.compact.mockClear();
    sessions.isTurnRunning.mockReturnValueOnce(true);
    expect(await handler(invocation(""))).toEqual({
      kind: "error",
      text: "Compaction is unavailable because this process has an active compaction, or the agent is not idle.",
    });
    expect(compaction.compact).not.toHaveBeenCalled();
  });

  it("C28 feedback records the literal trimmed remark", async () => {
    const sessions = { append: vi.fn(async () => ({ seq: 5 })) };
    const handler = createFeedbackCommandHandler({ sessions });

    const result = await handler(invocation(" /plan felt slow "));
    expect(result).toEqual({
      kind: "success",
      text: "Feedback recorded for session session-1",
    });
    expect(sessions.append).toHaveBeenCalledWith(
      "session-1",
      FEEDBACK_RECORD_EVENT,
      { source: "command", description: "/plan felt slow" }
    );

    sessions.append.mockClear();
    const blank = await handler(invocation("   "));
    expect(blank).toEqual({
      kind: "error",
      text: "Feedback text is required. Usage: /feedback <text>",
    });
    expect(sessions.append).not.toHaveBeenCalled();
  });

  it("C30 plan toggles and sets plan mode", async () => {
    let active = false;
    const planMode = {
      isActive: vi.fn(async () => active),
      set: vi.fn(async (_sessionId: string, next: boolean) => {
        active = next;
        return next ? "entered" : "exited";
      }),
    };
    const handler = createPlanCommandHandler({ planMode });

    expect(await handler(invocation(""))).toEqual({
      kind: "success",
      text: "Plan mode on",
    });
    expect(active).toBe(true);
    expect(await handler(invocation(""))).toEqual({
      kind: "success",
      text: "Plan mode off",
    });
    expect(active).toBe(false);
    expect(await handler(invocation(" on"))).toEqual({
      kind: "success",
      text: "Plan mode on",
    });
    expect(active).toBe(true);
    expect(await handler(invocation(" off"))).toEqual({
      kind: "success",
      text: "Plan mode off",
    });
    expect(active).toBe(false);
    expect(await handler(invocation(" maybe"))).toEqual({
      kind: "error",
      text: "Usage: /plan [on|off]",
    });
  });

  it("C31 permission applies a preset and rejects unknown ids", async () => {
    const permissionPresets = {
      names: ["read-only", "workspace-write", "danger-full-access"],
      current: vi.fn(async () => "workspace-write"),
      select: vi.fn(async () => ({
        sessionId: "session-1",
        preset: "read-only",
        updatedAt: 1,
      })),
    };
    const handler = createPermissionCommandHandler({ permissionPresets });

    const applied = await handler(invocation(" read-only"));
    expect(permissionPresets.select).toHaveBeenCalledWith(
      "session-1",
      "read-only"
    );
    expect(applied).toEqual({ kind: "success", text: "preset read-only" });

    permissionPresets.select.mockClear();
    const rejected = await handler(invocation(" nope"));
    expect(rejected.kind).toBe("error");
    expect(rejected.text).toContain('unknown preset "nope"');
    expect(rejected.text).toContain(
      "read-only, workspace-write, danger-full-access"
    );
    expect(permissionPresets.select).not.toHaveBeenCalled();

    const current = await handler(invocation(""));
    expect(current).toEqual({
      kind: "success",
      text: "current preset workspace-write (available: read-only, workspace-write, danger-full-access)",
    });
  });

  it("C32 model selects a known id and rejects unknown ids", async () => {
    const llm = {
      providers: () => [
        { id: "mock", models: ["mock-model", "shared"] },
        { id: "deepseek", models: ["deepseek-flash", "shared"] },
      ],
    };
    const sessions = {
      getSession: vi.fn(async () => ({
        provider: "mock",
        model: "mock-model",
      })),
      updateSession: vi.fn(async () => ({})),
    };
    const handler = createModelCommandHandler({ llm, sessions });

    const selected = await handler(invocation(" deepseek-flash"));
    expect(sessions.updateSession).toHaveBeenCalledWith("session-1", {
      provider: "deepseek",
      model: "deepseek-flash",
    });
    expect(selected).toEqual({
      kind: "success",
      text: "Model: deepseek/deepseek-flash",
    });

    sessions.updateSession.mockClear();
    const shared = await handler(invocation(" shared"));
    expect(sessions.updateSession).toHaveBeenCalledWith("session-1", {
      provider: "mock",
      model: "shared",
    });
    expect(shared).toEqual({ kind: "success", text: "Model: mock/shared" });

    sessions.getSession.mockResolvedValue({
      provider: "deepseek",
      model: "deepseek-flash",
    });
    sessions.updateSession.mockClear();
    await handler(invocation(" shared"));
    expect(sessions.updateSession).toHaveBeenCalledWith("session-1", {
      provider: "deepseek",
      model: "shared",
    });

    sessions.updateSession.mockClear();
    const unknown = await handler(invocation(" missing"));
    expect(unknown).toEqual({
      kind: "error",
      text: 'Unknown model "missing".',
    });
    expect(sessions.updateSession).not.toHaveBeenCalled();
  });

  it("C35 secrets are redacted from command input and result", async () => {
    const token = "sk-abc1234567890abcdef";
    const commands = new CommandRegistry();
    const log = {
      append: vi.fn(
        async (
          sessionId: string,
          type: string,
          payload: Record<string, any>
        ) => {
          events.push({ sessionId, type, payload });
          return { sessionId, type, payload, seq: events.length };
        }
      ),
      getSession: vi.fn(async (sessionId: string) => ({ sessionId })),
      history: vi.fn(async () => []),
      assertDeviceMayWrite: vi.fn(async () => undefined),
    };
    const events: Array<{
      sessionId: string;
      type: string;
      payload: Record<string, any>;
    }> = [];
    const contributions = [
      {
        kind: "command",
        id: "harness.command.feedback",
        description: "Record feedback about this session",
        data: {
          name: "feedback",
          definitionId: "harness.command.feedback",
          input: { hint: "<text>" },
        },
      },
      {
        kind: "command",
        id: "demo.echo",
        description: "Echo input",
        data: { name: "echo", input: { hint: "<text>" } },
      },
    ];
    commands.register(
      {
        id: "harness.command.feedback",
        run: createFeedbackCommandHandler({ sessions: log }),
        recordInput: false,
      },
      {}
    );
    commands.register(
      { id: "demo.echo", run: ({ rawInput }) => ({ kind: "success", text: rawInput }) },
      {}
    );
    const dispatcher = new CommandDispatcherService({
      contributions: {
        contributionsOfKind: (kind: string) =>
          contributions.filter((entry) => entry.kind === kind),
      },
      loader: {
        commands,
        status: async () => [],
      },
      sessions: log,
    } as any);

    const feedback = await dispatcher.executeLine(
      "session-1",
      `/feedback key ${token}`
    );
    expect(feedback.result).toEqual({
      kind: "success",
      text: "Feedback recorded for session session-1",
    });
    expect(log.assertDeviceMayWrite).toHaveBeenCalledWith("session-1");
    const feedbackRecord = events.find(
      (event) => event.type === FEEDBACK_RECORD_EVENT
    );
    expect(feedbackRecord?.payload).toEqual({
      source: "command",
      description: "key [REDACTED]",
    });
    const feedbackRun = events.find((event) => event.type === COMMAND_RUN_EVENT);
    expect("rawInput" in (feedbackRun?.payload ?? {})).toBe(false);
    for (const event of events) {
      expect(JSON.stringify(event)).not.toContain(token);
    }

    events.length = 0;
    const longToken = `sk-${"a".repeat(24)}`;
    const echo = await dispatcher.executeLine(
      "session-1",
      `/echo key ${longToken}`
    );
    expect(echo.result).toEqual({ kind: "success", text: " key [REDACTED]" });
    const run = events.find((event) => event.type === COMMAND_RUN_EVENT);
    const done = events.find((event) => event.type === COMMAND_DONE_EVENT);
    expect(run?.payload.rawInput).toBe(" key [REDACTED]");
    expect(done?.payload.result).toEqual({
      kind: "success",
      text: " key [REDACTED]",
    });
    for (const event of events) {
      expect(JSON.stringify(event)).not.toContain(longToken);
    }
  });

  it("C38 command and feedback events never reach the model request", async () => {
    const disposeTypes = registerCommandEventTypes();
    const alias = `commands-projection-${randomUUID()}`;
    const sessions = new SessionLogService();
    try {
      expect(sessionEventTypes.get(COMMAND_RUN_EVENT)?.messageRole).toBeUndefined();
      expect(sessionEventTypes.get(COMMAND_DONE_EVENT)?.messageRole).toBeUndefined();
      expect(sessionEventTypes.get(FEEDBACK_RECORD_EVENT)?.messageRole).toBeUndefined();
      await sessions.initialize({ adapter: "ram", alias });
      const session = await sessions.createSession({ title: "projection" });
      await sessions.append(session.sessionId, "user/message", {
        id: "user-1",
        role: "user",
        content: "hello model",
      });
      await sessions.append(session.sessionId, COMMAND_RUN_EVENT, {
        commandId: "cmd-1",
        name: "feedback",
        rawInput: "hidden-command-input",
      });
      await sessions.append(session.sessionId, COMMAND_DONE_EVENT, {
        commandId: "cmd-1",
        result: { kind: "success", text: "hidden-command-result" },
      });
      await sessions.append(session.sessionId, FEEDBACK_RECORD_EVENT, {
        source: "command",
        description: "hidden-feedback-description",
      });

      const messages = await sessions.deriveMessages(session.sessionId);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({ role: "user", content: "hello model" });
      const serialized = JSON.stringify(messages);
      expect(serialized).not.toContain("hidden-command-input");
      expect(serialized).not.toContain("hidden-command-result");
      expect(serialized).not.toContain("hidden-feedback-description");
    } finally {
      disposeTypes();
      try {
        Adapter.unregister(alias);
      } catch {
        // adapter already released
      }
    }
  });
});
