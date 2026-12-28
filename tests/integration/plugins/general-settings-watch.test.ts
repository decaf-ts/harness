import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const ROOT = resolve(__dirname, "../../..");
const DRIVER = join(__dirname, "general-settings-watch", "driver.mjs");

interface Driver {
  child: ChildProcessWithoutNullStreams;
  request(line: string): Promise<any>;
  alive(): boolean;
  close(): Promise<void>;
  stderr(): string;
}

function startDriver(env: NodeJS.ProcessEnv, label: string): Promise<Driver> {
  const child = spawn(process.execPath, [DRIVER], {
    cwd: ROOT,
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdoutBuffer = "";
  let stderrText = "";
  let exited = false;
  const replies: string[] = [];
  const waiters: Array<{ prefix: string; resolve: (line: string) => void }> = [];
  const emit = (line: string): void => {
    const index = waiters.findIndex((waiter) => line.startsWith(waiter.prefix));
    if (index >= 0) waiters.splice(index, 1)[0].resolve(line);
    else replies.push(line);
  };
  const next = (prefix: string): Promise<string> =>
    new Promise((resolvePromise) => {
      const index = replies.findIndex((line) => line.startsWith(prefix));
      if (index >= 0) resolvePromise(replies.splice(index, 1)[0]);
      else waiters.push({ prefix, resolve: resolvePromise });
    });
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => (stderrText += chunk));
  child.stdout.on("data", (chunk: string) => {
    stdoutBuffer += chunk;
    let index: number;
    while ((index = stdoutBuffer.indexOf("\n")) !== -1) {
      const line = stdoutBuffer.slice(0, index);
      stdoutBuffer = stdoutBuffer.slice(index + 1);
      if (line.startsWith("REPLY ") || line.startsWith("READY ")) emit(line);
    }
  });
  child.on("exit", (code, signal) => {
    exited = true;
    const line = `EXIT ${label} code=${code} signal=${signal}`;
    while (waiters.length) waiters.shift()!.resolve(line);
  });
  const request = async (line: string): Promise<any> => {
    if (!child.stdin.writable) throw new Error(`${label} is not running: ${stderrText}`);
    child.stdin.write(`${line}\n`);
    const reply = await next("REPLY ");
    if (!reply.startsWith("REPLY ")) throw new Error(`${label} ${reply}\n${stderrText}`);
    return JSON.parse(reply.slice("REPLY ".length));
  };
  return next("READY ").then(() => ({
    child,
    request,
    alive: () => !exited && child.exitCode === null,
    stderr: () => stderrText,
    close: async () => {
      if (!exited) {
        try {
          child.stdin.write("QUIT\n");
        } catch {
          // Already closed.
        }
        await new Promise<void>((resolvePromise) => {
          const timer = setTimeout(() => {
            child.kill("SIGTERM");
            resolvePromise();
          }, 5_000);
          child.once("exit", () => {
            clearTimeout(timer);
            resolvePromise();
          });
        });
      }
      if (child.exitCode === null) child.kill("SIGKILL");
    },
  }));
}

function serverEnv(root: string, watch: boolean): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    HOME: join(root, "home"),
    XDG_CONFIG_HOME: join(root, "home", ".config"),
    APPDATA: join(root, "home", "AppData", "Roaming"),
    HARNESS__HOME: join(root, "harness-home"),
    PERSISTENCE__ROOT: join(root, "data"),
    PERSISTENCE__WATCH: watch ? "true" : "false",
    HARNESS__LLM__PROVIDER: "mock",
    HARNESS__GUARD: "auto",
    HARNESS__SANDBOX__MODE: "danger-full-access",
    FAKE_API_KEY: "fake-key-value",
    FAKE_TOKEN: "fake-token-value",
    DOCKER_HOST: "unix:///run/user/fake/docker.sock",
    HARNESS__X: "fake-internal-value",
  };
}

describe("general settings across two real servers", () => {
  let root: string | undefined;
  const drivers: Driver[] = [];

  afterEach(async () => {
    for (const driver of drivers.splice(0).reverse()) await driver.close();
    if (root) rmSync(root, { recursive: true, force: true });
    root = undefined;
  });

  it.each([
    ["without the watch", false],
    ["with the watch", true],
  ])("several saves in a row reach the read, the command and never stop either server (%s)", async (_name, watch) => {
    root = mkdtempSync(join(tmpdir(), "harness-general-watch-"));
    const env = serverEnv(root, watch);
    const first = await startDriver(env, "A");
    const second = await startDriver({ ...env, PERSISTENCE__WATCH: watch ? "true" : "false" }, "B");
    drivers.push(first, second);

    expect((await first.request("GET")).status).toBe(200);
    expect((await second.request("GET")).status).toBe(200);

    const saves: Array<{ filter: string[]; expected: Record<string, unknown> }> = [
      {
        filter: ["FAKE_TOKEN"],
        expected: {
          FAKE_API_KEY: "fake-key-value",
          FAKE_TOKEN: null,
          DOCKER_HOST: "unix:///run/user/fake/docker.sock",
          HARNESS__X: null,
          PATH: true,
        },
      },
      {
        filter: ["DOCKER"],
        expected: {
          FAKE_API_KEY: "fake-key-value",
          FAKE_TOKEN: "fake-token-value",
          DOCKER_HOST: null,
          HARNESS__X: null,
          PATH: true,
        },
      },
      {
        filter: [],
        expected: {
          FAKE_API_KEY: "fake-key-value",
          FAKE_TOKEN: "fake-token-value",
          DOCKER_HOST: "unix:///run/user/fake/docker.sock",
          HARNESS__X: null,
          PATH: true,
        },
      },
      {
        filter: ["KEY", "TOKEN"],
        expected: {
          FAKE_API_KEY: null,
          FAKE_TOKEN: null,
          DOCKER_HOST: "unix:///run/user/fake/docker.sock",
          HARNESS__X: null,
          PATH: true,
        },
      },
    ];

    for (const { filter, expected } of saves) {
      const saved = await first.request(`PUT ${JSON.stringify({ commandEnvFilter: filter })}`);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      const read = await second.request("GET");
      expect(read.status).toBe(200);
      expect(read.body.commandEnvFilter).toEqual(filter);
      const job = await second.request("JOB");
      expect(job.created.status, JSON.stringify(job)).toBe(201);
      expect(job.seen, JSON.stringify(job)).toEqual(expected);
      const tool = await second.request("TOOL");
      expect(tool.seen, JSON.stringify(tool)).toEqual(expected);
      expect(first.alive(), first.stderr()).toBe(true);
      expect(second.alive(), second.stderr()).toBe(true);
    }

    // An invalid save is refused and leaves both servers alive with the last filter.
    const invalid = await first.request('PUT {"commandEnvFilter":["*BAD*"]}');
    expect(invalid.status).toBe(400);
    expect((await second.request("GET")).body.commandEnvFilter).toEqual(["KEY", "TOKEN"]);
    expect(second.alive(), second.stderr()).toBe(true);
  });
});
