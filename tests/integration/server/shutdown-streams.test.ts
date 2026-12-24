/**
 * @module harness/tests/integration/server/shutdown-streams.test
 * @summary A real `harness web` process must end on SIGTERM while clients hold
 * event streams open: the streams end, plugins unwind and the process exits.
 * Runs `bin/harness.cjs`, so it needs the built `lib` and plugin `dist`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { connect, createServer } from "node:net";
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

describe("harness server integration: shutdown with open event streams", () => {
  let child: ChildProcess | undefined;
  let directory = "";
  let output = "";

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "harness-shutdown-"));
    output = "";
  });

  afterEach(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
    await removeDir(directory);
  });

  async function start(): Promise<{ port: number; exited: Promise<string> }> {
    const port = await freePort();
    const { NODE_OPTIONS: _options, ...env } = process.env;
    child = spawn(
      process.execPath,
      [join(ROOT, "bin/harness.cjs"), "web", "--port", String(port), "--no-patch"],
      {
        cwd: ROOT,
        env: {
          ...env,
          HARNESS__LLM__PROVIDER: "mock",
          HARNESS__HOME: join(directory, "home"),
          HARNESS__TOOLS__WORKSPACE_ROOT: directory,
          PERSISTENCE__ROOT: join(directory, "data"),
          PLUGINS__ROOTS__0: join(ROOT, "plugins"),
        },
      }
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exited = new Promise<string>((resolve) =>
      child!.once("exit", (code, signal) => resolve(signal ?? `code ${code}`))
    );
    const deadline = Date.now() + 60000;
    while (!output.includes("listening on")) {
      if (Date.now() > deadline || child.exitCode !== null) {
        throw new Error(`server did not start:\n${output.slice(-4000)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return { port, exited };
  }

  /** Resolves when the server ends the stream; rejects if the connection breaks. */
  async function open(url: string): Promise<{ ended: Promise<void> }> {
    const response = await fetch(url, {
      headers: { accept: "text/event-stream" },
    });
    expect(`${url} ${response.status}`).toBe(`${url} 200`);
    const reader = response.body!.getReader();
    const ended = (async () => {
      while (!(await reader.read()).done);
    })();
    ended.catch(() => undefined);
    return { ended };
  }

  function within<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
    let timer: NodeJS.Timeout;
    return Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${what} did not happen:\n${output.slice(-4000)}`)),
          ms
        );
      }),
    ]).finally(() => clearTimeout(timer));
  }

  it("ends every stream and exits after its plugins unwound", async () => {
    const { port, exited } = await start();
    const base = `http://127.0.0.1:${port}`;
    const streams = await Promise.all(
      [
        "/sse/events/stream",
        "/catalog/stream",
        "/interactions/stream",
        "/sse/jobs/stream",
        "/files/extras/events",
      ].map((path) => open(`${base}${path}`))
    );

    child!.kill("SIGTERM");

    await within(Promise.all(streams.map((s) => s.ended)), 15000, "stream end");
    expect(await within(exited, 15000, "exit")).toBe("code 0");
    expect(output).toContain("harness: stopped");
  });

  it("closes anyway, after a bound, when a client never finishes", async () => {
    const { port, exited } = await start();
    const socket = connect(port, "127.0.0.1");
    socket.on("error", () => undefined);
    await new Promise((resolve) => socket.once("connect", resolve));
    socket.write(
      `POST /sessions HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n` +
        "Content-Type: application/json\r\nContent-Length: 100\r\n\r\n{"
    );
    await new Promise((resolve) => setTimeout(resolve, 500));

    child!.kill("SIGTERM");

    expect(await within(exited, 20000, "exit")).toBe("code 0");
    expect(output).toContain("harness: stopped");
    socket.destroy();
  });
  it("kills the background jobs and exits", async () => {
    const { port, exited } = await start();
    const pidFile = join(directory, "job.pid");
    const script = `require("fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`;
    const created = await fetch(`http://127.0.0.1:${port}/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ argv: [process.execPath, "-e", script] }),
    });
    expect(created.status).toBe(201);
    while (!existsSync(pidFile) || !readFileSync(pidFile, "utf8")) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const pid = Number(readFileSync(pidFile, "utf8"));
    const alive = (): boolean => {
      try {
        return process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    try {
      child!.kill("SIGTERM");

      expect(await within(exited, 20000, "exit")).toBe("code 0");
      expect(alive()).toBe(false);
    } finally {
      if (alive()) process.kill(pid, "SIGKILL");
    }
  });
});
