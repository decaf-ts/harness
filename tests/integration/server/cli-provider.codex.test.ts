import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, putJson, request } from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { isRunning } from "./fixtures/fake-claude";
import {
  FAKE_CODEX_ACCOUNT,
  FAKE_CODEX_VERSION,
  installFakeCodex,
  type FakeCodex,
} from "./fixtures/fake-codex";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

const ONE = [
  {
    notify: [
      "item/agentMessage/delta",
      { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "one" },
    ],
  },
  { complete: "completed" as const },
];

describe("Codex in the built server", () => {
  let root: string;
  let fake: FakeCodex;
  let server: ServerLife | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-cli-codex-"));
    mkdirSync(join(root, "home"));
    mkdirSync(join(root, "project"));
    fake = installFakeCodex(join(root, "bin"));
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    await removeDir(root);
  });

  const start = async (overrides: Record<string, string> = {}): Promise<void> => {
    server = await startServer(root, {
      PATH: fake.searchPath,
      HOME: join(root, "home"),
      ...overrides,
    });
  };

  const workspace = async (): Promise<string> => {
    const made = await postJson<{ workspace: { workspaceId: string } }>(
      `${server!.url}/workspaces`,
      { path: realpathSync(join(root, "project")) }
    );
    return made.body.workspace.workspaceId;
  };

  const conversation = async (workspaceId: string): Promise<string> => {
    const made = await postJson<{ sessionId: string }>(`${server!.url}/sessions`, {
      workspaceId,
    });
    return `${server!.url}/sessions/${made.body.sessionId}`;
  };

  const ended = (session: string, turns: number) =>
    waitFor(
      async () => (await request<Array<{ type: string; payload: any }>>(`${session}/events`)).body,
      (events) => events.filter(({ type }) => type === "turn/end").length === turns,
      30000
    );

  const send = (session: string, content: string) =>
    postJson(`${session}/messages`, { content, provider: "codex-cli", model: "gpt-6" });

  const received = (method: string) =>
    fake
      .received()
      .filter((frame) => frame.method === method && frame.id !== undefined && frame.id !== null);

  it("[C46] offers Codex", async () => {
    await start();
    const listed = await request<any[]>(`${server!.url}/cli`);
    expect(listed.status).toBe(200);
    expect(listed.body.map(({ id }) => id)).toEqual(["claude", "codex"]);
    const claude = listed.body.find(({ id }) => id === "claude");
    const codex = listed.body.find(({ id }) => id === "codex");
    expect(claude).toMatchObject({ installed: false, signedIn: false, on: false });
    expect(codex).toMatchObject({
      id: "codex",
      label: "Codex",
      installed: true,
      version: FAKE_CODEX_VERSION,
      signedIn: true,
      account: FAKE_CODEX_ACCOUNT.email,
      plan: FAKE_CODEX_ACCOUNT.planType,
      on: false,
    });
    const view = (await request<any>(`${server!.url}/cli/codex`)).body;
    expect(view).toMatchObject({ isolated: true, on: false });

    expect((await putJson(`${server!.url}/cli/codex`, { on: true, way: "turn" })).status).toBe(
      200
    );
    const providers = (
      await request<Array<{ id: string; models: string[]; ownTools?: boolean }>>(
        `${server!.url}/ai/providers`
      )
    ).body;
    expect(providers.find(({ id }) => id === "codex-cli")).toMatchObject({
      id: "codex-cli",
      models: ["gpt-6"],
      ownTools: true,
    });

    fake.forget();
    fake.set({ turnScript: ONE });
    const workspaceId = await workspace();
    const session = await conversation(workspaceId);
    await send(session, "hello");
    const first = await ended(session, 1);
    expect(
      first.find(({ type }) => type === "assistant/message")?.payload.message.content[0].text
    ).toBe("one");
    await send(session, "again");
    const second = await ended(session, 2);
    expect(
      second.filter(({ type }) => type === "assistant/message").at(-1)?.payload.message.content[0]
        .text
    ).toBe("one");
    expect(received("thread/start")).toHaveLength(1);
    const resumed = received("thread/resume");
    expect(resumed).toHaveLength(1);
    expect(resumed[0]!.params.threadId).toBe("thread-1");
    expect(received("turn/start")).toHaveLength(2);
  });

  it("[C33b] sends the mode of the chat as the profiles of Codex", async () => {
    execFileSync("git", ["init", "-q", join(root, "project")]);
    await start({ HARNESS__SANDBOX__MODE: "danger-full-access" });
    expect((await putJson(`${server!.url}/cli/codex`, { on: true, way: "turn" })).status).toBe(200);
    const workspaceId = await workspace();
    const session = await conversation(workspaceId);
    const project = realpathSync(join(root, "project"));
    const gitDir = realpathSync(join(project, ".git"));
    const hooks = realpathSync(join(project, ".git", "hooks"));

    expect((await postJson(`${session}/permission`, { mode: "auto" })).status).toBe(200);
    fake.forget();
    fake.set({ turnScript: ONE });
    await send(session, "auto");
    await ended(session, 1);
    const auto = received("thread/start").at(-1)!.params;
    expect([auto.permissions, auto.approvalPolicy, auto.sandbox]).toEqual([
      "harness-auto",
      "on-request",
      undefined,
    ]);
    expect(auto.config.permissions.harness).toMatchObject({ extends: ":workspace" });
    expect(auto.config.permissions.harness.network).toBeUndefined();
    expect(auto.config.permissions.harness.filesystem[gitDir]).toBeUndefined();
    expect(auto.config.permissions["harness-auto"].extends).toBe(":workspace");
    expect(auto.config.permissions["harness-auto"].network).toEqual({ enabled: true });
    expect(auto.config.permissions["harness-auto"].filesystem[gitDir]).toBe("write");
    expect(auto.config.permissions["harness-auto"].filesystem[hooks]).toBe("read");
    expect(
      Object.entries(auto.config.permissions["harness-auto"].filesystem)
        .filter(([, value]) => value === "write")
        .map(([path]) => path)
    ).toEqual([gitDir]);
    expect(
      Object.values(auto.config.permissions.harness.filesystem).every((value) => value === "read")
    ).toBe(true);

    expect((await postJson(`${session}/permission`, { mode: "edits" })).status).toBe(200);
    fake.forget();
    fake.set({ turnScript: ONE });
    await send(session, "edits");
    await ended(session, 2);
    const edits = received("thread/resume").at(-1)!.params;
    expect([edits.permissions, edits.approvalPolicy, edits.sandbox]).toEqual([
      "harness",
      "on-request",
      undefined,
    ]);
    expect(edits.config.permissions).toEqual(auto.config.permissions);
  });

  it("[C54] lists the account", async () => {
    await start();
    const accounts = async () =>
      (await request<{ accounts: Array<Record<string, any>> }>(`${server!.url}/usage/accounts`)).body.accounts;
    expect((await accounts()).map(({ id }) => id)).toEqual([]);
    expect((await putJson(`${server!.url}/cli/codex`, { on: true })).status).toBe(200);
    const [account] = await accounts();
    expect(account).toMatchObject({
      id: "codex-cli",
      label: "Codex",
      kind: "cli",
      status: "ok",
      plan: "plus",
      stale: false,
      windows: [{ kind: "5h" }, { kind: "week" }],
    });
    const one = await request(`${server!.url}/usage/accounts/codex-cli`);
    expect([one.status, one.body]).toEqual([200, account]);
    expect((await putJson(`${server!.url}/cli/codex`, { on: false })).status).toBe(200);
    expect((await accounts()).map(({ id }) => id)).toEqual([]);
  });

  it("[C47] ends the process with its owner", async () => {
    const lives: Array<{ root: string; server: ServerLife }> = [];
    const closed = new Set<ServerLife>();
    const close = async (server: ServerLife): Promise<void> => {
      if (closed.has(server)) return;
      closed.add(server);
      await server.close();
    };
    const clean = async (): Promise<void> => {
      for (const life of lives.splice(0)) {
        await close(life.server);
        await removeDir(life.root);
      }
    };
    const live = async (): Promise<{
      server: ServerLife;
      session: string;
      pid: number;
      root: string;
    }> => {
      const folder = mkdtempSync(join(tmpdir(), "harness-cli-codex-"));
      mkdirSync(join(folder, "home"));
      mkdirSync(join(folder, "project"));
      const script = installFakeCodex(join(folder, "bin"));
      script.set({ turnScript: ONE });
      const life = await startServer(folder, {
        PATH: script.searchPath,
        HOME: join(folder, "home"),
      });
      lives.push({ root: folder, server: life });
      expect((await putJson(`${life.url}/cli/codex`, { on: true })).status).toBe(200);
      const made = await postJson<{ workspace: { workspaceId: string } }>(
        `${life.url}/workspaces`,
        { path: realpathSync(join(folder, "project")) }
      );
      const session = await postJson<{ sessionId: string }>(`${life.url}/sessions`, {
        workspaceId: made.body.workspace.workspaceId,
      });
      const url = `${life.url}/sessions/${session.body.sessionId}`;
      script.forget();
      await postJson(`${url}/messages`, { content: "hello", provider: "codex-cli", model: "gpt-6" });
      await waitFor(
        async () =>
          (await request<Array<{ type: string }>>(`${url}/events`)).body.filter(
            ({ type }) => type === "turn/end"
          ).length,
        (count) => count === 1,
        30000
      );
      const running = await waitFor(
        async () => {
          const list = script.calls().filter((call) => call.args[0] === "app-server");
          return list.filter((call) => isRunning(call.pid));
        },
        (list) => list.length === 1,
        15000
      );
      return { server: life, session: url, pid: running[0]!.pid, root: folder };
    };

    const dies = (pid: number) =>
      waitFor(async () => isRunning(pid), (running) => !running, 15000);

    // Archive.
    {
      const one = await live();
      const sessionId = one.session.split("/").at(-1)!;
      expect(
        (await postJson(`${one.server.url}/workspaces/sessions/${sessionId}/archive`, {})).status
      ).toBeLessThan(300);
      await dies(one.pid);
      await clean();
    }
    // The CLI turned off.
    {
      const one = await live();
      await putJson(`${one.server.url}/cli/codex`, { on: false });
      await dies(one.pid);
      await clean();
    }
    // The plugin turned off.
    {
      const one = await live();
      expect(
        (
          await postJson(
            `${one.server.url}/plugins/${encodeURIComponent("@decaf-ts/harness-providers")}/disable`,
            {}
          )
        ).status
      ).toBeLessThan(300);
      await dies(one.pid);
      await clean();
    }
    // The server stopped.
    {
      const one = await live();
      await close(one.server);
      await dies(one.pid);
      await clean();
    }
  });

  it("[C48] keeps the keys of the server", async () => {
    await start({
      OPENAI_API_KEY: "sk-server-secret-value",
      HARNESS__LLM__API_KEY: "harness-llm-secret",
    });
    expect(
      (
        await putJson(`${server!.url}/cli/codex`, {
          on: true,
          way: "turn",
          environment: [{ name: "CLI_TOKEN", value: "cli-secret-value", secret: true }],
        })
      ).status
    ).toBe(200);
    fake.forget();
    fake.set({ turnScript: ONE });
    const workspaceId = await workspace();
    const session = await conversation(workspaceId);
    await send(session, "hello");
    await ended(session, 1);
    const calls = fake.calls();
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call.env.OPENAI_API_KEY).toBeUndefined();
      expect(call.env.HARNESS__LLM__API_KEY).toBeUndefined();
      expect(call.env.CLI_TOKEN).toBe("cli-secret-value");
    }
    const view = await request(`${server!.url}/cli/codex`);
    expect([view.status, view.text.includes("cli-secret-value")]).toEqual([200, false]);
    const listed = await request(`${server!.url}/cli`);
    expect([listed.status, listed.text.includes("cli-secret-value")]).toEqual([200, false]);
  });
});
