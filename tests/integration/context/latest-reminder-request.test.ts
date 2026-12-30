import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Context } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  LATEST_REMINDER_EVENT_TYPE,
  LATEST_REMINDER_SOURCE,
  registerContextLoaders,
  type ContextWiringTarget,
} from "../../../src/backend/core/context/index";
import {
  FakeSubagentLlm,
  bootSubagentGraph,
  teardownSubagentGraph,
  type SubagentTestGraph,
} from "../../unit/core/subagent/support";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: latest-reminder context line reaches the LlmRequest", () => {
  const reporter = installReporter("integration-latest-reminder-request");
  const roots: string[] = [];
  const effects: Array<() => void> = [];
  let workspaceRoot: string;
  let graph: SubagentTestGraph;
  let llm: FakeSubagentLlm;
  let sessionId: string;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-latest-reminder-request-");
    roots.push(workspaceRoot);
    llm = new FakeSubagentLlm("assistant reply");
    graph = await bootSubagentGraph({
      llm,
      alias: `harness-latest-reminder-request-${randomUUID()}`,
    });

    const target: ContextWiringTarget = {
      context: new Context(),
      bus: graph.bus,
      sessions: graph.sessions,
      prompts: graph.prompts,
      effect: (dispose: () => void) => {
        effects.push(dispose);
      },
    };

    await registerContextLoaders(target, {
      workspaceRoot,
      timeZone: "UTC",
      enableInstructions: false,
      enableTimeContext: false,
      enableFileReferenceContext: false,
      latestReminder: { language: "en" },
    });

    const session = await graph.sessions.createSession({
      title: "latest reminder request",
      model: "mock-model",
    });
    sessionId = session.sessionId;
  });

  afterEach(async () => {
    while (effects.length) {
      try {
        effects.pop()?.();
      } catch {
        // Disposal is best-effort during teardown.
      }
    }
    teardownSubagentGraph(graph);
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "appends the reminder to the request and records one event per user message",
    async () => {
      const report = newReport();

      await graph.agents.runTurn(sessionId, "first question", {
        llm,
        model: "mock-model",
      });
      await graph.agents.runTurn(sessionId, "second question", {
        llm,
        model: "mock-model",
      });

      report.assertToBe(2, llm.requests.length, "one LLM request per turn");

      for (const [index, request] of llm.requests.entries()) {
        const reminders = (request.messages ?? []).filter(
          (message) => message.source === LATEST_REMINDER_SOURCE
        );
        report.assertToBeGreaterThanOrEqual(
          1,
          reminders.length,
          `turn ${index + 1} request carries a reminder`
        );
        const reminder = reminders[reminders.length - 1];
        report.assertToBe(
          "system",
          reminder.role,
          `turn ${index + 1} reminder role`
        );
        report.assertToContain(
          String(reminder.content),
          "<system-reminder>",
          `turn ${index + 1} reminder opens the frame`
        );
        report.assertToContain(
          String(reminder.content),
          "</system-reminder>",
          `turn ${index + 1} reminder closes the frame`
        );
      }

      const history = await graph.sessions.history(sessionId);
      const userMessages = history.filter(
        (event) => event.type === "user/message"
      );
      const reminders = history.filter(
        (event) => event.type === LATEST_REMINDER_EVENT_TYPE
      );

      report.assertToBe(2, userMessages.length, "two user messages recorded");
      report.assertToBe(
        userMessages.length,
        reminders.length,
        "exactly one reminder event per user message"
      );

      for (const event of reminders) {
        const payload = event.payload as Record<string, any>;
        const userId = payload.messageId;
        report.assertToBeTruthy(userId, "reminder payload names a user message");
        report.assertToBe(
          true,
          userMessages.some((user) => (user.payload as any)?.id === userId),
          "reminder points at a recorded user message"
        );
        report.assertToContain(
          String(payload.message?.content),
          payload.line,
          "durable message carries the rendered line"
        );
        report.assertToBe(
          LATEST_REMINDER_SOURCE,
          payload.source,
          "durable reminder source tag"
        );
      }

      await submitReport(reporter, report, {
        status: 200,
        data: {
          userMessages: userMessages.length,
          reminders: reminders.map((event) => (event.payload as any).line),
          requestReminderCounts: llm.requests.map(
            (request) =>
              (request.messages ?? []).filter(
                (message) => message.source === LATEST_REMINDER_SOURCE
              ).length
          ),
        },
      });
    }
  );

  void itReportsOnFailure(
    "coexists with a waterfall agent/request handler while the reminder still lands via agent/request-context",
    async () => {
      const report = newReport();
      let handlerRan = 0;
      let registrationError: unknown;
      let dispose: (() => void) | undefined;
      try {
        dispose = graph.bus.register<Record<string, any>>(
          "agent/request",
          "waterfall",
          (request, next) => {
            handlerRan += 1;
            return next({
              ...request,
              messages: [...(request.messages ?? [])],
            });
          }
        );
      } catch (error) {
        registrationError = error;
      }
      report.assertToBe(
        undefined,
        registrationError,
        "waterfall handler on agent/request registers without a serial binding conflict"
      );
      report.assertToBe(
        "function",
        typeof dispose,
        "registration returned a disposer"
      );
      report.assertToBe(
        1,
        graph.bus.handlerCount("agent/request"),
        "exactly one waterfall handler bound to agent/request"
      );

      try {
        await graph.agents.runTurn(sessionId, "waterfall coexistence question", {
          llm,
          model: "mock-model",
        });
      } finally {
        dispose?.();
      }

      report.assertToBe(1, handlerRan, "waterfall handler ran during the turn");
      report.assertToBe(1, llm.requests.length, "one LLM request for the turn");

      const request = llm.requests[0];
      const reminders = (request.messages ?? []).filter(
        (message) => message.source === LATEST_REMINDER_SOURCE
      );
      report.assertToBeGreaterThanOrEqual(
        1,
        reminders.length,
        "reminder still reaches the request via agent/request-context"
      );
      const reminder = reminders[reminders.length - 1];
      report.assertToBe(
        "system",
        reminder.role,
        "reminder reaching the request is a system message"
      );
      report.assertToContain(
        String(reminder.content),
        "<system-reminder>",
        "reminder opens the frame"
      );
      report.assertToContain(
        String(reminder.content),
        "</system-reminder>",
        "reminder closes the frame"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { handlerRan, reminder },
      });
    }
  );
});
