import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import type { ChildProcess } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { LlmRequest } from "@decaf-ts/harness/llm";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import {
  InteractionCancelledError,
  InteractionDelegatedError,
  QuestionUnavailableError,
} from "../../../../../src/backend/core/interaction/errors";
import { ClaudeDriver } from "../../../src/cli/backend/claude/ClaudeDriver";
import type { ClaudeSdkLoader } from "../../../src/cli/backend/claude/live";
import type { CliChunk } from "../../../src/cli/backend/CliDriver";
import { FAKE_USAGE } from "../../../../../tests/integration/server/fixtures/fake-claude";
import { fakePermissions, openBench, type CliBench } from "./support";

/** One `query` the driver made, with the messages its process received. */
interface Started {
  options: Record<string, any>;
  contents: unknown[];
  child: ChildProcess;
}
/** The messages one message of the user is answered with. */
type Script = (started: Started) => unknown[] | AsyncIterable<unknown>;

/** A question as Claude sends it to `AskUserQuestion`. */
const askQuestions = [
  {
    question: "Proceed with the change?",
    header: "Confirm",
    options: [
      { label: "Yes", description: "Apply the change" },
      { label: "No", description: "Leave it as it is" },
    ],
    multiSelect: false,
  },
];
const NO_USER = "No user is available to answer questions in this session. Proceed with your best judgment.";
const NOT_ANSWERED = "The question was not answered. Proceed with your best judgment.";

const init = (id: string) => ({ type: "system", subtype: "init", session_id: id });
const delta = (value: object, parent: string | null = null) => ({
  type: "stream_event",
  parent_tool_use_id: parent,
  event: { type: "content_block_delta", delta: value },
});
const text = (value: string, parent: string | null = null) => delta({ type: "text_delta", text: value }, parent);
const thinking = (value: string, parent: string | null = null) =>
  delta({ type: "thinking_delta", thinking: value }, parent);
const USAGE = { input_tokens: 1, output_tokens: 2 };
const done = { type: "result", subtype: "success", is_error: false, result: "", usage: USAGE };
const answers = (value = "one", session = "n-1"): Script => () => [init(session), text(value), done];

const user = (content: unknown) => ({ id: "u-1", role: "user" as const, content: content as never });
const first = (sessionId = "s-1", model = "opus"): LlmRequest => ({
  sessionId,
  model,
  messages: [user("hello")],
});

