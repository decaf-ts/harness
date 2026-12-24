/**
 * The answer of a secret question, from the question to the next request to the model, over the
 * real server with files: the value must be nowhere but in the environment of the commands.
 */
import "reflect-metadata";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { TerminalInteractionService } from "../../../plugins/terminal/src/backend/services/TerminalInteractionService";
import {
  TerminalQuestionsService,
  type TerminalQuestionProvider,
} from "../../../plugins/terminal/src/backend/services/TerminalQuestionsService";
import { AskUserQuestionTool } from "../../../plugins/terminal/src/backend/tools/ask-user-question.tool";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import {
  bootHarness,
  openSseStream,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
  sessionsApi,
  waitForSseFrame,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const VALUE = "fake-secret-answer-90125";
const root = mkdtempSync(join(tmpdir(), "harness-secret-answers-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-secret-answers-ws-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

/** Every file under a folder, in one text. */
function contentsOf(folder: string): string {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
    .join("\n");
}

describe("harness server integration: a secret answer", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let base = "";
  let logs = "";
  let removeTool: () => void;
  const requests: unknown[] = [];

  async function boot(): Promise<void> {
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "secret-answers", root } as any,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    base = serverUrl(server);
    const questions = new TerminalQuestionsService();
    questions.registerProvider({
      id: "harness-terminal",
      ask: (asked, options, ...args) => questions.askAsProvider(asked, options, ...args),
    } satisfies TerminalQuestionProvider);
    removeTool = Service.get<ToolRegistry>("harness-tools").register(
      new AskUserQuestionTool(questions) as any
    );
    const llm = Service.get<MockLlmService>("harness-llm-mock");
    const stream = llm.stream.bind(llm);
    vi.spyOn(llm, "stream").mockImplementation((...args: any[]) => {
      requests.push(structuredClone(args[0]));
      return (stream as any)(...args);
    });
  }

  beforeAll(async () => {
    for (const output of [process.stdout, process.stderr]) {
      const write = output.write.bind(output);
      vi.spyOn(output, "write").mockImplementation((...args: any[]) => {
        logs += String(args[0]);
        return (write as any)(...args);
      });
    }
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs += `${args.map((arg) => (arg instanceof Error ? arg.stack : JSON.stringify(arg))).join(" ")}\n`;
      });
    }
    await boot();
  });

  afterAll(async () => {
    await server?.close();
    vi.restoreAllMocks();
    delete process.env.HARNESS__SANDBOX__MODE;
    await removeDir(root);
    await removeDir(workspaceRoot);
  });

  const pendingOf: Record<string, (id: string) => Promise<any[]>> = {
    ask_user: (id) => Service.get<InteractionService>("harness-interactions").listPending(id),
    ask_user_question: async (id) => new TerminalInteractionService().pendingFor(id),
  };
  const submitTo: Record<string, (id: string, answer: any) => Promise<any>> = {
    ask_user: (id, answer) =>
      Service.get<InteractionService>("harness-interactions").submit(id, { answer }),
    ask_user_question: (id, answer) => new TerminalInteractionService().submit(id, { answer }),
  };

  async function turn(sessionId: string, content: string): Promise<void> {
    const sent = await postJson(`${base}/sessions/${sessionId}/messages`, { content });
    expect(sent.status).toBeLessThan(300);
  }

  it.each(["ask_user", "ask_user_question"])("%s keeps it out of everything it writes and sends", async (tool) => {
    const sessionId = (await postJson<any>(`${base}/sessions`, { title: tool })).body.sessionId as string;
    const stream = await openSseStream(`${base}/sse/events/stream?sessionId=${sessionId}`);
    const llm = Service.get<MockLlmService>("harness-llm-mock");
    const before = requests.length;
    try {
      llm.enqueue({
        toolCalls: [
          {
            id: "ask-1",
            name: tool,
            arguments: JSON.stringify({
              questions: [
                { question: "Which user?", options: [{ label: "admin" }, { label: "guest" }] },
                { question: "Password?", secret: true },
                { question: "Notes?" },
              ],
            }),
          },
        ],
        finishReason: "tool-calls",
      });
      llm.enqueue({
        toolCalls: [
          {
            id: "shell-1",
            name: "shell",
            arguments: JSON.stringify({
              argv: ["node", "-e", "console.log('<'+process.env.HARNESS_SECRET_1+'>')"],
            }),
          },
        ],
        finishReason: "tool-calls",
      });
      llm.enqueue({ text: "done", finishReason: "stop" });
      await turn(sessionId, "ask me");
      const [asked] = await waitFor(() => pendingOf[tool](sessionId), (rows) => rows.length === 1);

      const wrong = await submitTo[tool](asked.id, { answers: [{ selected: [], custom: VALUE }] }).then(
        () => undefined,
        (error: Error) => error
      );
      expect(wrong?.message).toContain("one entry per question");

      const settled = await submitTo[tool](asked.id, {
        answers: [{ selected: ["admin"] }, { selected: [], custom: VALUE }, { selected: [], custom: "a note" }],
        echo: VALUE,
      });
      const answers = [
        { selected: ["admin"] },
        { selected: [], secret: true, variable: "HARNESS_SECRET_1" },
        { selected: [], custom: "a note" },
      ];
      expect(settled.answer).toEqual({ answers });
      await waitForSseFrame(stream.frames, (frame) => frame.data?.type === "turn/end", 20_000);
      await (await sessionsApi(server)).whenIdle(sessionId);

      const events = (await request<any[]>(`${base}/sessions/${sessionId}/events`)).body;
      const results = events.filter((event) => event.type === "tool/result").map((event) => event.payload.result);
      expect(results.map((result) => result.isError)).toEqual([false, false]);
      expect(results[0].meta.answers).toEqual(answers);
      expect(results[0].content).toContain("environment variable HARNESS_SECRET_1");
      expect(results[1].content).toContain("<***>");
      expect(requests.length - before).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(requests)).toContain("a note");
      expect(contentsOf(root)).toContain("a note");
      expect(logs).toContain("HARNESS_SECRET_1");

      const read = Service.get<any>(
        tool === "ask_user" ? "harness-interactions" : "harness-terminal-interactions"
      );
      for (const [place, text] of Object.entries({
        files: contentsOf(root) + contentsOf(workspaceRoot),
        events: JSON.stringify(events),
        frames: JSON.stringify(stream.frames),
        requests: JSON.stringify(requests),
        row: JSON.stringify(await read.read(asked.id)),
        logs,
      })) {
        expect(text.includes(VALUE), place).toBe(false);
      }
    } finally {
      await stream.close();
    }
  });

  it.each(["ask_user", "ask_user_question"])("%s refuses a secret question with options", async (tool) => {
    const sessionId = (await postJson<any>(`${base}/sessions`, { title: "choice" })).body.sessionId as string;
    const [result] = await Service.get<ToolRegistry>("harness-tools").execute(sessionId, [
      {
        id: "ask-options",
        name: tool,
        args: { questions: [{ question: "Which?", secret: true, options: [{ label: "one" }] }] },
      },
    ]);
    expect(result.isError).toBe(true);
    expect(result.error?.code).toBe("INVALID_QUESTION");
    expect(result.content).toContain("cannot be secret and have options");
    expect(await pendingOf[tool](sessionId)).toEqual([]);
  });

  it.each(["harness-interactions", "harness-terminal-interactions"])(
    "%s takes one of two answers sent together, and never keeps the reason",
    async (key) => {
      const sessionId = (await postJson<any>(`${base}/sessions`, { title: "twice" })).body.sessionId as string;
      const interactions = Service.get<any>(key);
      const asked = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Password?", secret: true }] },
      });
      const submission = { answer: { answers: [{ selected: [], custom: VALUE }] }, reason: `it is ${VALUE}` };
      const settled = await Promise.allSettled([
        interactions.submit(asked.id, submission),
        interactions.submit(asked.id, submission),
      ]);
      expect(settled.map((each) => each.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(Object.keys(Service.get<any>("harness-session-secrets").environment(sessionId))).toHaveLength(1);
      expect((await interactions.read(asked.id)).reason).toBeUndefined();
      expect(contentsOf(root)).not.toContain(VALUE);
    }
  );

  it("is gone after an archive or a restart, and the next one gets another name", async () => {
    const secrets = Service.get<any>("harness-session-secrets");
    const sessionId = (await postJson<any>(`${base}/sessions`, { title: "restart" })).body.sessionId as string;
    const ask = async () => {
      const interactions = Service.get<InteractionService>("harness-interactions");
      const asked = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Password?", secret: true }] },
      });
      return interactions.submit(asked.id, { answer: { answers: [{ selected: [], custom: VALUE }] } });
    };
    await ask();
    expect(secrets.environment(sessionId)).toEqual({ HARNESS_SECRET_1: VALUE });
    await Service.get<EventBus>("harness-event-bus").dispatch("workspace/session-archived", { sessionId });
    expect(secrets.environment(sessionId)).toEqual({});
    await ask();
    expect(secrets.environment(sessionId)).toEqual({ HARNESS_SECRET_2: VALUE });
    removeTool();
    await server.close();
    expect(secrets.environment(sessionId)).toEqual({});
    vi.mocked(Service.get<MockLlmService>("harness-llm-mock").stream).mockRestore();
    resetHarnessProcessState();
    await boot();
    const again = Service.get<any>("harness-session-secrets");
    expect(again.environment(sessionId)).toEqual({});
    expect((await ask()).answer?.answers[0].variable).toBe("HARNESS_SECRET_3");
    expect(contentsOf(root)).not.toContain(VALUE);
  });
});
