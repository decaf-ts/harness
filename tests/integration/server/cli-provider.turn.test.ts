import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, putJson, request } from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { installFakeClaude, isRunning, type FakeClaude } from "./fixtures/fake-claude";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

describe("a conversation with a CLI, in the built server", () => {
  let root: string;
  let fake: FakeClaude;
  let server: ServerLife | undefined;
  const config = process.env.CLAUDE_CONFIG_DIR;

  // The server must see no login of this computer, only the one of the fake.
  beforeAll(() => delete process.env.CLAUDE_CONFIG_DIR);
  afterAll(() => {
    if (config !== undefined) process.env.CLAUDE_CONFIG_DIR = config;
  });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-cli-"));
    mkdirSync(join(root, "home"));
    mkdirSync(join(root, "project"));
    fake = installFakeClaude(join(root, "bin"));
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    await removeDir(root);
  });

  /**
   * Starts the server with the CLI on, a process for each message, and gives a conversation in a
   * workspace. `cli-provider.live.test.ts` has the process that stays open.
   */
  const conversation = async (variables: Record<string, string> = {}): Promise<string> => {
    server = await startServer(root, { PATH: fake.searchPath, HOME: join(root, "home"), ...variables });
    expect((await putJson(`${server.url}/cli/claude`, { on: true, way: "turn" })).status).toBe(200);
    const made = await postJson<{ workspace: { workspaceId: string } }>(`${server.url}/workspaces`, {
      path: realpathSync(join(root, "project")),
    });
    const session = await postJson<{ sessionId: string }>(`${server.url}/sessions`, {
      workspaceId: made.body.workspace.workspaceId,
    });
    return `${server.url}/sessions/${session.body.sessionId}`;
  };
  const send = (session: string, content: string) =>
    postJson(`${session}/messages`, { content, provider: "claude-cli", model: "large" });
  const ended = (session: string, turns: number) =>
    waitFor(
      async () => (await request<Array<{ type: string; payload: any }>>(`${session}/events`)).body,
      (events) => events.filter(({ type }) => type === "turn/end").length === turns,
      30000
    );
  /** The messages of the user the program received. */
  const received = () => fake.received().filter(({ type }) => type === "user");
  const conversations = () => fake.calls().filter(({ args }) => args.includes("--include-partial-messages"));

  it("C20 resumes with only the new message", async () => {
    const session = await conversation();
    fake.set({ turn: { session: "native-1", text: "one" } });
    await send(session, "hello");
    const events = await ended(session, 1);
    expect(events.find(({ type }) => type === "assistant/message")?.payload).toMatchObject({
      message: { content: [{ type: "text", text: "one" }] },
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 3, cacheWriteTokens: 2 },
    });
    await send(session, "again");
    await ended(session, 2);
    expect(conversations().map(({ args }) => args.filter((arg) => arg.includes("native-1")))).toEqual([
      [],
      ["--resume=native-1"],
    ]);
    expect(received().map(({ message }) => message.content)).toEqual(["hello", "again"]);
    for (const { cwd, env } of conversations()) {
      expect(cwd).toBe(realpathSync(join(root, "project")));
      expect(Object.keys(env).filter((name) => /^HARNESS_|^[A-Z0-9]+__/.test(name))).toEqual([]);
    }
  });

  it("C28 not isolated uses the settings of Claude Code: the mode of the chat reaches the program", async () => {
    // A default of the deployment that nobody chose skips no question of the program.
    const session = await conversation({ HARNESS__SANDBOX__MODE: "danger-full-access" });
    fake.set({ turn: { session: "native-1", text: "one" } });
    await send(session, "hello");
    await ended(session, 1);
    // Both are narrower than the default, so neither needs the approval of a person.
    for (const [turns, mode] of [[2, "edits"], [3, "agent"]] as const) {
      expect((await postJson(`${session}/permission`, { mode })).status).toBe(200);
      await send(session, mode);
      await ended(session, turns);
    }
    const flags = conversations().map(({ args }) => args.join(" "));
    expect(flags.map((line) => line.match(/--permission-mode[= ](\w+)/)?.[1])).toEqual([
      "default",
      "acceptEdits",
      "default",
    ]);
    expect(flags.filter((line) => line.includes("dangerously-skip-permissions"))).toEqual([]);
  });

  it("C32 a stop ends the whole process group", async () => {
    const session = await conversation();
    fake.set({ turn: { hang: true } });
    await send(session, "hello");
    const calls = await waitFor(
      async () => conversations(),
      (list) => list.some(({ child }) => child !== undefined),
      30000
    );
    const { pid, child } = calls.find((entry) => entry.child !== undefined)!;
    expect([pid, child!].map(isRunning)).toEqual([true, true]);
    expect((await postJson<{ cancelled: boolean }>(`${session}/turns/current/cancel`, {})).body.cancelled).toBe(true);
    await waitFor(
      async () => [pid, child!].map(isRunning),
      (running) => !running.includes(true),
      10000
    );
    await ended(session, 1);
    // It is not sent again.
    expect(received()).toHaveLength(1);
  });
});
