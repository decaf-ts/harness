import { afterEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { LlmRequest } from "@decaf-ts/harness/llm";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import { CodexDriver } from "../../../src/cli/backend/codex/CodexDriver";
import type { CliChunk, CliRequest } from "../../../src/cli/backend/CliDriver";
import { isRunning } from "../../../../../tests/integration/server/fixtures/fake-claude";
import type { FakeCodex } from "../../../../../tests/integration/server/fixtures/fake-codex";
import { fakePermissions, openBench, type CliBench } from "./support";

/** Fake timers that leave I/O alone. */
const FAKE_TIMERS = [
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
] as const;

const user = (content: string, id = `u-${content}`) => ({ id, role: "user" as const, content });
const assistant = (content: string) => ({ id: `a-${content}`, role: "assistant" as const, content });
const message = (sessionId: string, messages: LlmRequest["messages"]): LlmRequest => ({
  sessionId,
  model: "gpt-6",
  messages,
});

const TOKENS = (input: number, cached: number, output: number) => ({
  totalTokens: input + output,
  inputTokens: input,
  cachedInputTokens: cached,
  cacheWriteInputTokens: 0,
  outputTokens: output,
  reasoningOutputTokens: 0,
});

const usageOf = (chunks: CliChunk[]) =>
  chunks.filter((chunk): chunk is Extract<CliChunk, { type: "usage" }> => chunk.type === "usage");

describe("a message to Codex", () => {
  let bench: CliBench | undefined;
  let fake: FakeCodex;
  let cwd: string;

  const open = async (variables: Record<string, string> = {}): Promise<CliBench> => {
    bench = await openBench([{ label: "Codex", driver: new CodexDriver() }], variables);
    fake = bench.installCodex();
    cwd = join(realpathSync(bench.root), "workspace");
    mkdirSync(cwd, { recursive: true });
    return bench;
  };

  afterEach(async () => {
    vi.useRealTimers();
    await bench?.close();
    bench = undefined;
  });

  const config = () => bench!.service.config("codex");

  const request = async (more: Partial<CliRequest> = {}): Promise<CliRequest> => ({
    config: await config(),
    cwd,
    prompt: "hello",
    conversation: "s-1",
    ...more,
  });

  const collect = async (pieces: AsyncIterable<CliChunk>): Promise<CliChunk[]> => {
    const parts: CliChunk[] = [];
    for await (const part of pieces) parts.push(part);
    return parts;
  };

  const answer = (more: Partial<CliRequest> = {}) =>
    request(more).then((made) => collect(new CodexDriver().turn(made)));

  const received = (method: string) =>
    fake
      .received()
      .filter((frame) => frame.method === method && frame.id !== undefined && frame.id !== null);

  const useConversations = (preset = "workspace-write") => {
    bench!.service.conversations.lookup = (name) =>
      ({
        "harness-sessions": { getSession: async () => ({ workspaceId: "w-1" }) },
        "harness-workspace-registry": { requireRoot: async () => cwd },
        "harness-permissions": fakePermissions(() => preset),
        "harness-sandbox-policy": {
          resolve: () => ({
            mode: DEFAULT_PERMISSION_PRESETS[preset].sandbox,
            workspaceRoot: cwd,
            protectedRoots: [join(cwd, "data")],
            persistenceRoot: join(cwd, "data"),
          }),
        },
        "harness-approval-broker": { request: async () => false },
      })[name];
  };

  const send = async (sessionId: string, messages: LlmRequest["messages"]) => {
    const parts: CliChunk[] = [];
    for await (const part of bench!.service.conversations.turn(
      "codex",
      message(sessionId, messages)
    )) {
      parts.push(part);
    }
    return parts;
  };

  const gone = async (): Promise<void> => {
    for (let tries = 0; tries < 500 && bench!.service.processes.size; tries += 1) {
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
  };

  it("[C17] streams the answer", async () => {
    await open();
    fake.set({
      turnScript: [
        {
          notify: [
            "item/reasoning/summaryTextDelta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "r-1", delta: "hm", summaryIndex: 0 },
          ],
        },
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a-1", delta: "Hel" },
          ],
        },
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a-1", delta: "lo" },
          ],
        },
        {
          notify: [
            "thread/tokenUsage/updated",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              tokenUsage: { total: TOKENS(100, 40, 10), last: TOKENS(100, 40, 10) },
            },
          ],
        },
        { complete: "completed" },
      ],
    });
    const chunks = await answer();
    expect(chunks.map((chunk) => chunk.type)).toEqual([
      "session",
      "reasoning",
      "text",
      "text",
      "usage",
    ]);
    expect(chunks[1]).toEqual({ type: "reasoning", text: "hm" });
    expect(chunks[2]).toEqual({ type: "text", text: "Hel" });
    expect(chunks[3]).toEqual({ type: "text", text: "lo" });
    const session = chunks[0] as Extract<CliChunk, { type: "session" }>;
    expect(session.id).toMatch(/^thread-\d+$/);
    const start = received("turn/start").at(-1)!;
    expect(start.params.threadId).toBe(session.id);
    expect(usageOf(chunks)).toEqual([
      { type: "usage", inputTokens: 60, outputTokens: 10, cacheReadTokens: 40, cacheWriteTokens: 0 },
    ]);
  });

  it("[C18] counts only this answer", async () => {
    await open();
    fake.set({
      turns: [
        [
          {
            notify: [
              "thread/tokenUsage/updated",
              {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                tokenUsage: { total: TOKENS(100, 40, 10), last: TOKENS(100, 40, 10) },
              },
            ],
          },
          { complete: "completed" },
        ],
        [
          {
            notify: [
              "thread/tokenUsage/updated",
              {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                tokenUsage: { total: TOKENS(250, 90, 30), last: TOKENS(150, 50, 20) },
              },
            ],
          },
          { complete: "completed" },
        ],
      ],
    });
    const first = await request({ prompt: "one" });
    const conversation = await new CodexDriver().open!(first);
    const one = await collect(conversation.send(first));
    expect(usageOf(one)).toEqual([
      { type: "usage", inputTokens: 60, outputTokens: 10, cacheReadTokens: 40, cacheWriteTokens: 0 },
    ]);
    const next = { ...first, prompt: "two" };
    const two = await collect(conversation.send(next));
    expect(usageOf(two)).toEqual([
      {
        type: "usage",
        inputTokens: 100,
        outputTokens: 20,
        cacheReadTokens: 50,
        cacheWriteTokens: 0,
      },
    ]);
    await conversation.close("test");
  });

  it("[C19] resumes and rebuilds once", async () => {
    await open();
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer({ prompt: "again", resume: "thread-old", history: "EARLIER-HISTORY" });
    const resume = received("thread/resume").at(-1)!;
    expect(resume.params.threadId).toBe("thread-old");
    expect(received("thread/start")).toEqual([]);
    expect(received("turn/start").at(-1)!.params.input).toEqual([
      { type: "text", text: "again" },
    ]);

    // The stored thread was lost: one new thread takes the message with the history.
    fake.forget();
    fake.set({ resumeError: "no rollout found", turnScript: [{ complete: "completed" }] });
    const chunks = await answer({
      prompt: "again",
      resume: "thread-old",
      history: "EARLIER-HISTORY",
    });
    expect(received("thread/resume")).toHaveLength(1);
    expect(received("thread/start")).toHaveLength(1);
    const rebuilt = received("turn/start").at(-1)!.params.input[0].text as string;
    expect(rebuilt).toContain("EARLIER-HISTORY");
    expect(rebuilt).toContain("again");
    expect(chunks[0]).toMatchObject({ type: "session", id: expect.stringMatching(/^thread-\d+$/) });

    // A second loss is an error: only one new thread is tried.
    fake.forget();
    fake.set({
      resumeError: "no rollout found",
      threadStartError: { code: -32603, message: "still gone" },
      turnScript: [{ complete: "completed" }],
    });
    await expect(
      answer({ prompt: "again", resume: "thread-old", history: "EARLIER-HISTORY" })
    ).rejects.toThrow(/still gone/);
    expect(received("thread/resume")).toHaveLength(1);
    expect(received("thread/start")).toHaveLength(1);
  });

  it("[C20] keeps one process", async () => {
    await open();
    useConversations();
    await bench!.service.save("codex", () => ({ on: true }));
    await new Promise((resolve) => setTimeout(resolve, 150));
    fake.forget();
    const standard = [
      {
        notify: [
          "item/agentMessage/delta",
          { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "one" },
        ],
      },
      { complete: "completed" as const },
    ];
    fake.set({ turnScript: standard });
    const one = await send("s-1", [user("hello")]);
    expect(one.flatMap((chunk) => (chunk.type === "text" ? [chunk.text] : []))).toEqual(["one"]);
    const running = fake.calls().filter((call) => isRunning(call.pid));
    expect(bench!.service.processes.size).toBe(1);
    expect(running).toHaveLength(1);
    const two = await send("s-1", [user("hello"), assistant("one"), user("again")]);
    expect(two.flatMap((chunk) => (chunk.type === "text" ? [chunk.text] : []))).toEqual(["one"]);
    expect(bench!.service.processes.size).toBe(1);
    expect(fake.calls().filter((call) => isRunning(call.pid)).map((call) => call.pid)).toEqual([
      running[0].pid,
    ]);
    expect(received("turn/start")).toHaveLength(2);
    await bench!.service.conversations.end("codex", "done");
    await gone();

    // A process that dies before anything was shown is replaced by one of its own.
    fake.forget();
    fake.set({
      turns: [
        [{ exit: 1 }],
        [
          {
            notify: [
              "item/agentMessage/delta",
              { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "by itself" },
            ],
          },
          { complete: "completed" },
        ],
      ],
    });
    const fallback = await send("s-2", [user("hello")]);
    expect(fallback.flatMap((chunk) => (chunk.type === "text" ? [chunk.text] : []))).toEqual([
      "by itself",
    ]);
    expect(received("turn/start")).toHaveLength(2);
    await bench!.service.conversations.end("codex", "done");
    await gone();

    // After something was shown it is not sent again.
    fake.forget();
    fake.set({
      turns: [
        [
          {
            notify: [
              "item/agentMessage/delta",
              { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "Hel" },
            ],
          },
          { exit: 1 },
        ],
        standard,
      ],
    });
    const seen: CliChunk[] = [];
    let failure: unknown;
    try {
      for await (const part of bench!.service.conversations.turn(
        "codex",
        message("s-3", [user("hello")])
      )) {
        seen.push(part);
      }
    } catch (error: unknown) {
      failure = error;
    }
    expect(failure).toMatchObject({ noFallback: true });
    expect(seen.flatMap((chunk) => (chunk.type === "text" ? [chunk.text] : []))).toEqual(["Hel"]);
    expect(received("turn/start")).toHaveLength(1);
  });

  it("[C21] runs read only without a policy", async () => {
    await open();
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer();
    const start = received("thread/start").at(-1)!.params;
    expect(start).toMatchObject({
      sandbox: "read-only",
      approvalPolicy: "never",
      approvalsReviewer: "user",
    });
    expect(start.config?.default_permissions).toBeUndefined();
    await answer({ resume: "thread-1", permission: "edits" });
    const resume = received("thread/resume").at(-1)!.params;
    expect(resume).toMatchObject({
      threadId: "thread-1",
      sandbox: "read-only",
      approvalPolicy: "never",
      approvalsReviewer: "user",
    });
    expect(resume.config?.default_permissions).toBeUndefined();
  });

  it("[C22] has no tools without a conversation", async () => {
    await open();
    const owner = join(bench!.root, "home", ".codex");
    mkdirSync(owner, { recursive: true });
    writeFileSync(join(owner, "config.toml"), '[mcp_servers.home]\ncommand = "x"\n');
    await bench!.service.update("codex", {
      mcpServers: [{ name: "ours", command: ["node", "server.js"] }],
    });
    fake.set({ turnScript: [{ complete: "completed" }] });
    const chunks = await collect(
      new CodexDriver().turn({
        config: await config(),
        cwd,
        prompt: "hello",
        instructions: "NO-TOOLS-PROMPT",
      })
    );
    expect(chunks.some((chunk) => chunk.type === "session")).toBe(false);
    const start = received("thread/start").at(-1)!.params;
    expect(start).toMatchObject({
      ephemeral: true,
      environments: [],
      sandbox: "read-only",
      approvalPolicy: "never",
      developerInstructions: "NO-TOOLS-PROMPT",
    });
    expect(start.config).toEqual({
      projects: { [cwd]: { trust_level: "untrusted" } },
      model_provider: "openai",
      notify: [],
      features: { hooks: false, plugins: false, apps: false },
      mcp_servers: {
        home: { enabled: false },
        ours: { command: "node", args: ["server.js"], enabled: true },
      },
    });

    // Not isolated: the computer configuration stays, only the trust override is sent.
    fake.forget();
    await bench!.service.update("codex", { isolated: false });
    await collect(
      new CodexDriver().turn({
        config: await config(),
        cwd,
        prompt: "hello",
        instructions: "NO-TOOLS-PROMPT",
      })
    );
    expect(received("thread/start").at(-1)!.params.config).toEqual({
      projects: { [cwd]: { trust_level: "untrusted" } },
    });
  });

  it("[C23] gives the text of the agent", async () => {
    await open();
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer({ agentInstructions: "PERSONA", projectInstructions: false });
    const start = received("thread/start").at(-1)!.params;
    expect(start.developerInstructions).toBe("PERSONA");
    expect(start.config?.project_doc_max_bytes).toBe(0);

    fake.forget();
    await answer({ conversation: "s-2", agentInstructions: "PERSONA", projectInstructions: true });
    const second = received("thread/start").at(-1)!.params;
    expect(second.developerInstructions).toBe("PERSONA");
    expect(second.config?.project_doc_max_bytes).toBeUndefined();

    fake.forget();
    await answer({
      resume: "thread-1",
      agentInstructions: "PERSONA",
      projectInstructions: false,
    });
    const resume = received("thread/resume").at(-1)!.params;
    expect(resume.developerInstructions).toBe("PERSONA");
    expect(resume.config?.project_doc_max_bytes).toBe(0);
  });

  it("[C24] sends the images", async () => {
    await open();
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer({
      prompt: "look",
      images: [
        { mediaType: "image/png", data: "AAA=" },
        { mediaType: "image/png", data: "BBB=" },
      ],
    });
    expect(received("turn/start").at(-1)!.params.input).toEqual([
      { type: "text", text: "look" },
      { type: "image", url: "data:image/png;base64,AAA=" },
      { type: "image", url: "data:image/png;base64,BBB=" },
    ]);

    // Earlier images of the conversation never reach the program.
    fake.forget();
    useConversations();
    await bench!.service.save("codex", () => ({ on: true, way: "turn" }));
    await send("s-img", [
      {
        id: "u-1",
        role: "user",
        content: [
          { type: "text", text: "first" },
          { type: "image_url", image_url: { url: "data:image/png;base64,EARLIERIMG=" } },
        ],
      } as never,
      assistant("answer"),
      user("second"),
    ]);
    const input = received("turn/start").at(-1)!.params.input as Array<Record<string, unknown>>;
    expect(input).toHaveLength(1);
    expect(String(input[0].text)).toContain("first");
    expect(JSON.stringify(fake.received())).not.toContain("EARLIERIMG");
  });

  it("[C25] stops the answer", async () => {
    await open();
    fake.set({
      spawnChild: true,
      ignoreInterrupt: true,
      turnScript: [
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "Hel" },
          ],
        },
        { hang: true },
      ],
    });
    const controller = new AbortController();
    const made = await request({ signal: controller.signal });
    const running = collect(new CodexDriver().turn(made));
    const failure = running.then(
      () => undefined,
      (error: unknown) => error
    );
    for (let tries = 0; tries < 100_000 && received("turn/start").length === 0; tries += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    vi.useFakeTimers({ toFake: [...FAKE_TIMERS] });
    controller.abort("it was stopped");
    await vi.advanceTimersByTimeAsync(5_000);
    vi.useRealTimers();
    const error = await failure;
    expect(error).toMatchObject({ stopped: true });
    expect(received("turn/interrupt")).toHaveLength(1);
    expect(received("turn/start")).toHaveLength(1);
    expect(fake.calls()).toHaveLength(1);
    expect(fake.calls()[0].child).toBeDefined();
    expect(isRunning(fake.calls()[0].child!)).toBe(false);
    await gone();
    expect(bench!.service.processes.size).toBe(0);
  });

  it("[C26] counts the time limit", async () => {
    await open();
    await bench!.service.save("codex", () => ({ on: true, timeLimit: 1 }));
    const asked: Promise<Record<string, string>> = new Promise((resolve) => {
      (globalThis as Record<string, unknown>).__resolveAsk = resolve;
    });
    fake.set({
      turnScript: [
        {
          request: {
            id: 700,
            method: "item/tool/requestUserInput",
            params: {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              itemId: "q-item",
              questions: [
                {
                  id: "q1",
                  header: "Pick",
                  question: "Which one?",
                  isOther: true,
                  isSecret: false,
                  options: [{ label: "A", description: "first" }],
                },
              ],
              isBlocking: true,
              autoResolutionMs: null,
            },
          },
          wait: true,
        },
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "done" },
          ],
        },
        { complete: "completed" },
      ],
    });
    let askedCalled = false;
    vi.useFakeTimers({ toFake: [...FAKE_TIMERS] });
    const made = await request({
      conversation: "s-q",
      askUser: () => {
        askedCalled = true;
        return asked;
      },
    });
    const result = (async () => {
      const parts: CliChunk[] = [];
      try {
        for await (const part of new CodexDriver().turn(made)) parts.push(part);
        return { parts };
      } catch (error: unknown) {
        return { error };
      }
    })();
    for (let tries = 0; tries < 100_000 && !askedCalled; tries += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(askedCalled).toBe(true);
    await vi.advanceTimersByTimeAsync(3_600_000);
    let settled = false;
    void result.then(() => (settled = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);
    vi.useRealTimers();
    (globalThis as unknown as { __resolveAsk: (value: Record<string, string>) => void }).__resolveAsk({
      "Which one?": "A",
    });
    const finished = await result;
    expect(finished.error).toBeUndefined();
    expect(
      finished.parts!.flatMap((part) => (part.type === "text" ? [part.text] : []))
    ).toEqual(["done"]);
    const reply = fake.received().find((frame) => frame.id === 700);
    expect(reply?.result).toEqual({ answers: { q1: { answers: ["A"] } } });
    await gone();

    // The time of an approval counts.
    fake.forget();
    fake.set({
      turnScript: [
        {
          request: {
            id: 701,
            method: "item/commandExecution/requestApproval",
            params: {
              kind: "command",
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              itemId: "cmd-1",
              startedAtMs: 0,
              approvalId: null,
              environmentId: null,
              command: "ls",
              cwd,
            },
          },
          wait: true,
        },
        { complete: "completed" },
      ],
    });
    let gateCalled = false;
    vi.useFakeTimers({ toFake: [...FAKE_TIMERS] });
    const slow = await request({
      conversation: "s-a",
      gate: () => {
        gateCalled = true;
        return new Promise(() => undefined);
      },
    });
    const approval = (async () => {
      try {
        for await (const _ of new CodexDriver().turn(slow)) void _;
        return undefined;
      } catch (error: unknown) {
        return error;
      }
    })();
    for (let tries = 0; tries < 100_000 && !gateCalled; tries += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(gateCalled).toBe(true);
    await vi.advanceTimersByTimeAsync(120_000);
    vi.useRealTimers();
    expect(await approval).toMatchObject({ stopped: true });
    await gone();
  });

  it("[C27] tells why it failed", async () => {
    await open();
    await bench!.service.update("codex", {
      on: true,
      environment: [{ name: "MY_SECRET", value: "super-secret-token" }],
    });
    fake.set({
      turnScript: [
        {
          notify: [
            "error",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              willRetry: true,
              error: { message: "try again" },
            },
          ],
        },
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "kept" },
          ],
        },
        { complete: "completed" },
      ],
    });
    const chunks = await answer();
    expect(chunks.flatMap((chunk) => (chunk.type === "text" ? [chunk.text] : []))).toEqual(["kept"]);

    fake.forget();
    fake.set({ turnScript: [{ complete: "failed", error: { message: "invalid key super-secret-token" } }] });
    const failure = await answer().catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: 502 });
    expect((failure as Error).message).toContain("invalid key [hidden]");
    expect((failure as Error).message).not.toContain("super-secret-token");
  });

  it("[C28] isolates the program", async () => {
    await open();
    const owner = join(bench!.root, "home", ".codex");
    mkdirSync(owner, { recursive: true });
    writeFileSync(
      join(owner, "config.toml"),
      '[mcp_servers.one]\ncommand = "a"\n[mcp_servers.two]\ncommand = "b"\n'
    );
    await bench!.service.update("codex", {
      mcpServers: [{ name: "ours", command: ["node", "server.js"] }],
    });
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer();
    const start = received("thread/start").at(-1)!.params;
    expect(start.config).toMatchObject({
      model_provider: "openai",
      notify: [],
      features: { hooks: false, plugins: false, apps: false },
      mcp_servers: {
        one: { enabled: false },
        two: { enabled: false },
        ours: { command: "node", args: ["server.js"], enabled: true },
      },
    });

    fake.forget();
    await bench!.service.update("codex", { isolated: false });
    await answer();
    const local = received("thread/start").at(-1)!.params;
    expect(local.config?.model_provider).toBeUndefined();
    expect(local.config?.notify).toBeUndefined();
    expect(local.config?.features).toBeUndefined();
    expect(local.config?.mcp_servers).toBeUndefined();
  });

  it("[C29] shares the configuration by links", async () => {
    const service = await open();
    const owner = join(bench!.root, "home", ".codex");
    mkdirSync(join(owner, "skills"), { recursive: true });
    mkdirSync(join(owner, "plugins"), { recursive: true });
    writeFileSync(join(owner, "config.toml"), "# owner config\n");
    writeFileSync(join(owner, "AGENTS.md"), "OWNER AGENTS");
    writeFileSync(join(owner, "skills", "one.md"), "SKILL");
    writeFileSync(join(owner, "plugins", "one.md"), "PLUGIN");
    fake.set({ turnScript: [{ complete: "completed" }] });
    const work = await service.service.profiles.create("codex", "Work");
    await service.service.profiles.update("codex", work.id, { isDefault: true });
    await service.service.update("codex", { isolated: false });
    await answer();
    const folder = join(bench!.root, "harness", "cli", "codex", work.id);
    for (const name of ["config.toml", "AGENTS.md", "skills", "plugins"]) {
      const entry = join(folder, name);
      expect(lstatSync(entry).isSymbolicLink()).toBe(true);
      expect(readlinkSync(entry)).toBe(join(owner, name));
    }
    for (const name of ["prompts", "rules"]) {
      expect(existsSync(join(folder, name))).toBe(false);
    }

    // Isolated again: the links are gone and their targets are intact.
    await service.service.update("codex", { isolated: true });
    await answer();
    for (const name of ["config.toml", "AGENTS.md", "skills", "plugins"]) {
      expect(existsSync(join(folder, name))).toBe(false);
    }
    expect(readFileSync(join(owner, "AGENTS.md"), "utf8")).toBe("OWNER AGENTS");
    expect(readFileSync(join(owner, "config.toml"), "utf8")).toBe("# owner config\n");

    // Removing the profile keeps the targets too.
    await service.service.profiles.update("codex", "terminal", { isDefault: true });
    await service.service.profiles.remove("codex", work.id);
    expect(readFileSync(join(owner, "AGENTS.md"), "utf8")).toBe("OWNER AGENTS");
    expect(readFileSync(join(owner, "skills", "one.md"), "utf8")).toBe("SKILL");
  });

  it("[C30] trusts no folder", async () => {
    await open();
    const owner = join(bench!.root, "home", ".codex");
    mkdirSync(owner, { recursive: true });
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer();
    const start = received("thread/start").at(-1)!.params;
    expect(start.config?.projects).toEqual({ [cwd]: { trust_level: "untrusted" } });

    // A configuration that already trusts the workspace is left as it is, byte for byte.
    const toml = `[projects."${cwd}"]\ntrust_level = "trusted"\n# keep these bytes\n`;
    writeFileSync(join(owner, "config.toml"), toml);
    fake.forget();
    await answer();
    const trusted = received("thread/start").at(-1)!.params;
    expect(trusted.config?.projects?.[cwd]?.trust_level).not.toBe("untrusted");
    expect(readFileSync(join(owner, "config.toml"), "utf8")).toBe(toml);
  });

  it("[C31] answers what it does not know", async () => {
    await open();
    fake.set({
      turnScript: [
        {
          request: {
            id: 901,
            method: "item/fancyThing/request",
            params: { threadId: "{{threadId}}", turnId: "{{turnId}}" },
          },
          wait: true,
        },
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "go on" },
          ],
        },
        { complete: "completed" },
      ],
    });
    const chunks = await answer();
    expect(chunks.flatMap((chunk) => (chunk.type === "text" ? [chunk.text] : []))).toEqual([
      "go on",
    ]);
    const reply = fake.received().find((frame) => frame.id === 901);
    expect(reply?.error?.code).toBe(-32601);
  });

  it("[C32] logs no content", async () => {
    await open();
    await bench!.service.update("codex", {
      on: true,
      environment: [{ name: "SECRET_VARIABLE", value: "SECRET-ENV-VALUE" }],
    });
    fake.set({ turnScript: [{ complete: "completed" }] });
    const logsBefore = bench!.log.length;
    await answer({ prompt: "SECRET-PROMPT-TEXT" });
    const log = bench!.log.slice(logsBefore);
    const startLine = log.filter(({ message }) => message === "CLI process started");
    const endLine = log.filter(({ message }) => message === "CLI process ended");
    expect(startLine).toHaveLength(1);
    expect(endLine).toHaveLength(1);
    expect(startLine[0].meta).toMatchObject({ cli: "codex" });
    expect(endLine[0].meta).toMatchObject({ cli: "codex" });
    const logged = JSON.stringify(bench!.log);
    for (const hidden of ["SECRET-PROMPT-TEXT", "SECRET-ENV-VALUE", "app-server", "gpt-6"]) {
      expect(logged).not.toContain(hidden);
    }
  });
});
