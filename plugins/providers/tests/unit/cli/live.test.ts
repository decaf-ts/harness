import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import type { ChildProcess } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ModelService } from "@decaf-ts/core";
import type { LlmRequest } from "@decaf-ts/harness/llm";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import { ClaudeDriver } from "../../../src/cli/backend/claude/ClaudeDriver";
import type { ClaudeSdkLoader } from "../../../src/cli/backend/claude/live";
import type { CliChunk } from "../../../src/cli/backend/CliDriver";
import { CliSession } from "../../../src/cli/shared/models/CliSession";
import {
  FAKE_LOGIN,
  FAKE_USAGE,
  isRunning,
  type FakeClaude,
} from "../../../../../tests/integration/server/fixtures/fake-claude";
import { expireLogin } from "./fake-query";
import { fakePermissions, openBench, type CliBench } from "./support";

/** One `query` the driver made, with the messages its process received. */
interface Started {
  options: Record<string, any>;
  contents: string[];
  child: ChildProcess;
  /** Permission modes it was told to take while it ran. */
  modes: string[];
}
/** The messages one message of the user is answered with. */
type Script = (started: Started, content: string) => unknown[] | AsyncIterable<unknown>;

const init = (id: string) => ({ type: "system", subtype: "init", session_id: id });
const delta = (value: object) => ({
  type: "stream_event",
  parent_tool_use_id: null,
  event: { type: "content_block_delta", delta: value },
});
const text = (value: string) => delta({ type: "text_delta", text: value });
const thinking = (value: string) => delta({ type: "thinking_delta", thinking: value });
const USAGE = { input_tokens: 1, output_tokens: 2 };
const done = { type: "result", subtype: "success", is_error: false, result: "", usage: USAGE };
const answers = (value = "one", session = "n-1"): Script => () => [init(session), text(value), done];
const breaks = (message: string, ...first: unknown[]): Script =>
  async function* () {
    yield* first;
    throw new Error(message);
  };

const user = (content: string) => ({ id: `user-${content}`, role: "user" as const, content });
const assistant = (content: string) => ({ id: `a-${content}`, role: "assistant" as const, content });
const first = (sessionId = "s-1", model = "opus"): LlmRequest => ({
  sessionId,
  model,
  messages: [user("hello")],
});
const second = (sessionId = "s-1", model = "opus"): LlmRequest => ({
  sessionId,
  model,
  messages: [user("hello"), assistant("one"), user("again")],
});