describe("Claude Code questions, images and task progress", () => {
  let bench: CliBench | undefined;
  let cwd: string;
  let started: Started[];
  let scripts: Script[];
  let preset: string;
  let verdicts: unknown[];
  let hookDecisions: unknown[];
  let approvals: string[];
  let interactionCalls: Array<{ sessionId: string; questions: unknown[]; options: any }>;
  let interactionAnswer: (questions: unknown[], options: any) => Promise<unknown>;
  let startWaiters: Array<() => void>;

  /** A fake `query` that reads its input one message at a time, over a process that ends with it. */
  const sdk: ClaudeSdkLoader = async () => ({
    query: (({ prompt, options }: any) => {
      // `cat` leaves when its input ends, as the program does.
      const child = options.spawnClaudeCodeProcess({ command: "/bin/cat", args: [], env: options.env });
      const call: Started = { options, contents: [], child };
      started.push(call);
      for (const wake of startWaiters.splice(0)) wake();
      return Object.assign(
        (async function* () {
          for await (const message of prompt) {
            call.contents.push(message.message.content);
            yield* (scripts.shift() ?? answers())(call) as AsyncIterable<never>;
            if (options.abortController?.signal.aborted) return;
          }
        })(),
        {
          close: () => child.stdin.end(),
          setPermissionMode: async () => undefined,
          usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => ({
            ...FAKE_USAGE,
            subscription_type: "from-the-conversation",
          }),
        }
      );
    }) as never,
  });

  const open = async (settings: Record<string, unknown> = {}) => {
    bench = await openBench([{ label: "Claude Code", driver: new ClaudeDriver(sdk) }]);
    bench.install();
    cwd = join(realpathSync(bench.root), "workspace");
    mkdirSync(cwd, { recursive: true });
    await bench.service.save("claude", () => ({ on: true, ...settings }));
    bench.service.conversations.lookup = (name) =>
      ({
        "harness-sessions": { getSession: async () => ({ workspaceId: "w-1" }) },
        "harness-workspace-registry": { requireRoot: async () => cwd },
        "harness-permissions": fakePermissions(() => preset),
        "harness-sandbox-policy": {
          resolve: () => ({ mode: DEFAULT_PERMISSION_PRESETS[preset].sandbox, workspaceRoot: cwd }),
        },
        "harness-approval-broker": {
          request: async ({ call }: { call: { name: string } }) => {
            approvals.push(call.name);
            return false;
          },
        },
        "harness-interactions": {
          askQuestions: (sessionId: string, questions: unknown[], options: any = {}) => {
            interactionCalls.push({ sessionId, questions, options });
            return interactionAnswer(questions, options);
          },
        },
      })[name];
    return bench.service;
  };

  const send = async (request: LlmRequest): Promise<CliChunk[]> => {
    const parts: CliChunk[] = [];
    for await (const part of bench!.service.conversations.turn("claude", request)) parts.push(part);
    return parts;
  };
  const said = (parts: CliChunk[]) => parts.flatMap((part) => (part.type === "text" ? [part.text] : []));
  /** Resolves when the next process starts. */
  const nextStart = (): Promise<void> =>
    new Promise((resolve) => startWaiters.push(resolve));
  const asks = (questions: unknown[] = askQuestions, extra: Record<string, unknown> = {}): Script =>
    async function* (call: Started) {
      verdicts.push(
        await call.options.canUseTool(
          "AskUserQuestion",
          { questions, ...extra },
          { signal: new AbortController().signal, toolUseID: "t-1" }
        )
      );
      yield* [init("n-1"), text("one"), done];
    };
  /** Resolves once the next question reaches `harness-interactions`. */
  const questionAsked = (): Promise<void> =>
    new Promise((resolve) => {
      const answer = interactionAnswer;
      interactionAnswer = (...args) => {
        resolve();
        return answer(...args);
      };
    });

  beforeEach(() => {
    started = [];
    scripts = [];
    preset = "workspace-write";
    verdicts = [];
    hookDecisions = [];
    approvals = [];
    interactionCalls = [];
    interactionAnswer = async () => ({ answers: [{ selected: ["Yes"] }] });
    startWaiters = [];
  });
  afterEach(async () => {
    vi.useRealTimers();
    await bench?.close();
    bench = undefined;
  });

  it("[C1] AskUserQuestion creates one question interaction with its fields", async () => {
    await open();
    scripts = [asks(askQuestions)];
    await send(first());
    expect(interactionCalls).toHaveLength(1);
    expect(interactionCalls[0].sessionId).toBe("s-1");
    expect(interactionCalls[0].questions).toEqual([
      {
        question: "Proceed with the change?",
        header: "Confirm",
        options: [
          { label: "Yes", description: "Apply the change" },
          { label: "No", description: "Leave it as it is" },
        ],
        multiSelect: false,
      },
    ]);
  });

  it("[C2] allows the tool with answers keyed by question text", async () => {
    await open();
    const questions = [
      {
        question: "Pick two",
        header: "Two",
        options: [
          { label: "A", description: "first" },
          { label: "B", description: "second" },
        ],
        multiSelect: true,
      },
      {
        question: "Custom only",
        header: "One",
        options: [{ label: "A", description: "an option" }],
        multiSelect: false,
      },
      {
        question: "Mixed",
        header: "Mix",
        options: [
          { label: "A", description: "an option" },
          { label: "B", description: "another" },
        ],
        multiSelect: true,
      },
    ];
    interactionAnswer = async () => ({
      answers: [
        { selected: ["A", "B"] },
        { selected: [], custom: "x" },
        { selected: ["A"], custom: "typed" },
      ],
    });
    scripts = [asks(questions)];
    await send(first());
    expect(verdicts).toEqual([
      {
        behavior: "allow",
        updatedInput: {
          questions,
          answers: { "Pick two": "A, B", "Custom only": "x", Mixed: "A, typed" },
        },
      },
    ]);
  });

  it("[C3] denies when nobody can answer", async () => {
    await open();
    for (const failure of [
      new InteractionDelegatedError("delegated"),
      new QuestionUnavailableError("nobody"),
    ]) {
      interactionCalls.length = 0;
      verdicts.length = 0;
      interactionAnswer = () => Promise.reject(failure);
      scripts = [asks()];
      await send(first(`s-${failure.name}`));
      expect(interactionCalls).toHaveLength(1);
      expect(verdicts[0]).toEqual({ behavior: "deny", message: NO_USER });
    }
    // A request without a conversation has no one to ask either.
    interactionCalls.length = 0;
    verdicts.length = 0;
    scripts = [asks()];
    await send({ messages: [user("hello")] });
    expect(interactionCalls).toEqual([]);
    expect(verdicts[0]).toEqual({ behavior: "deny", message: NO_USER });
  });

  it("[C4] stopping the answer with a question open cancels the interaction", async () => {
    await open();
    let cancelled = false;
    let seen: AbortSignal | undefined;
    interactionAnswer = (_questions, options) =>
      new Promise((_resolve, reject) => {
        seen = options.signal;
        options.signal?.addEventListener(
          "abort",
          () => {
            cancelled = true;
            reject(new InteractionCancelledError("the request was stopped", "aborted"));
          },
          { once: true }
        );
      });
    scripts = [asks()];
    const asked = questionAsked();
    const abort = new AbortController();
    const settled = send({ ...first("s-stop"), signal: abort.signal }).then(
      (parts) => ({ parts }),
      (error: unknown) => ({ error })
    );
    await asked;
    expect(interactionCalls).toHaveLength(1);
    abort.abort();
    const outcome = await settled;
    expect(cancelled).toBe(true);
    expect(seen?.aborted).toBe(true);
    expect(outcome).toMatchObject({
      error: { stopped: true, message: expect.stringContaining("it was stopped") },
    });
  });

  it("[C5] pauses the time limit while a question is open", async () => {
    await open({ timeLimit: 1 });
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "process.hrtime",
        "captureStackTrace",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
        "performance",
        "Date",
      ],
    });
    let release!: (value: unknown) => void;
    interactionAnswer = () => new Promise((resolve) => (release = resolve));
    const asked = questionAsked();
    scripts = [asks()];
    const pending = send(first("s-paused")).then(
      (parts) => ({ parts }),
      (error: unknown) => ({ error })
    );
    await asked;
    expect(interactionCalls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    release({ answers: [{ selected: ["Yes"] }] });
    const outcome = await pending;
    expect(outcome).toHaveProperty("parts");
    expect(said((outcome as { parts: CliChunk[] }).parts)).toEqual(["one"]);

    // Without a question the time limit stops the answer.
    scripts = [
      async function* (call: Started) {
        yield init("n-1");
        await new Promise<void>((resolve) => {
          const { signal } = call.options.abortController;
          if (signal.aborted) resolve();
          else signal.addEventListener("abort", () => resolve(), { once: true });
        });
      } as Script,
    ];
    const begun = nextStart();
    const slow = send(first("s-slow")).then(
      (parts) => ({ parts }),
      (error: unknown) => ({ error })
    );
    await begun;
    await vi.advanceTimersByTimeAsync(61_000);
    const stopped = await slow;
    expect(stopped).toMatchObject({
      error: { stopped: true, message: expect.stringContaining("time limit of 1 minutes") },
    });
  });

  it("[C6] reaches the person in every approval mode without an approval", async () => {
    await open();
    for (const mode of ["ask", "workspace-write", "auto", "danger-full-access"]) {
      preset = mode;
      interactionCalls.length = 0;
      verdicts.length = 0;
      hookDecisions.length = 0;
      scripts = [
        (async function* (call: Started) {
          const hook = call.options.hooks.PreToolUse[0].hooks[0];
          hookDecisions.push(
            await hook({
              hook_event_name: "PreToolUse",
              tool_name: "AskUserQuestion",
              tool_input: { questions: askQuestions },
              tool_use_id: "t-1",
            })
          );
          yield* (await asks()(call)) as never;
        }) as Script,
      ];
      await send(first(`s-${mode}`));
      expect([mode, interactionCalls.length]).toEqual([mode, 1]);
      expect([mode, verdicts[0]]).toEqual([mode, expect.objectContaining({ behavior: "allow" })]);
      expect([mode, (hookDecisions[0] as any)?.hookSpecificOutput?.permissionDecision]).toEqual([mode, "ask"]);
    }
    expect(approvals).toEqual([]);
  });

  it("[C7] denies a question that ended without an answer while the answer is alive", async () => {
    await open();
    interactionAnswer = () =>
      Promise.reject(new InteractionCancelledError("the question was cancelled", "cancelled"));
    scripts = [asks()];
    const parts = await send(first());
    expect(verdicts[0]).toEqual({ behavior: "deny", message: NOT_ANSWERED });
    expect(said(parts)).toEqual(["one"]);
  });

  it("[C8] sends the images of the newest message as base64 blocks", async () => {
    await open();
    scripts = [answers()];
    const content = [
      { type: "text", text: "look at these" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,BBBB" } },
    ];
    await send({ ...first("s-image"), messages: [user(content)] });
    expect(started).toHaveLength(1);
    expect(started[0].contents).toEqual([
      [
        { type: "text", text: "look at these" },
        { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "BBBB" } },
      ],
    ]);
  });

  it("[C10] refuses an image that is not a base64 data URL", async () => {
    await open();
    const url = "https://example.test/cat.png";
    const content = [
      { type: "text", text: "look" },
      { type: "image_url", image_url: { url } },
    ];
    await expect(
      send({ ...first("s-bad-image"), messages: [user(content)] })
    ).rejects.toMatchObject({
      code: 502,
      message: expect.stringContaining(url),
    });
    expect(started).toEqual([]);
    expect(bench!.service.processes.size).toBe(0);
  });

  it("[C11] leaves earlier images out of the history", async () => {
    await open();
    scripts = [answers()];
    const earlier = {
      id: "u-earlier",
      role: "user" as const,
      content: [
        { type: "text", text: "earlier" },
        { type: "image_url", image_url: { url: "data:image/png;base64,U0VDUkVU" } },
      ],
    };
    await send({
      ...first("s-history"),
      messages: [
        earlier as never,
        { id: "a-1", role: "assistant", content: "one" },
        user("again"),
      ],
    });
    expect(started).toHaveLength(1);
    const content = started[0].contents[0];
    expect(typeof content).toBe("string");
    expect(content as string).toContain("[user]\nearlier");
    expect(content as string).toContain("again");
    expect(JSON.stringify(started[0].contents)).not.toContain("U0VDUkVU");
    expect(JSON.stringify(started[0].contents)).not.toContain("data:image");
  });

  it("[C12] turns task messages into reasoning lines", async () => {
    await open();
    const task = (subtype: string, rest: Record<string, unknown>) => ({
      type: "system",
      subtype,
      task_id: "task-1",
      uuid: "u-task",
      session_id: "n-1",
      ...rest,
    });
    scripts = [
      () => [
        init("n-1"),
        task("task_started", { description: "Search the repository" }),
        task("task_progress", { description: "Search the repository", summary: "found 3 files" }),
        task("task_progress", { description: "Search the repository", last_tool_name: "Grep" }),
        task("task_progress", { description: "No detail yet" }),
        task("task_notification", { status: "completed", output_file: "out", summary: "All done" }),
        task("task_started", { description: "Hidden work", skip_transcript: true }),
        task("task_progress", { description: "Hidden progress", ambient: true }),
        done,
      ],
    ];
    const parts = await send(first("s-tasks"));
    expect(parts.flatMap((part) => (part.type === "reasoning" ? [part.text] : []))).toEqual([
      "[task] Search the repository",
      "[task] Search the repository: found 3 files",
      "[task] Search the repository: Grep",
      "[task] No detail yet",
      "[task] completed: All done",
    ]);
  });

  it("[C13] ignores stream events of a subagent", async () => {
    await open();
    scripts = [
      () => [
        init("n-1"),
        text("subagent text", "task-1"),
        thinking("subagent thinking", "task-1"),
        text("main text"),
        done,
      ],
    ];
    const parts = await send(first("s-child"));
    expect(parts.filter((part) => part.type === "text" || part.type === "reasoning")).toEqual([
      { type: "text", text: "main text" },
    ]);
  });

  it("[R1] keeps the answer of a question and does not send the message again", async () => {
    await open();
    const failing: Script = async function* (call: Started) {
      verdicts.push(
        await call.options.canUseTool(
          "AskUserQuestion",
          { questions: askQuestions },
          { signal: new AbortController().signal, toolUseID: "t-1" }
        )
      );
      yield { type: "result", subtype: "success", is_error: true, result: "boom", usage: USAGE };
    };
    scripts = [failing];
    const error = await send(first("s-answer")).then(
      () => undefined,
      (failure: unknown) => failure
    );
    expect(verdicts[0]).toMatchObject({ behavior: "allow" });
    expect(error).toMatchObject({ noFallback: true, message: expect.stringContaining("boom") });
    expect(started).toHaveLength(1);
  });

  it("[R1] keeps the answer of a question and does not retry a resumed session", async () => {
    await open({ way: "turn" });
    scripts = [answers("one")];
    await send(first("s-retry"));
    const failing: Script = async function* (call: Started) {
      verdicts.push(
        await call.options.canUseTool(
          "AskUserQuestion",
          { questions: askQuestions },
          { signal: new AbortController().signal, toolUseID: "t-1" }
        )
      );
      yield { type: "result", subtype: "success", is_error: true, result: "boom", usage: USAGE };
    };
    scripts = [failing];
    const resumed: LlmRequest = {
      ...first("s-retry"),
      messages: [user("hello"), { id: "a-1", role: "assistant", content: "one" }, user("again")],
    };
    const error = await send(resumed).then(
      () => undefined,
      (failure: unknown) => failure
    );
    expect(verdicts[0]).toMatchObject({ behavior: "allow" });
    expect(error).toMatchObject({ noFallback: true, message: expect.stringContaining("boom") });
    expect(started).toHaveLength(2);
  });

  it("[R2] counts the time limit only after every open question is answered", async () => {
    await open({ timeLimit: 1 });
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "process.hrtime",
        "captureStackTrace",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
        "performance",
        "Date",
      ],
    });
    const releases: Array<(value: unknown) => void> = [];
    let bothAsked!: () => void;
    const asked = new Promise<void>((resolve) => (bothAsked = resolve));
    interactionAnswer = () =>
      new Promise((resolve) => {
        releases.push(resolve);
        if (releases.length === 2) bothAsked();
      });
    scripts = [
      async function* (call: Started) {
        const signal = new AbortController().signal;
        const one = call.options.canUseTool(
          "AskUserQuestion",
          { questions: askQuestions },
          { signal, toolUseID: "t-1" }
        );
        const two = call.options.canUseTool(
          "AskUserQuestion",
          { questions: askQuestions },
          { signal, toolUseID: "t-2" }
        );
        yield init("n-1");
        verdicts.push(...(await Promise.all([one, two])));
        yield done;
      } as Script,
    ];
    const pending = send(first("s-two")).then(
      (parts) => ({ parts }),
      (error: unknown) => ({ error })
    );
    await asked;
    expect(interactionCalls).toHaveLength(2);
    releases[0]({ answers: [{ selected: ["Yes"] }] });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    releases[1]({ answers: [{ selected: ["Yes"] }] });
    const outcome = await pending;
    expect(outcome).toHaveProperty("parts");
    expect(verdicts).toEqual([
      expect.objectContaining({ behavior: "allow" }),
      expect.objectContaining({ behavior: "allow" }),
    ]);
  });
});
