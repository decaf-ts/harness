/**
 * @module harness/tests/integration/server/server-cjs-plugins.test
 * @summary `bin/server.cjs` boots the ESM server and activates the ESM-only
 * plugins (`git`, `open-in-app`, `browser`) with the server's persistence adapter.
 * Runs `bin/server.cjs`, so it needs the built `lib` and plugin `dist`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const ROOT = join(__dirname, "../../..");

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

describe("bin/server.cjs with ESM-only plugins", () => {
  let child: ChildProcess | undefined;
  let directory = "";
  let output = "";

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "harness-server-cjs-"));
    output = "";
  });

  afterEach(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
    await removeDir(directory);
  });

  it("activates git, open-in-app and browser from the ESM tree", async () => {
    const port = await freePort();
    const { NODE_OPTIONS: _options, ...env } = process.env;
    child = spawn(process.execPath, [join(ROOT, "bin/server.cjs")], {
      cwd: ROOT,
      env: {
        ...env,
        HARNESS__LLM__PROVIDER: "mock",
        HARNESS__HOST: "127.0.0.1",
        HARNESS__PORT: String(port),
        HARNESS__HOME: join(directory, "home"),
        HARNESS__TOOLS__WORKSPACE_ROOT: directory,
        PERSISTENCE__ROOT: join(directory, "data"),
        PLUGINS__ROOTS__0: join(ROOT, "plugins"),
        PLUGINS__ENABLED__0: "@decaf-ts/harness-browser",
      },
    });
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const deadline = Date.now() + 60000;
    while (!output.includes("harness listening on")) {
      if (Date.now() > deadline || child.exitCode !== null) {
        throw new Error(`server did not start:\n${output.slice(-4000)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const response = await fetch(`http://127.0.0.1:${port}/plugins`);
    expect(response.status).toBe(200);
    const statuses = (await response.json()) as Array<{
      name: string;
      enabled: boolean;
      state: string;
      error?: string;
    }>;
    for (const name of [
      "@decaf-ts/harness-git",
      "@decaf-ts/harness-open-in-app",
      "@decaf-ts/harness-browser",
    ]) {
      const entry = statuses.find((status) => status.name === name);
      expect(entry, `${name} missing:\n${output.slice(-4000)}`).toBeDefined();
      expect(entry?.state, `${name}: ${entry?.error ?? ""}`).toBe("active");
      expect(entry?.enabled).toBe(true);
      expect(entry?.error).toBeUndefined();
    }
  });
});
