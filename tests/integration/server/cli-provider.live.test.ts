import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, putJson, request } from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { installFakeClaude, isRunning, type FakeClaude } from "./fixtures/fake-claude";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

const TOKEN = "the-login-token-of-the-user";

describe("a conversation a CLI keeps open, in the built server", () => {
  let root: string;
  let fake: FakeClaude;
  let server: ServerLife | undefined;
  let workspaceId: string;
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

  const cli = (path = "") => `${server!.url}/cli/claude${path}`;
  const turnOn = () => putJson(cli(), { on: true });
  const start = async (): Promise<void> => {
    server = await startServer(root, { PATH: fake.searchPath, HOME: join(root, "home") });
    expect((await turnOn()).status).toBe(200);
    const made = await postJson<{ workspace: { workspaceId: string } }>(`${server.url}/workspaces`, {
      path: realpathSync(join(root, "project")),
    });
    workspaceId = made.body.workspace.workspaceId;
  };
  const conversation = async (): Promise<{ id: string; url: string }> => {
    const session = await postJson<{ sessionId: string }>(`${server!.url}/sessions`, { workspaceId });
    const id = session.body.sessionId;
    return { id, url: `${server!.url}/sessions/${id}` };
  };
  const send = (session: { url: string }, content: string) =>
    postJson(`${session.url}/messages`, { content, provider: "claude-cli", model: "large" });
  const events = async (session: { url: string }) =>
    (await request<Array<{ type: string; payload: any }>>(`${session.url}/events`)).body;
  const ended = (session: { url: string }, turns: number) =>
    waitFor(
      () => events(session),
      (list) => list.filter(({ type }) => type === "turn/end").length === turns,
      30000
    );
  /** The starts of the program for a conversation. */
  const processes = () => fake.calls().filter(({ args }) => args.includes("--include-partial-messages"));
  const received = () => fake.received().filter(({ type }) => type === "user");
  const cancel = (session: { url: string }) => postJson(`${session.url}/turns/current/cancel`, {});

  /** A conversation whose message was answered: its process stays. */
  const answered = async () => {
    const session = await conversation();
    fake.forget();
    fake.set({});
    await send(session, "hello");
    await ended(session, 1);
    const [{ pid }] = processes();
    expect(isRunning(pid)).toBe(true);
    return { session, pid };
  };
  /** A conversation whose process was started and did not answer yet. */
  const starting = async () => {
    const session = await conversation();
    fake.forget();
    fake.set({ turn: { stall: true } });
    await send(session, "hello");
    const [{ pid }] = await waitFor(
      async () => processes(),
      (list) => list.length > 0,
      30000
    );
    return { session, pid };
  };
  const dies = (pid: number) =>
    waitFor(
      async () => isRunning(pid),
      (running) => !running,
      15000
    );

  it("C33 answers two messages with one process", async () => {
    await start();
    fake.set({ turn: { session: "native-1", text: "one" } });
    const session = await conversation();
    await send(session, "hello");
    await ended(session, 1);
    await send(session, "again");
    const list = await ended(session, 2);
    expect(processes()).toHaveLength(1);
    expect(isRunning(processes()[0].pid)).toBe(true);
    expect(received().map(({ message }) => message.content)).toEqual(["hello", "again"]);
    expect(
      list
        .filter(({ type }) => type === "assistant/message")
        .map(({ payload }) => payload.message.content[0].text)
    ).toEqual(["one", "one"]);
  });

  it("C38 ends the process with its owner: the archive", async () => {
    await start();
    const archive = (id: string, body: object) =>
      postJson(`${server!.url}/workspaces/sessions/${id}/archive`, body);
    const kept = await answered();
    expect((await archive(kept.session.id, {})).status).toBeLessThan(300);
    await dies(kept.pid);
    const early = await starting();
    expect((await archive(early.session.id, { stopActivity: true })).status).toBeLessThan(300);
    await dies(early.pid);
  });

  it("C38 ends the process with its owner: the CLI turned off", async () => {
    await start();
    const kept = await answered();
    await putJson(cli(), { on: false });
    expect(isRunning(kept.pid)).toBe(false);
    await turnOn();
    const early = await starting();
    await putJson(cli(), { on: false });
    await dies(early.pid);
  });

  it("C38 ends the process with its owner: the plugin turned off", async () => {
    await start();
    const toggle = (action: "enable" | "disable") =>
      postJson(`${server!.url}/plugins/${encodeURIComponent("@decaf-ts/harness-providers")}/${action}`, {});
    const kept = await answered();
    const early = await starting();
    expect((await toggle("disable")).status).toBeLessThan(300);
    await dies(kept.pid);
    await dies(early.pid);
  });

  it("C38 ends the process with its owner: the server stopped", async () => {
    await start();
    const kept = await answered();
    const early = await starting();
    await server!.close();
    server = undefined;
    await dies(kept.pid);
    await dies(early.pid);
  });

  /** A profile with a login of its own, signed in and the default one. */
  const profile = async (): Promise<{ id: string; folder: string }> => {
    const made = await postJson<{ id: string }>(cli("/profiles"), { name: "work" });
    const { id } = made.body;
    const folder = join(root, "harness", "cli", "claude", id);
    writeFileSync(join(folder, "fake-login.json"), JSON.stringify({ authMethod: "oauth_token" }));
    expect((await putJson(cli(`/profiles/${id}`), { isDefault: true, token: TOKEN })).status).toBe(200);
    return { id, folder };
  };

  it("C49 removes a profile that is free: not one that is answering", async () => {
    await start();
    const { id } = await profile();
    const session = await conversation();
    fake.forget();
    fake.set({ turn: { hang: true } });
    await send(session, "hello");
    const [{ pid }] = await waitFor(
      async () => processes(),
      (list) => list.length > 0,
      30000
    );
    // Not the default one any more: only the answer keeps it.
    expect((await putJson(cli("/profiles/terminal"), { isDefault: true })).status).toBe(200);
    const remove = () => request(cli(`/profiles/${id}`), { method: "DELETE" });
    expect((await remove()).status).toBe(409);
    await cancel(session);
    await ended(session, 1);
    expect((await remove()).status).toBe(200);
    await dies(pid);
  });

  it("C50 keeps a login token in the encrypted store: the program of a conversation gets it", async () => {
    await start();
    const { folder } = await profile();
    const { pid, session } = await answered();
    const [call] = processes();
    expect(call.pid).toBe(pid);
    expect(call.env.CLAUDE_CODE_OAUTH_TOKEN).toBe(TOKEN);
    expect(call.env.CLAUDE_CONFIG_DIR).toBe(folder);
    expect(JSON.stringify(await events(session))).not.toContain(TOKEN);
  });

  it("C51 a line NOTE of the program is kept while it works", async () => {
    await start();
    const agent = await postJson<{ id: string }>(`${server!.url}/agents`, {
      name: "CLI Worker",
      persona: "Works with the program.",
      provider: "claude-cli",
      model: "large",
    });
    expect(agent.status).toBe(201);
    const task = await postJson<{ id: string }>(`${server!.url}/tasks`, {
      title: "CLI task",
      status: "todo",
      kind: "work",
      agentProfileId: agent.body.id,
      workspaceId,
    });
    expect(task.status).toBe(201);
    fake.forget();
    fake.set({
      turn: {
        session: "native-note",
        text: "NOTE: Ran the suite\n",
        thinking: "Now the next step",
        hang: true,
      },
    });
    const started = await postJson(
      `${server!.url}/tasks/${task.body.id}/start`,
      {}
    );
    expect(started.status, started.text).toBe(201);
    await waitFor(
      async () => {
        const read = await request<{ note?: { text: string; at: number }; status: string }>(
          `${server!.url}/tasks/${task.body.id}`
        );
        return read.body;
      },
      (task) => task.note?.text === "Ran the suite" && task.status === "in_progress",
      30000
    );
    const view = await request<{ note?: { text: string; at: number }; noteAt?: number; status: string }>(
      `${server!.url}/tasks/${task.body.id}`
    );
    expect(view.body.status).toBe("in_progress");
    expect(view.body.note?.text).toBe("Ran the suite");
    expect(view.body.noteAt).toBe(view.body.note?.at);
  });
});
