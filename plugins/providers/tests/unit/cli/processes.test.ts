import { afterAll, afterEach, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signInCommand } from "../../../src/cli/backend/claude/status";
import { findExecutable, spawnCommand } from "../../../src/cli/backend/executable";
import { CliProcesses } from "../../../src/cli/backend/processes";
import { openBench, type CliBench, type LogLine } from "./support";
import { isRunning } from "../../../../../tests/integration/server/fixtures/fake-claude";

describe("the processes of the CLIs", () => {
  let log: LogLine[];
  let processes: CliProcesses;
  const request = (script: string, more = {}) => ({
    cli: "other",
    command: "/bin/sh",
    args: ["-c", script],
    env: { PATH: "/usr/bin:/bin", MY_TOKEN: "value-of-a-variable" },
    cwd: tmpdir(),
    reason: "test",
    ...more,
  });
  beforeEach(() => {
    log = [];
    const note = (message: string, meta?: object) =>
      void log.push({ message, meta: meta as Record<string, unknown> });
    processes = new CliProcesses({ info: note, warn: note });
  });
  afterEach(() => processes.close("the test ended"));

  it("C67 logs the life of a process without its content", async () => {
    const said = 'echo "an answer"; echo "a complaint" >&2; exit 3 # what the user wrote';
    const { code, stdout } = await processes.run(request(said, { conversation: "s-1" }));
    expect([code, stdout]).toEqual([3, "an answer\n"]);
    await expect(processes.run(request("sleep 60"), 50)).rejects.toMatchObject({ code: 503 });
    await expect(
      processes.run(request("", { command: join(tmpdir(), "no-such-program") }))
    ).rejects.toMatchObject({ code: 503 });
    const about = { cli: "other" };
    expect(log).toEqual([
      { message: "CLI process started", meta: { ...about, conversation: "s-1", reason: "test" } },
      { message: "CLI process ended", meta: { ...about, conversation: "s-1", reason: "exit code 3" } },
      { message: "CLI process started", meta: { ...about, reason: "test" } },
      { message: "CLI process failed", meta: { ...about, reason: "did not answer in time" } },
      { message: "CLI process ended", meta: { ...about, reason: "did not answer in time" } },
      { message: "CLI process started", meta: { ...about, reason: "test" } },
      { message: "CLI process ended", meta: { ...about, reason: "could not start: ENOENT" } },
      { message: "CLI process failed", meta: { ...about, reason: "could not be started" } },
    ]);
  });

  it("ends what a process started, also one that ignores the request", async () => {
    const child = processes.start(request('trap "" TERM; sleep 300 & echo $!; wait'));
    const grandchild = await new Promise<number>((resolve) =>
      child.stdout!.once("data", (data) => resolve(Number(data)))
    );
    expect([child.pid!, grandchild].map(isRunning)).toEqual([true, true]);
    await processes.end(child, "test");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect([child.pid!, grandchild].map(isRunning)).toEqual([false, false]);
    expect(processes.size).toBe(0);
  });

  it("ends only the ones asked for, and starts none after it closes", async () => {
    const [one, two] = ["s-1", "s-2"].map((conversation) =>
      processes.start(request("sleep 300", { conversation }))
    );
    await processes.endAll({ conversation: "s-1" }, "archived");
    expect([one, two].map(({ pid }) => isRunning(pid!))).toEqual([false, true]);
    await processes.close("off");
    expect(isRunning(two.pid!)).toBe(false);
    expect(() => processes.start(request("true"))).toThrow(/turned off/);
  });

  it("stops a program that prints too much", async () => {
    await expect(processes.run(request("yes"))).rejects.toThrow(/answered too much/);
  });
});

describe("the program", () => {
  const root = mkdtempSync(join(tmpdir(), "harness-cli-find-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const put = (path: string, mode: number): string => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), "");
    chmodSync(join(root, path), mode);
    return join(root, path);
  };

  it("is an executable file, on PATH or in a folder of an installer", () => {
    put("first/tool", 0o644);
    const second = put("second/tool", 0o755);
    const home = put("home/.local/bin/helper", 0o755);
    const env = { HOME: join(root, "home"), PATH: `${root}/first:relative:${root}/second` };
    expect(findExecutable("tool", env, "linux")).toBe(second);
    expect(findExecutable("helper", env, "linux")).toBe(home);
    expect(findExecutable(join(root, "first"), env, "linux")).toBeUndefined();
    expect(findExecutable("second/tool", env, "linux")).toBeUndefined();
    expect(findExecutable("", env, "linux")).toBeUndefined();
  });

  it("runs a .cmd through the shell of Windows, with its arguments quoted", () => {
    expect(spawnCommand("C:\\My Tools\\x.cmd", ["a b", "100%"], "win32")).toEqual({
      command: '"C:\\My Tools\\x.cmd"',
      args: ['"a b"', '"100%%"'],
      shell: true,
    });
    expect(spawnCommand("/x.cmd", ["a b"], "linux")).toEqual({ command: "/x.cmd", args: ["a b"] });
  });

  it("signs in to a folder with a command that can be pasted", () => {
    expect(signInCommand()).toBe("claude auth login");
    expect(signInCommand("/a b/it's", "linux")).toBe(
      "CLAUDE_CONFIG_DIR='/a b/it'\\''s' claude auth login"
    );
    expect(signInCommand("C:\\x", "win32")).toBe("$env:CLAUDE_CONFIG_DIR='C:\\x'; claude auth login");
  });
});

describe("an expired login", () => {
  let bench: CliBench;
  beforeEach(async () => void (bench = await openBench()));
  afterEach(() => bench.close());

  /** Writes a login file as the program does, with values that are not of any account. */
  const signIn = (minutes: number, refreshToken = "fake-renewal") => {
    const folder = join(bench.root, "home", ".claude");
    mkdirSync(folder, { recursive: true });
    const claudeAiOauth = { accessToken: "fake-access", refreshToken, expiresAt: Date.now() + minutes * 60_000 };
    writeFileSync(join(folder, ".credentials.json"), JSON.stringify({ claudeAiOauth }));
  };

  it("starts nothing for the state, and answers the last one", async () => {
    const fake = bench.install();
    signIn(60);
    const fresh = await bench.service.get("claude");
    expect(fresh).toMatchObject({ version: "9.8.7", account: "person@example.test", plan: "max" });
    expect(fresh).not.toHaveProperty("stale");

    fake.forget();
    signIn(-1);
    expect(await bench.service.get("claude")).toEqual({
      ...fresh,
      stale: true,
      reason: "renewal",
    });
    expect((await bench.service.quota.read("claude")).stale).toBe(true);
    // Off, its models are not asked for at all.
    await expect(bench.service.models.fetch("claude")).rejects.toMatchObject({ code: 409 });
    expect(fake.calls()).toEqual([]);

    // Turned on, it has no models and starts nothing: only a conversation, or the person, renews it.
    expect(await bench.service.update("claude", { on: true })).toMatchObject({
      on: true,
      models: [],
      reason: "renewal",
    });
    expect(fake.calls()).toEqual([]);

    // Without a renewal token nothing can be renewed, so asking harms nothing.
    signIn(-1, "");
    await bench.service.get("claude");
    expect(fake.calls().length).toBe(2);
  });
});
