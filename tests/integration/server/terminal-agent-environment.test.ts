/**
 * `terminal_create` on a real server: the loader hands the terminal plugin the context its
 * manifest allows, so this is where a missing capability shows. The terminal must open, keep
 * `PATH` and `HOME`, and see none of the fake keys of the server. HOME is a temporary folder: the
 * terminal starts a login shell, which reads the profile it finds there.
 */
import "reflect-metadata";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibSessionsService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { TERMINAL_PLUGIN } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 90_000 });

const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-terminal-env-")));
const home = realpathSync(mkdtempSync(join(tmpdir(), "harness-terminal-env-home-")));
const FAKE = {
  FAKE_PROVIDER_API_KEY: "fake-provider-key",
  DATABASE_URL: "postgres://user:fake-password@db/app",
  STRIPE_KEY: "fake-stripe-key",
  GITHUB_PAT: "fake-github-pat",
};
const SET = {
  ...FAKE,
  HOME: home,
  SHELL: "/bin/bash",
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  // No runner is loaded here, and a confined command would be refused.
  HARNESS__SANDBOX__MODE: "danger-full-access",
  HARNESS__TOOLS__WORKSPACE_ROOT: root,
  HARNESS__HOME: join(home, ".harness"),
};
const saved = new Map(Object.keys(SET).map((name) => [name, process.env[name]]));

describe.skipIf(process.platform === "win32")("agent terminal of a real server", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    Object.assign(process.env, SET);
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "terminal-agent-environment" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [TERMINAL_PLUGIN],
    });
  });

  afterAll(async () => {
    await server?.close();
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await removeDir(root);
    await removeDir(home);
  });

  it("terminal_create opens and sees no key of the server", async (test) => {
    const live = await libService<{ status(): Promise<{ available: boolean }> }>(
      "harness-terminal-live"
    );
    if (!(await live.status()).available) {
      test.skip("node-pty is not available on this machine");
      return;
    }
    const settings = await request(`${serverUrl(server)}/terminal/settings`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agentTools: true }),
    });
    expect(settings.status).toBe(200);
    const sessions = await libService<LibSessionsService>("harness-sessions");
    const { sessionId } = (await sessions.createSession({ title: "env" })) as { sessionId: string };
    const tools = await libService<LibToolRegistry>("harness-tools");
    const names = [...Object.keys(FAKE), "PATH", "HOME", "TERM"];
    const command = `node -e 'console.log(JSON.stringify(${JSON.stringify(names)}.map((name) => name + "=" + (process.env[name] ? "set" : "none"))))'`;
    const context = { sessionId, workspaceRoot: root, workingDirectory: root };
    const created = await tools.get("terminal_create").execute({ title: "env", command }, context);
    expect(created.isError, created.content).toBeUndefined();
    const uuid = String(created.meta.uuid);
    let line: string | undefined;
    await vi.waitFor(
      async () => {
        const read = await tools.get("terminal_read").execute({ uuid }, context);
        // The terminal may wrap the line at its width.
        line = /\["FAKE_PROVIDER_API_KEY=[^\]]*\]/.exec(String(read.content).replace(/[\r\n]/g, ""))?.[0];
        expect(line).toBeDefined();
      },
      { timeout: 20_000, interval: 100 }
    );
    await tools.get("terminal_close").execute({ uuid }, context);
    expect(JSON.parse(line as string)).toEqual([
      ...Object.keys(FAKE).map((name) => `${name}=none`),
      "PATH=set",
      "HOME=set",
      "TERM=set",
    ]);
  });
});
