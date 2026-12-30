import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, putJson, request } from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { EMPTY_SEARCH_PATH, installFakeClaude, type FakeClaude } from "./fixtures/fake-claude";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

describe("the models and the quota of a CLI, in the built server", () => {
  let root: string;
  let fake: FakeClaude;
  let server: ServerLife | undefined;
  const config = process.env.CLAUDE_CONFIG_DIR;

  // The server must see no login of this computer, only the one of the fake.
  beforeAll(() => delete process.env.CLAUDE_CONFIG_DIR);
  afterAll(() => {
    if (config !== undefined) process.env.CLAUDE_CONFIG_DIR = config;
  });

  const start = async (path = fake.searchPath): Promise<void> => {
    server = await startServer(root, { PATH: path, HOME: join(root, "home") });
  };
  const route = (path = "") => `${server!.url}/cli/claude${path}`;
  const offered = async () =>
    (await request<Array<{ id: string; models: string[] }>>(`${server!.url}/ai/providers`)).body.find(
      ({ id }) => id === "claude-cli"
    );

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-cli-"));
    mkdirSync(join(root, "home"));
    fake = installFakeClaude(join(root, "bin"));
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    await removeDir(root);
  });

  it("C7 offers every model the first time", async () => {
    await start();
    const on = await putJson<any>(route(), { on: true });
    expect(on.body.models).toEqual([
      { id: "large", name: "Large", vision: true, reasoningEfforts: ["low", "high"] },
      { id: "small", name: "Small", vision: true },
    ]);
    expect(await offered()).toMatchObject({ models: ["large", "small"] });
    const fetched = await postJson(route("/models"), {});
    expect(fetched.status).toBe(200);
  });

  it("C9 hides a model that is off", async () => {
    await start();
    await putJson(route(), { on: true });
    await putJson(route(), { models: [{ id: "large", enabled: false }, { id: "small" }] });
    expect((await offered())?.models).toEqual(["small"]);
  });

  it("C13 asks the program without a message", async () => {
    await start();
    // Off, the quota starts nothing.
    await putJson(route(), { on: true });
    fake.forget();
    const answer = await request<any>(route("/usage"));
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({
      status: "ok",
      plan: "max",
      stale: false,
      windows: [{ kind: "5h" }, { kind: "week" }, { kind: "week", model: "Large" }],
    });
    const received = fake.received();
    expect(received.map(({ type }) => type)).not.toContain("user");
    expect(
      received.map(({ request: asked }) => asked).filter(({ subtype }) => subtype === "get_usage")
    ).toEqual([{ subtype: "get_usage", skip_behaviors: true }]);
    for (const { env } of fake.calls()) {
      expect(Object.keys(env).filter((name) => /^HARNESS_|^[A-Z0-9]+__/.test(name))).toEqual([]);
    }
  });

  it("C62 answers 409 when the program cannot be asked", async () => {
    const both = async () => [
      (await postJson(route("/models"), {})).status,
      (await request(route("/usage"))).status,
    ];
    fake.set({ login: null });
    await start();
    // Off, the quota starts no process to learn that it is signed out.
    await putJson(route(), { on: true });
    expect(await both()).toEqual([409, 409]);
    await server!.close();
    await start(EMPTY_SEARCH_PATH);
    expect(await both()).toEqual([409, 409]);
  });
});