describe("a conversation kept open", () => {
  let bench: CliBench | undefined;
  let fake: FakeClaude;
  let cwd: string;
  let started: Started[];
  /** The next answers, in order; then {@link answers}. */
  let scripts: Script[];
  let preset: string;
  /** Tools a person was asked about. */
  let asked: string[];

  /** A fake `query` that reads its input one message at a time, over a process that ends with it. */
  const sdk: ClaudeSdkLoader = async () => ({
    query: (({ prompt, options }: any) => {
      // `cat` leaves when its input ends, as the program does.
      const child = options.spawnClaudeCodeProcess({ command: "/bin/cat", args: [], env: options.env });
      const call: Started = { options, contents: [], child, modes: [] };
      started.push(call);
      return Object.assign(
        (async function* () {
          for await (const message of prompt) {
            const content = message.message.content;
            call.contents.push(content);
            yield* (scripts.shift() ?? answers())(call, content) as AsyncIterable<never>;
          }
        })(),
        {
          close: () => child.stdin.end(),
          setPermissionMode: async (mode: string) => void call.modes.push(mode),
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
    fake = bench.install();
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
            asked.push(call.name);
            return false;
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
  const stored = async (sessionId = "s-1") =>
    ModelService.forModel<CliSession, ModelService<CliSession>>(CliSession).read(`claude.${sessionId}`);
  const running = () => started.filter(({ child }) => isRunning(child.pid!));
  const gone = async (): Promise<void> => {
    for (let tries = 0; bench!.service.processes.size && tries < 500; tries += 1) {
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => process.nextTick(resolve));
    }
  };
  const signedIn = (profile: string, login: Record<string, unknown>) =>
    writeFileSync(
      join(bench!.root, "harness", "cli", "claude", profile, "fake-login.json"),
      JSON.stringify(login)
    );

  beforeEach(() => {
    started = [];
    scripts = [];
    preset = "workspace-write";
    asked = [];
  });
  afterEach(async () => {
    vi.useRealTimers();
    await bench?.close();
    bench = undefined;
  });

  it("C34 falls back to one process for the message", async () => {
    await open();
    scripts = [breaks("it died"), answers("by itself")];
    expect(said(await send(first()))).toEqual(["by itself"]);
    expect(started).toHaveLength(2);
    expect(started.map(({ contents }) => contents)).toEqual([["hello"], ["hello"]]);
    expect(running()).toEqual([]);
    expect((await stored()).nativeId).toBe("n-1");

    // A kept process that died between two messages is replaced too, with the session resumed.
    await send(second());
    expect(started).toHaveLength(3);
    started[2].child.kill("SIGKILL");
    await gone();
    await send(second());
    expect(started).toHaveLength(4);
    expect(started[3].options.resume).toBe("n-1");
    expect(started[3].contents).toEqual(["again"]);
  });

  it("C35 never repeats after output", async () => {
    const service = await open();
    const bash = async function* (call: Started) {
      await call.options.canUseTool("Bash", {}, { signal: new AbortController().signal, toolUseID: "t" });
      yield* [];
      throw new Error("it died");
    };
    const ran = async function* (call: Started) {
      // A rule of the program let it run: only the hook knows.
      const hook = call.options.hooks.PreToolUse[0].hooks[0];
      await hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {}, tool_use_id: "t" });
      yield* [];
      throw new Error("it died");
    };
    const dies = [breaks("it died", text("par")), breaks("it died", thinking("hm")), bash, ran];
    for (const [index, script] of dies.entries()) {
      scripts = [script];
      await expect(send(first(`s-${index}`))).rejects.toMatchObject({
        noFallback: true,
        message: expect.stringContaining("it died"),
      });
      expect(started).toHaveLength(index + 1);
      expect(started[index].contents).toEqual(["hello"]);
    }
    await gone();
    expect(service.processes.size).toBe(0);
  });

  it("C37 ends an idle process and resumes", async () => {
    const service = await open();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "process.hrtime", "captureStackTrace", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "performance", "Date"] });
    await send(first());
    await vi.advanceTimersByTimeAsync(10 * 60_000 - 1);
    expect(running()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await gone();
    expect(service.processes.size).toBe(0);
    await send(second());
    expect(started).toHaveLength(2);
    expect(started[1].options.resume).toBe("n-1");
    expect(started[1].contents).toEqual(["again"]);
  });

  it("C39 uses the new choice in the next message", async () => {
    await open();
    await send(first());
    await send(second());
    expect(started).toHaveLength(1);
    await send(second("s-1", "haiku"));
    expect(started).toHaveLength(2);
    expect(started[1].options).toMatchObject({ model: "haiku", resume: "n-1" });
    await send({ ...second("s-1", "haiku"), reasoning: { effort: "high" } });
    expect(started).toHaveLength(3);
    expect(started[2].options).toMatchObject({ effort: "high", resume: "n-1" });
    expect(running()).toEqual([started[2]]);

    // Another approval mode: a new process, which resumes and asks by the new one.
    const verdicts: unknown[] = [];
    const tool: Script = async function* (call) {
      const signal = new AbortController().signal;
      verdicts.push(await call.options.canUseTool("Bash", {}, { signal, toolUseID: "t" }));
      yield* [init("n-1"), text("one"), done];
    };
    scripts = [tool, tool];
    await send({ ...second("s-1", "haiku"), reasoning: { effort: "high" } });
    preset = "danger-full-access";
    await send({ ...second("s-1", "haiku"), reasoning: { effort: "high" } });
    expect(verdicts).toMatchObject([{ behavior: "deny" }, { behavior: "allow" }]);
    expect(started).toHaveLength(4);
    expect(started[3].options).toMatchObject({ permissionMode: "bypassPermissions", resume: "n-1" });
    expect(running()).toEqual([started[3]]);
  });

  it("C39 uses the new choice in the next message: the program mode of each mode, kept", async () => {
    await open();
    const rows = [
      ["ask", "default", "ask"],
      ["workspace-write", "acceptEdits", undefined],
      ["auto", "auto", undefined],
      ["danger-full-access", "bypassPermissions", undefined],
      ["read-only", "default", "ask"],
    ] as const;
    for (const isolated of [true, false]) {
      await bench!.service.update("claude", { isolated });
      for (const [name, program, decision] of rows) {
        preset = name;
        await send(second());
        await send(second());
        const { options, contents } = started.at(-1)!;
        const output = await options.hooks.PreToolUse[0].hooks[0]({
          hook_event_name: "PreToolUse",
          tool_name: "Bash",
          tool_input: { command: "ls" },
          tool_use_id: "t",
        });
        expect([name, isolated, options.permissionMode, output.hookSpecificOutput?.permissionDecision]).toEqual(
          [name, isolated, program, decision]
        );
        expect(options.allowDangerouslySkipPermissions).toBe(program === "bypassPermissions" || undefined);
        expect(contents).toHaveLength(2);
      }
    }
    expect(started).toHaveLength(10);
  });

  it("C39 uses the new choice in the next message: a mode that gets narrower while answering", async () => {
    await open();
    preset = "danger-full-access";
    const decisions: unknown[] = [];
    const narrowing: Script = async function* (call) {
      const hook = call.options.hooks.PreToolUse[0].hooks[0];
      const use = async () =>
        (
          await hook({
            hook_event_name: "PreToolUse",
            tool_name: "Bash",
            tool_input: { command: "ls" },
            tool_use_id: "t",
          })
        ).hookSpecificOutput?.permissionDecision;
      decisions.push(await use());
      preset = "ask";
      decisions.push(await use());
      const signal = new AbortController().signal;
      decisions.push((await call.options.canUseTool("Bash", {}, { signal, toolUseID: "t" })).behavior);
      // Widened again: the program stays where it was put.
      preset = "danger-full-access";
      yield* [init("n-1"), text("one"), done];
    };
    scripts = [narrowing];
    await send(first());
    expect(decisions).toEqual([undefined, "ask", "deny"]);
    expect(asked).toEqual(["Bash"]);
    expect(started[0].modes).toEqual(["default"]);
    // Its mode is no longer the one it was started with: the next message takes another.
    await send(second());
    expect(started).toHaveLength(2);
    expect(started[1].options).toMatchObject({ permissionMode: "bypassPermissions", resume: "n-1" });
  });

  it("C40 keeps five processes at most", async () => {
    const service = await open();
    for (let index = 1; index <= 5; index += 1) await send(first(`s-${index}`));
    // The second conversation is now the one idle longest.
    await send(second("s-1"));
    await send(first("s-6"));
    await gone();
    expect(running()).toEqual([started[0], ...started.slice(2)]);

    const waiting: Array<() => void> = [];
    const busy: Script = async function* () {
      await new Promise<void>((resolve) => waiting.push(resolve));
      yield* [init("n-1"), text("one"), done];
    };
    scripts = [busy, busy, busy, busy, busy];
    const answering = [1, 3, 4, 5, 6].map((index) => send(second(`s-${index}`)));
    while (waiting.length < 5) await new Promise((resolve) => setImmediate(resolve));
    expect(service.processes.size).toBe(5);
    expect(said(await send(first("s-7")))).toEqual(["one"]);
    // Answered by a process of its own, which is gone.
    expect(started.at(-1)!.child.exitCode).toBe(0);
    waiting.forEach((release) => release());
    await Promise.all(answering);
    expect(service.processes.size).toBe(5);
  });

  it("C66 two calls at once start one process", async () => {
    await open();
    const [one, other] = await Promise.all([send(first()), send(first())]);
    expect([said(one), said(other)]).toEqual([["one"], ["one"]]);
    expect(started).toHaveLength(1);
    expect(started[0].contents).toEqual(["hello", "hello"]);
  });

  it("C46 refuses a repeated login", async () => {
    const service = await open();
    const copy = await service.profiles.create("claude", "copy");
    signedIn(copy.id, FAKE_LOGIN);
    await service.profiles.update("claude", copy.id, { isDefault: true });
    await expect(send(first())).rejects.toMatchObject({
      code: 409,
      message: expect.stringContaining('the profile "copy" has the same login'),
    });
    expect(started).toEqual([]);
  });

  it("C47 a conversation keeps its profile", async () => {
    const service = await open();
    await send(first());
    const work = await service.profiles.create("claude", "work");
    signedIn(work.id, { ...FAKE_LOGIN, email: "work@example.test" });
    await service.profiles.update("claude", work.id, { isDefault: true });
    await send(second());
    await send(first("s-2"));
    const folder = join(bench!.root, "harness", "cli", "claude", work.id);
    expect(started.map(({ options }) => options.env.CLAUDE_CONFIG_DIR)).toEqual([undefined, folder]);
    expect(started[0].contents).toEqual(["hello", "again"]);
    expect((await stored()).profile).toBe("terminal");
    expect((await stored("s-2")).profile).toBe(work.id);
  });

  it("C48 never runs on another login", async () => {
    const service = await open();
    const work = await service.profiles.create("claude", "work");
    await service.profiles.update("claude", work.id, { isDefault: true });
    await expect(send(first())).rejects.toMatchObject({
      code: 409,
      message: expect.stringContaining('the profile "work" is signed out'),
    });
    expect(started).toEqual([]);
    expect(service.processes.size).toBe(0);
  });

  it("C72 moves the conversation of a removed profile", async () => {
    const service = await open();
    const work = await service.profiles.create("claude", "work");
    signedIn(work.id, { ...FAKE_LOGIN, email: "work@example.test" });
    await service.profiles.update("claude", work.id, { isDefault: true });
    await send(first());
    await service.profiles.update("claude", "terminal", { isDefault: true });
    await service.profiles.remove("claude", work.id);
    // Its process went with its folder.
    expect(service.processes.size).toBe(0);
    await send(second());
    expect(started).toHaveLength(2);
    expect(started[1].options.env).not.toHaveProperty("CLAUDE_CONFIG_DIR");
    expect(started[1].options).not.toHaveProperty("resume");
    expect(started[1].contents[0]).toContain("[user]\nhello\n\n[assistant]\none");
    expect((await stored()).profile).toBe("terminal");
  });

  it("C67 logs the life of a process without its content: the fallback", async () => {
    await open();
    scripts = [breaks("secret words of the program")];
    await send(first());
    expect(bench!.log).toContainEqual({
      message: "CLI process replaced by one for the message",
      meta: { cli: "claude", conversation: "s-1", reason: "it failed before any output" },
    });
    expect(JSON.stringify(bench!.log)).not.toContain("secret words");
    expect(JSON.stringify(bench!.log)).not.toContain("hello");
  });

  it("does not replace a process that stays when the way is live, except to rebuild a lost session", async () => {
    await open({ way: "live" });
    scripts = [breaks("it died")];
    await expect(send(first())).rejects.toThrow(/it died/);
    expect(started).toHaveLength(1);
    await send(first());
    await bench!.service.conversations.end("claude", "test");
    scripts = [breaks("No conversation found"), breaks("No conversation found"), answers("rebuilt", "n-2")];
    expect(said(await send(second()))).toEqual(["rebuilt"]);
    expect(started.at(-1)!.options).not.toHaveProperty("resume");
    expect((await stored()).nativeId).toBe("n-2");
  });

  it("starts a new process after the login changes to another account", async () => {
    const service = await open();
    await send(first());
    expect(started).toHaveLength(1);
    fake.set({ login: { ...FAKE_LOGIN, email: "other@example.test" } });
    await send(second());
    expect(started).toHaveLength(2);
    expect(started[1].options.resume).toBe("n-1");
    expect(running()).toEqual([started[1]]);
    expect(service.processes.size).toBe(1);
  });

  it("asks the quota through the process of a conversation", async () => {
    const service = await open();
    await send(first());
    expect(await service.quota.read("claude")).toMatchObject({ plan: "from-the-conversation", stale: false });
    // Also with a login that only a conversation may start.
    expireLogin(bench!.root);
    expect(await service.quota.read("claude", { refresh: true })).toMatchObject({
      plan: "from-the-conversation",
      stale: false,
    });
    expect(started).toHaveLength(1);
  });
});
