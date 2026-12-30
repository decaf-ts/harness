import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, putJson, request } from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import {
  EMPTY_SEARCH_PATH,
  installFakeClaude,
  isRunning,
  type FakeClaude,
} from "./fixtures/fake-claude";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

const SECRET = "the-secret-value-of-the-user";

/** The text of every file under a folder. */
function everything(folder: string): string {
  return readdirSync(folder)
    .map((name) => join(folder, name))
    .map((path) => (statSync(path).isDirectory() ? everything(path) : readFileSync(path, "utf8")))
    .join("\n");
}

describe("the CLIs of this computer, in the built server", () => {
  let root: string;
  let fake: FakeClaude;
  let server: ServerLife | undefined;
  const config = process.env.CLAUDE_CONFIG_DIR;

  // The server must see no login of this computer, only the one of the fake.
  beforeAll(() => delete process.env.CLAUDE_CONFIG_DIR);
  afterAll(() => {
    if (config !== undefined) process.env.CLAUDE_CONFIG_DIR = config;
  });

  const start = async (overrides: Record<string, string> = {}): Promise<void> => {
    server = await startServer(root, { PATH: fake.searchPath, ...overrides });
  };
  const stop = async (): Promise<void> => {
    await server?.close();
    server = undefined;
  };
  const route = (path = "") => `${server!.url}/cli${path}`;
  const read = async (path = "/claude") => (await request<any>(route(path))).body;
  const change = (body: unknown) => putJson<any>(route("/claude"), body);
  const toggle = (action: "enable" | "disable") =>
    postJson(`${server!.url}/plugins/${encodeURIComponent("@decaf-ts/harness-providers")}/${action}`, {});

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-cli-"));
    mkdirSync(join(root, "home"));
    fake = installFakeClaude(join(root, "bin"));
  });
  afterEach(async () => {
    await stop();
    await removeDir(root);
  });

  it("C1 finds the program and its login", async () => {
    await start();
    const listed = await request<any[]>(route());
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([
      expect.objectContaining({
        id: "claude",
        installed: true,
        version: "9.8.7",
        signedIn: true,
        account: "person@example.test",
        plan: "max",
        on: false,
      }),
      {
        id: "codex",
        label: "Codex",
        installed: false,
        signedIn: false,
        on: false,
      },
    ]);

    fake.set({ login: null });
    expect(await read()).toMatchObject({ installed: true, signedIn: false });
    expect(await read()).not.toHaveProperty("account");

    await stop();
    fake.forget();
    await start({ PATH: EMPTY_SEARCH_PATH });
    expect(await read("")).toEqual([
      { id: "claude", label: "Claude Code", installed: false, signedIn: false, on: false },
      { id: "codex", label: "Codex", installed: false, signedIn: false, on: false },
    ]);
    expect(fake.calls()).toEqual([]);
  });

  it("C2 refuses a command that cannot run", async () => {
    await start();
    expect((await change({ command: fake.path })).status).toBe(200);
    const plain = join(root, "plain");
    writeFileSync(plain, "#!/bin/sh\n");
    chmodSync(plain, 0o644);
    for (const command of [root, join(root, "missing"), plain, "bin/claude", "no-such-program"]) {
      expect([command, (await change({ command })).status]).toEqual([command, 400]);
      expect((await read()).command).toBe(fake.path);
    }
    expect((await change({ command: "" })).body.command).toBe("");
  });

  it("C3 starts off and isolated, and keeps what is saved", async () => {
    await start();
    expect(await read()).toMatchObject({
      way: "auto",
      isolated: true,
      on: false,
      command: "",
      mcpServers: [],
      environment: [],
      models: [],
    });
    const saved = {
      on: true,
      command: fake.path,
      way: "turn",
      isolated: false,
      timeLimit: 45,
      mcpServers: [
        { name: "files", command: ["node", "server.js"], enabled: false },
        { name: "web", url: "https://mcp.example.test/", enabled: true },
      ],
      environment: [{ name: "PLAIN", value: "one", secret: false }],
    };
    // One field at a time, all at once, as the screen may send them.
    const answers = await Promise.all(
      Object.entries(saved).map(([field, value]) => change({ [field]: value }))
    );
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 200));
    await stop();
    await start();
    expect(await read()).toMatchObject(saved);
    for (const path of ["harness-cli-providers", "harness-cli-profiles", "harness-cli-sessions"]) {
      expect([path, (await request(`${server!.url}/${path}`)).status]).toEqual([path, 404]);
    }
  });

  it("C4 keeps a secret variable in the encrypted store", async () => {
    await start();
    const environment = [{ name: "MY_TOKEN", value: SECRET, secret: true }];
    const answers = [await change({ environment })];
    await stop();
    await start();
    fake.forget();
    // Sent back as it was answered, it keeps its value.
    answers.push(await change({ environment: [{ name: "MY_TOKEN", secret: true }] }));
    answers.push(await request(route("/claude")), await request(route()));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(answers.map(({ text }) => text).join()).not.toContain(SECRET);
    expect(answers[2].body.environment).toEqual([{ name: "MY_TOKEN", secret: true }]);
    expect(everything(join(root, "data"))).not.toContain(SECRET);
    expect(fake.calls().length).toBeGreaterThan(0);
    for (const { env } of fake.calls()) expect(env.MY_TOKEN).toBe(SECRET);

    expect((await change({ environment: [{ name: "OTHER", secret: true }] })).status).toBe(400);
    expect((await change({ environment: [] })).status).toBe(200);
    expect((await change({ environment: [{ name: "MY_TOKEN", secret: true }] })).status).toBe(400);
  });

  it.each([
    ["the CLI", () => change({ on: false })],
    ["the plugin", () => toggle("disable")],
    ["the server", () => stop()],
  ])("C6 off means no process and no model: %s", async (_what, turnOff) => {
    await start();
    expect((await change({ on: true })).status).toBe(200);
    fake.forget();
    fake.set({ hang: true });
    const asked = request(route("/claude")).catch(() => undefined);
    const calls = await waitFor(async () => fake.calls(), (list) => list.length === 2, 20000);
    const pids = calls.flatMap(({ pid, child }) => [pid, child!]);
    expect(pids.map(isRunning)).toEqual([true, true, true, true]);
    // The settings are answered with the state of the program: it has to answer again.
    fake.set({});
    const { url } = server!;
    await turnOff();
    expect(pids.map(isRunning)).toEqual([false, false, false, false]);
    await asked;
    if (server) {
      const offered = (await request<Array<{ id: string }>>(`${url}/ai/providers`)).body;
      expect(offered.map(({ id }) => id)).not.toContain("claude-cli");
    }
  });

  const ROUTES: Array<[string, string]> = [
    ["GET", "/:id"],
    ["PUT", "/:id"],
    ["POST", "/:id/models"],
    ["GET", "/:id/usage"],
    ["GET", "/:id/profiles"],
    ["POST", "/:id/profiles"],
    ["PUT", "/:id/profiles/terminal"],
    ["DELETE", "/:id/profiles/terminal"],
  ];
  const statuses = (id: string, headers: Record<string, string> = {}) =>
    Promise.all(
      [["GET", ""] as [string, string], ...ROUTES].map(async ([method, path]) => {
        const answer = await request(route(path.replace(":id", id)), {
          method,
          headers: { ...headers, ...(method === "GET" ? {} : { "content-type": "application/json" }) },
          ...(method === "PUT" || method === "POST" ? { body: "{}" } : {}),
        });
        return answer.status;
      })
    );

  it("C60 refuses a caller without the token", async () => {
    await start({ HARNESS__AUTH__TOKEN: "the-token" });
    expect(await statuses("claude")).toEqual(Array(9).fill(401));
    expect((await statuses("claude", { authorization: "Bearer the-token" }))[0]).toBe(200);
  });

  it("C61 answers 404 for what does not exist", async () => {
    await start();
    expect(await statuses("unknown")).toEqual([200, ...Array(8).fill(404)]);
  });
});
