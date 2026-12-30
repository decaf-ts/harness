import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  waitFor,
} from "../../unit/core/tools/support";
import {
  openSseStream,
  postJson,
  request,
  serverUrl,
  sessionsApi,
  bootHarness,
} from "./server-support";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { PlanModeService } from "../../../src/backend/core/plan/PlanModeService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  PLAN_APPROVE_LABEL,
  PLAN_KEEP_PLANNING_LABEL,
  PLAN_REVIEW_ID,
} from "../../../src/backend/core/plan/types";
import { afterAll, beforeAll, describe, vi } from "vitest";

const root = mkdtempSync(join(tmpdir(), "harness-core-questions-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-core-questions-ws-"));

const AUTH_ENV_KEYS = [
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__APPROVAL__ACTOR",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP__SECRET",
];
const previousAuthEnv = new Map(
  AUTH_ENV_KEYS.map((name) => [name, process.env[name]])
);
for (const name of AUTH_ENV_KEYS) delete process.env[name];

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

describe("harness server integration: core questions and plan review, terminal plugin off", () => {
  const reporter = installReporter("integration-server-core-questions");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "core-questions", root } as any,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    for (const name of AUTH_ENV_KEYS) {
      const value = previousAuthEnv.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await removeDir(root);
    await removeDir(workspaceRoot);
  });

  async function createSession(title: string): Promise<string> {
    const created = await postJson<Record<string, any>>(
      `${baseUrl}/sessions`,
      { title }
    );
    expect(created.status).toBe(201);
    return created.body.sessionId as string;
  }

  async function eventsOf(sessionId: string): Promise<Array<Record<string, any>>> {
    const events = await request<Array<Record<string, any>>>(
      `${baseUrl}/sessions/${sessionId}/events`
    );
    expect(events.status).toBe(200);
    return events.body;
  }

  async function pendingOf(sessionId: string): Promise<Array<Record<string, any>>> {
    return (await pendingResponse(sessionId)).body;
  }

  async function pendingResponse(
    sessionId: string
  ): Promise<{ status: number; body: Array<Record<string, any>> }> {
    return request<Array<Record<string, any>>>(
      `${baseUrl}/interactions?sessionId=${sessionId}`
    );
  }

  void itReportsOnFailure(
    "STEP 1 - with the terminal plugin off the agent asks, the page lists, the user answers and the turn goes on",
    async () => {
      const report = newReport();
      const terminalOff = await request(`${baseUrl}/terminal/interactions`);
      report.assertToBe(404, terminalOff.status, "terminal plugin routes absent");
      report.assertToBe(
        true,
        (await pendingResponse("any")).status === 200,
        "core interaction list route stays mounted"
      );

      const aliasOffer = await Service.get<any>("harness-prompts").assemble({
        toolNames: ["ask_user_question"],
      });
      report.assertToBe(
        true,
        aliasOffer.tools.some((tool: { name?: string }) => tool.name === "ask_user"),
        "toolNames keeps a tool listed under its hidden alias"
      );

      const sessionId = await createSession("core question e2e");
      const llm = Service.get<MockLlmService>("harness-llm-mock");
      llm.enqueue({
        toolCalls: [
          {
            id: "ask-1",
            name: "ask_user",
            arguments: JSON.stringify({
              questions: [
                {
                  question: "Which colour?",
                  options: [{ label: "red" }, { label: "blue" }],
                },
                { question: "Any notes?", header: "Notes" },
              ],
            }),
          },
        ],
        finishReason: "tool-calls",
      });
      llm.enqueue({ text: "done", finishReason: "stop" });
      const sent = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
        content: "ask me",
      });
      report.assertToBeLessThan(300, sent.status, "message accepted");

      const rows = await waitFor(
        () => pendingOf(sessionId),
        (body) => Array.isArray(body) && body.length === 1
      );
      const pending = rows[0];
      report.assertToBe("question", pending.kind, "interaction kind");
      report.assertToBe("pending", pending.status, "interaction pending");
      report.assertToBe(2, pending.payload?.questions?.length, "questions carried");

      // A reloaded page reads the pending question again.
      const reloaded = await pendingOf(sessionId);
      report.assertToBe(pending.id, reloaded[0]?.id, "reload lists the same pending interaction");
      const read = await request<Record<string, any>>(
        `${baseUrl}/interactions/${pending.id}`
      );
      report.assertToBe(200, read.status, "read snapshot status");
      report.assertToBe(pending.id, read.body.id, "read snapshot id");

      const answered = await postJson<Record<string, any>>(
        `${baseUrl}/interactions/${pending.id}/answer`,
        {
          answer: {
            answers: [
              { selected: ["blue"] },
              { selected: [], custom: "shipped" },
            ],
          },
        }
      );
      report.assertToBe(201, answered.status, "answer status");
      report.assertToBe("answered", answered.body.status, "answer settled");

      await (await sessionsApi(server)).whenIdle(sessionId);
      report.assertToBe(0, (await pendingOf(sessionId)).length, "nothing pending after answer");

      const events = await eventsOf(sessionId);
      const types = events.map((event) => event.type);
      report.assertToBeGreaterThanOrEqual(0, types.indexOf("interaction/question"), "interaction/question persisted");
      report.assertToBeGreaterThanOrEqual(0, types.indexOf("interaction/answer"), "interaction/answer persisted");
      report.assertToBeGreaterThanOrEqual(0, types.indexOf("tool/result"), "tool/result persisted");
      report.assertToBe(true, types.indexOf("interaction/question") < types.indexOf("interaction/answer"), "question precedes answer");
      const result = events
        .filter((event) => event.type === "tool/result")
        .map((event) => event.payload?.result)
        .find((entry) => entry?.name === "ask_user");
      report.assertToBe(false, result?.isError, "ask_user result isError");
      report.assertToContain(result?.content ?? "", "shipped", "answers returned to the model");
      report.assertToBeDefined(
        result?.meta?.answers,
        "tool result carries the ordered answers"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { pending, answered: answered.body, result, types },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a plan review shows the plan whole, approves, and refuses with a comment",
    async () => {
      const report = newReport();
      const planMode = Service.get<PlanModeService>("harness-plan-mode");
      const llm = Service.get<MockLlmService>("harness-llm-mock");
      const plan = "# Plan\n\n1. Inspect the workspace.\n2. Apply the change.";

      const approvedSession = await createSession("plan approve");
      await planMode.set(approvedSession, true);
      llm.enqueue({
        toolCalls: [
          {
            id: "exit-approve",
            name: "exit_plan_mode",
            arguments: JSON.stringify({ plan }),
          },
        ],
        finishReason: "tool-calls",
      });
      llm.enqueue({ text: "carrying out", finishReason: "stop" });
      await postJson(`${baseUrl}/sessions/${approvedSession}/messages`, {
        content: "plan it",
      });
      const [approvedQuestion] = await waitFor(
        () => pendingOf(approvedSession),
        (body) => Array.isArray(body) && body.length === 1
      );
      const question = approvedQuestion.payload.questions[0];
      report.assertToBe(PLAN_REVIEW_ID, question.id, "plan review question id");
      report.assertToContain(question.question, plan, "plan shown whole in the question");
      report.assertToEqual(
        [PLAN_APPROVE_LABEL, PLAN_KEEP_PLANNING_LABEL],
        question.options.map((option: { label: string }) => option.label),
        "review options"
      );
      const approved = await postJson<Record<string, any>>(
        `${baseUrl}/interactions/${approvedQuestion.id}/answer`,
        {
          answer: {
            answers: [
              { id: PLAN_REVIEW_ID, selected: [PLAN_APPROVE_LABEL] },
            ],
          },
        }
      );
      report.assertToBe(201, approved.status, "approve status");
      report.assertToBe("answered", approved.body.status, "approve settled");
      await (await sessionsApi(server)).whenIdle(approvedSession);
      const approvedResult = (await eventsOf(approvedSession))
        .filter((event) => event.type === "tool/result")
        .map((event) => event.payload?.result)
        .find((entry) => entry?.name === "exit_plan_mode");
      report.assertToBe(false, approvedResult?.isError, "approved plan isError");
      report.assertToContain(approvedResult?.content ?? "", "Plan approved", "approval content");
      report.assertToEqual(
        { active: false, entered: true },
        await planMode.get(approvedSession),
        "plan mode exited after approval"
      );

      const refusedSession = await createSession("plan refuse");
      await planMode.set(refusedSession, true);
      llm.enqueue({
        toolCalls: [
          {
            id: "exit-refuse",
            name: "exit_plan_mode",
            arguments: JSON.stringify({ plan }),
          },
        ],
        finishReason: "tool-calls",
      });
      llm.enqueue({ text: "revising", finishReason: "stop" });
      await postJson(`${baseUrl}/sessions/${refusedSession}/messages`, {
        content: "plan it again",
      });
      const [refusedQuestion] = await waitFor(
        () => pendingOf(refusedSession),
        (body) => Array.isArray(body) && body.length === 1
      );
      const refused = await postJson<Record<string, any>>(
        `${baseUrl}/interactions/${refusedQuestion.id}/answer`,
        {
          answer: {
            answers: [
              {
                id: PLAN_REVIEW_ID,
                selected: [PLAN_KEEP_PLANNING_LABEL],
                custom: "Add a rollback step",
              },
            ],
          },
        }
      );
      report.assertToBe(201, refused.status, "refuse status");
      await (await sessionsApi(server)).whenIdle(refusedSession);
      const refusedResult = (await eventsOf(refusedSession))
        .filter((event) => event.type === "tool/result")
        .map((event) => event.payload?.result)
        .find((entry) => entry?.name === "exit_plan_mode");
      report.assertToBe(true, refusedResult?.isError, "refused plan isError");
      report.assertToBe(
        "PLAN_REVISION_REQUESTED",
        refusedResult?.error?.code,
        "refusal error code"
      );
      report.assertToContain(
        refusedResult?.content ?? "",
        "Add a rollback step",
        "comment reaches the agent"
      );
      report.assertToEqual(
        { active: true, entered: true },
        await planMode.get(refusedSession),
        "plan mode stays active on refusal"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          question,
          approved: approvedResult,
          refused: refusedResult,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - two answers race, one wins; cancel, unauthenticated questions and guarded approvals",
    async () => {
      const report = newReport();
      const registry = Service.get<ToolRegistry>("harness-tools");
      const interactions = Service.get<InteractionService>("harness-interactions");

      const raceSession = await createSession("two answers");
      const race = registry.execute(raceSession, [
        {
          id: "race-ask",
          name: "ask_user",
          args: { questions: [{ question: "Which?" }] },
        },
      ]);
      const [racePending] = await waitFor(
        () => interactions.listPending(raceSession),
        (rows) => rows.length === 1
      );
      const submission = {
        answer: { answers: [{ selected: [], custom: "winner" }] },
      };
      const answers = await Promise.all(
        [0, 1].map(() =>
          postJson<Record<string, any>>(
            `${baseUrl}/interactions/${racePending.id}/answer`,
            submission
          )
        )
      );
      report.assertToEqual(
        [201, 409],
        answers.map((entry) => entry.status).sort(),
        "one answer wins and one conflicts"
      );
      await race;
      report.assertToBe(0, (await interactions.listPending(raceSession)).length, "nothing pending after race");

      const cancelSession = await createSession("cancel question");
      const cancelled = registry.execute(cancelSession, [
        {
          id: "cancel-ask",
          name: "ask_user",
          args: { questions: [{ question: "Cancel me?" }] },
        },
      ]);
      const [cancelPending] = await waitFor(
        () => interactions.listPending(cancelSession),
        (rows) => rows.length === 1
      );
      const cancelledResponse = await postJson<Record<string, any>>(
        `${baseUrl}/interactions/${cancelPending.id}/cancel`,
        { reason: "cancelled by the user" }
      );
      report.assertToBe(201, cancelledResponse.status, "cancel status");
      report.assertToBe("cancelled", cancelledResponse.body.status, "cancel settled");
      const [cancelResult] = await cancelled;
      report.assertToBe(true, cancelResult.isError, "cancelled tool isError");
      report.assertToBe("ASK_CANCELLED", cancelResult.error?.code, "cancelled tool code");

      // A question stays unauthenticated even with a human credential configured.
      process.env.HARNESS__APPROVAL__TOKEN = "core-questions-approval-token";
      process.env.HARNESS__APPROVAL__ACTOR = "core-questions-human";
      try {
        const unauthenticated = registry.execute(cancelSession, [
          {
            id: "open-ask",
            name: "ask_user",
            args: { questions: [{ question: "Without credentials?" }] },
          },
        ]);
        const [openPending] = await waitFor(
          () => interactions.listPending(cancelSession),
          (rows) => rows.length === 1
        );
        const answered = await postJson<Record<string, any>>(
          `${baseUrl}/interactions/${openPending.id}/answer`,
          { answer: { answers: [{ selected: ["yes"] }] } }
        );
        report.assertToBe(201, answered.status, "unauthenticated question answer status");
        await unauthenticated;

        const [approval] = await Promise.all([
          interactions.create({
            sessionId: cancelSession,
            kind: "approval",
            payload: { toolName: "shell" },
          }),
        ]);
        const unguarded = await postJson<Record<string, any>>(
          `${baseUrl}/interactions/${approval.id}/answer`,
          { answer: { approved: true } }
        );
        report.assertToBe(401, unguarded.status, "approval answer requires credential");
        const guessed = await postJson<Record<string, any>>(
          `${baseUrl}/interactions/${approval.id}/cancel`,
          { reason: "nope" }
        );
        report.assertToBe(401, guessed.status, "approval cancel requires credential");
        const guarded = await postJson<Record<string, any>>(
          `${baseUrl}/interactions/${approval.id}/answer`,
          { answer: { approved: true } },
          { "x-harness-approval-token": "core-questions-approval-token" }
        );
        report.assertToBe(201, guarded.status, "guarded approval answer status");
        report.assertToBe("approved", guarded.body.status, "guarded approval settled");
        report.assertToBe(
          "core-questions-human",
          guarded.body.actor,
          "approval records the server-derived actor"
        );
        report.assertToBeDefined(
          guarded.body.credentialSource,
          "approval records the credential source"
        );
      } finally {
        delete process.env.HARNESS__APPROVAL__TOKEN;
        delete process.env.HARNESS__APPROVAL__ACTOR;
      }

      await submitReport(reporter, report, {
        status: 200,
        data: {
          raceStatuses: answers.map((entry) => entry.status),
          cancelled: cancelledResponse.body,
          cancelResult,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - literal SSE streams under /interactions win over the :id snapshot route",
    async () => {
      const report = newReport();
      const root = await openSseStream(`${baseUrl}/interactions/stream`);
      const prefixed = await openSseStream(
        `${baseUrl}/sse/interactions/stream?sessionId=any`
      );
      try {
        report.assertToBe(200, root.response.status, "root interactions stream status");
        report.assertToContain(
          root.response.headers.get("content-type") ?? "",
          "text/event-stream",
          "root interactions stream content type"
        );
        report.assertToBe(200, prefixed.response.status, "prefixed interactions stream status");
        report.assertToContain(
          prefixed.response.headers.get("content-type") ?? "",
          "text/event-stream",
          "prefixed interactions stream content type"
        );
      } finally {
        await root.close();
        await prefixed.close();
      }
      const snapshot = await request<Record<string, any>>(
        `${baseUrl}/interactions/not-a-real-interaction`
      );
      report.assertToBe(404, snapshot.status, "unknown interaction still maps to 404");
      await submitReport(reporter, report, {
        status: 200,
        data: { root: root.response.status, prefixed: prefixed.response.status },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - an old session with terminal/question, terminal/answer and ask_user_question rows still reads as today",
    async () => {
      const report = newReport();
      const sessionId = await createSession("old session");
      const sessions = Service.get<SessionLogService>("harness-sessions");
      const now = Date.now();
      await sessions.append(sessionId, "terminal/question", {
        interaction: {
          id: "old-interaction",
          sessionId,
          kind: "question",
          status: "pending",
          payload: { questions: [{ question: "Old question?" }] },
          createdAt: now,
          updatedAt: now,
        },
      });
      await sessions.append(sessionId, "terminal/answer", {
        interaction: {
          id: "old-interaction",
          sessionId,
          kind: "question",
          status: "answered",
          payload: { questions: [{ question: "Old question?" }] },
          answer: { answers: [{ selected: ["old answer"] }] },
          createdAt: now,
          updatedAt: now + 1,
        },
      });
      await sessions.append(sessionId, "tool/result", {
        call: {
          id: "old-call",
          name: "ask_user_question",
          args: { questions: [{ question: "Old question?" }] },
        },
        result: {
          callId: "old-call",
          name: "ask_user_question",
          content: JSON.stringify({ answers: [{ selected: ["old answer"] }] }),
          isError: false,
          durationMs: 1,
        },
      });

      const events = await eventsOf(sessionId);
      const types = events.map((event) => event.type);
      report.assertToBeGreaterThanOrEqual(0, types.indexOf("terminal/question"), "old terminal/question readable");
      report.assertToBeGreaterThanOrEqual(0, types.indexOf("terminal/answer"), "old terminal/answer readable");
      const result = events.find((event) => event.type === "tool/result");
      report.assertToBe("ask_user_question", result?.payload?.call?.name, "old tool name preserved");
      report.assertToContain(result?.payload?.result?.content ?? "", "old answer", "old tool result readable");

      await submitReport(reporter, report, {
        status: 200,
        data: { types, result: result?.payload ?? {} },
      });
    }
  );
});
