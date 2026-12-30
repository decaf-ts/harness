import "reflect-metadata";
import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { resolveBrowserConfig } from "../../../../plugins/browser/src/backend/config";
import { BrowserController } from "../../../../plugins/browser/src/backend/http/BrowserController";
import type {
  IChromeInstaller,
  IChromeInstallOptions,
} from "../../../../plugins/browser/src/backend/install/installer";
import {
  PlaywrightInstaller,
  resolvePlaywrightCli,
} from "../../../../plugins/browser/src/backend/install/playwright-installer";
import { PkexecRunner, type PrivilegeOutcome } from "../../../../plugins/browser/src/backend/install/privilege-runner";
import { CHROMIUM_VERSION, chromeBuild, INSTALLATION_MARKER } from "../../../../plugins/browser/src/backend/platform";
import {
  BrowserInstallService,
  type IBrowserInstallOptions,
  type IVersionCheck,
} from "../../../../plugins/browser/src/backend/services/BrowserInstallService";
import { BrowserInstallError, type IBrowserInstallEvent } from "../../../../plugins/browser/src/shared/index";
import { eventually } from "./backend/fakes";
import { describe, it, expect, afterEach, afterAll, vi, type Mock } from "vitest";

const root = mkdtempSync(join(tmpdir(), "browser-install-"));
afterAll(() => rm(root, { recursive: true, force: true }));

const MISSING = "chrome: error while loading shared libraries: libnss3.so: cannot open shared object file";
let homes = 0;

/** Writes what the CLI leaves in the folder of a version. */
async function writeBuild(directory: string, marker = true): Promise<string> {
  const build = join(directory, "chromium-1254");
  const executable = join(build, ...chromeBuild("linux", "x64")!.executable);
  await mkdir(dirname(executable), { recursive: true });
  await writeFile(executable, "x".repeat(100));
  if (marker) await writeFile(join(build, INSTALLATION_MARKER), "");
  return executable;
}

/** Installer whose steps the test drives. */
class FakeInstaller implements IChromeInstaller {
  readonly runs: IChromeInstallOptions[] = [];
  private settle: { resolve: () => void; reject: (error: Error) => void } | undefined;
  /** What was on disk when the last run started. */
  found: string[] = [];

  async install(options: IChromeInstallOptions): Promise<void> {
    this.found = await readdir(options.directory);
    await writeFile(join(options.directory, "partial.zip"), "");
    await new Promise<void>((resolve, reject) => {
      this.settle = { resolve, reject };
      options.signal.addEventListener("abort", () => reject(new Error("stopped")), { once: true });
      // A test that sees the run always finds its settle hooks armed.
      this.runs.push(options);
    });
  }
  get last(): IChromeInstallOptions {
    return this.runs.at(-1)!;
  }
  async finish(marker = true): Promise<void> {
    await writeBuild(this.last.directory, marker);
    this.settle!.resolve();
  }
  fail(error: Error): void {
    this.settle!.reject(error);
  }
}

/** The service over a linux x64 server with no browser. */
function setup(options: Partial<IBrowserInstallOptions> & { env?: Record<string, string> } = {}) {
  const { env, ...over } = options;
  const home = join(root, `home-${(homes += 1)}`);
  const installer = new FakeInstaller();
  const versions: IVersionCheck[] = [{ version: CHROMIUM_VERSION, output: "" }];
  const chrome = { found: false, resolve: async () => (chrome.found ? { chrome: {} } : {}), invalidate: vi.fn() };
  const privileged: { argv: readonly string[]; signal: AbortSignal; settle: (outcome: PrivilegeOutcome) => void }[] =
    [];
  const service = new BrowserInstallService();
  service.configure({
    config: resolveBrowserConfig(env, undefined, home),
    installer,
    chrome,
    cli: "/plugins/playwright-core/cli.js",
    platform: "linux",
    arch: "x64",
    probe: { probe: async () => ({ outcome: "launch-failed" }) },
    osRelease: async () => "ID=ubuntu\n",
    checkVersion: async () => (versions.length > 1 ? versions.shift()! : versions[0]!),
    privilege: {
      run: (argv, { signal }) =>
        new Promise((settle) => {
          privileged.push({ argv, signal, settle });
          signal.addEventListener("abort", () => settle("declined"));
        }),
    },
    ...over,
  });
  const events: IBrowserInstallEvent[] = [];
  service.subscribe((event) => events.push(event));
  const directory = join(home, "externals/chromium/linux-x64", CHROMIUM_VERSION);
  const states = () => events.map((event) => event.state).filter((state, index, all) => state !== all[index - 1]);
  const begin = async () => {
    await service.start();
    await eventually(() => expect(installer.runs.length).toBeGreaterThan(0));
  };
  const ended = () => eventually(() => expect(["idle", "ready", "failed"]).toContain(service.current.state));
  return { service, installer, versions, chrome, privileged, events, states, directory, begin, ended };
}

afterEach(async () => {
  vi.useRealTimers();
  await new BrowserInstallService().dispose();
});

describe("install job", () => {
  it("[C50] answers 202 and downloads one build into the externals folder of its version", async () => {
    const { service, installer, directory, states, chrome, events } = setup();
    const answer: { status?: number; body?: unknown } = {};
    const response = {
      status: (code: number) => ((answer.status = code), response),
      json: (body: unknown) => void (answer.body = body),
    };
    await new BrowserController(undefined as never).startInstall(response as never);
    expect(answer).toEqual({ status: 202, body: { t: "install", state: "downloading", progress: 0 } });
    await eventually(() => expect(installer.runs).toHaveLength(1));
    expect(installer.last.directory).toBe(directory);
    installer.last.onProgress(0.4);
    installer.last.onExtracting();
    await installer.finish();
    await eventually(() => expect(service.current).toEqual({ t: "install", state: "ready" }));
    expect(states()).toEqual(["idle", "downloading", "extracting", "verifying", "ready"]);
    expect(events).toContainEqual({ t: "install", state: "downloading", progress: 0.4 });
    expect(chrome.invalidate).toHaveBeenCalled();
  });

  it.each([
    ["linux", "x64", "chrome-linux64/chrome"],
    ["linux", "arm64", "chrome-linux-arm64/chrome"],
    ["darwin", "x64", "chrome-mac-x64/"],
    ["darwin", "arm64", "chrome-mac-arm64/"],
    ["win32", "x64", "chrome-win64/chrome.exe"],
  ])("[C50] selects the portable archive of %s %s", (platform, arch, executable) => {
    const build = chromeBuild(platform, arch)!;
    expect(build.executable.join("/")).toContain(executable);
    expect(build.url).toMatch(new RegExp(`^https://[^/]+/.*/${CHROMIUM_VERSION}/.*\\.zip$`));
  });

  it("[C51] starts one download for simultaneous requests, and none once a browser is there", async () => {
    const { service, installer, chrome } = setup();
    const answers = await Promise.all([service.start(), service.start(), service.start()]);
    expect(answers.map((answer) => answer.started)).toEqual([true, false, false]);
    expect((await service.start()).event.state).toBe("downloading");
    await eventually(() => expect(installer.runs).toHaveLength(1));
    await installer.finish();
    await eventually(() => expect(service.current.state).toBe("ready"));
    expect(await service.start()).toEqual({ started: false, event: { t: "install", state: "ready" } });
    expect(installer.runs).toHaveLength(1);

    const other = setup();
    other.chrome.found = true;
    expect(await other.service.start()).toEqual({ started: false, event: { t: "install", state: "ready" } });
    expect([other.installer.runs.length, chrome.found]).toEqual([0, false]);
  });

  it("[C53] cancels the download, removes the partial files and does nothing when idle", async () => {
    const { service, installer, directory, begin, states } = setup();
    expect(await service.cancel()).toEqual({ t: "install", state: "idle" });
    await begin();
    expect(existsSync(directory)).toBe(true);
    expect(await service.cancel()).toEqual({ t: "install", state: "idle" });
    expect(installer.last.signal.aborted).toBe(true);
    expect(existsSync(directory)).toBe(false);
    expect(states()).toEqual(["idle", "downloading", "idle"]);
  });

  it("[C53] cancels only the root step while the libraries are being installed", async () => {
    const { service, installer, versions, privileged, directory, begin } = setup();
    versions.unshift({ output: MISSING });
    await begin();
    await installer.finish();
    await eventually(() => expect(privileged).toHaveLength(1));
    const event = await service.cancel();
    expect(event).toMatchObject({ state: "ready", deps: { status: "declined" } });
    expect(privileged[0]!.signal.aborted).toBe(true);
    expect(existsSync(directory)).toBe(true);
  });

  it("[C53] treats a search that answers after the cancel as cancelled", async () => {
    let found!: (value: object) => void;
    const searching = new Promise<object>((resolve) => (found = resolve));
    let called!: () => void;
    const started = new Promise<void>((resolve) => (called = resolve));
    const { service, installer, directory } = setup({
      chrome: {
        resolve: () => {
          called();
          return searching;
        },
        invalidate: vi.fn(),
      },
    });
    const starting = service.start();
    await started;
    found({});
    const cancelling = service.cancel();
    const [answer] = await Promise.all([starting, cancelling]);
    expect(answer).toEqual({ started: false, event: { t: "install", state: "idle" } });
    expect(service.current).toEqual({ t: "install", state: "idle" });
    expect([installer.runs.length, existsSync(directory)]).toEqual([0, false]);
  });

  it.each(["dispose", "cancel"] as const)("[C53] downloads nothing after a %s during the search", async (how) => {
    let found: () => void = () => undefined;
    const searching = new Promise<object>((resolve) => (found = () => resolve({})));
    const { service, installer, directory } = setup({ chrome: { resolve: () => searching, invalidate: vi.fn() } });
    const start = service.start();
    const shared = service.start();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service[how]();
    found();
    expect([(await start).started, (await shared).started]).toEqual([false, false]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(service.current).toEqual({ t: "install", state: "idle" });
    expect([installer.runs.length, existsSync(directory)]).toEqual([0, false]);
  });

  it.each(["dispose", "cancel"] as const)(
    "[C53] asks for no permission after a %s before the root step",
    async (how) => {
      let read: () => void = () => undefined;
      const osRelease = vi.fn(() => new Promise<undefined>((resolve) => (read = () => resolve(undefined))));
      const { service, installer, privileged, directory, begin } = setup({
        osRelease,
        checkVersion: async () => ({ output: MISSING }),
      });
      await begin();
      await installer.finish();
      await eventually(() => expect(osRelease).toHaveBeenCalled());
      const ending = service[how]();
      read();
      await ending;
      expect(privileged).toHaveLength(0);
      expect(service.current).toMatchObject({ state: "ready", deps: { status: "declined" } });
      expect(existsSync(directory)).toBe(true);
    }
  );

  it.each(["dispose", "cancel"] as const)(
    "[C53] starts no download after a %s while the folder is prepared",
    async (how) => {
      const { service, installer } = setup();
      await service.start();
      await service[how]();
      expect(installer.runs.filter((run) => !run.signal.aborted)).toEqual([]);
    }
  );

  it("[C55] keeps a complete earlier build when a new install is cancelled or fails", async () => {
    const { service, installer, directory, begin, ended } = setup({ checkVersion: async () => ({ output: MISSING }) });
    const executable = await writeBuild(directory);
    await begin();
    await service.cancel();
    expect(service.current.state).toBe("idle");
    expect(existsSync(executable)).toBe(true);
    // What the new install left unfinished goes.
    expect(await readdir(directory)).toEqual(["chromium-1254"]);

    await begin();
    await eventually(() => expect(installer.runs).toHaveLength(2));
    installer.fail(new BrowserInstallError("install-failed", "offline"));
    await ended();
    expect(service.current).toMatchObject({ state: "failed", code: "install-failed" });
    expect(existsSync(executable)).toBe(true);
  });

  it("[C54] removes an earlier build that does not pass its check", async () => {
    const { service, installer, directory, begin, ended } = setup({ checkVersion: async () => ({ output: "crash" }) });
    await writeBuild(directory);
    await begin();
    await installer.finish();
    await ended();
    expect(service.current).toMatchObject({ state: "failed", code: "install-verify-failed" });
    expect(existsSync(directory)).toBe(false);
  });

  it("[C54] reports why it failed and removes the partial files", async () => {
    const failed = async (world: ReturnType<typeof setup>, code: string) => {
      await world.ended();
      expect(world.service.current).toMatchObject({ state: "failed", code });
      expect(existsSync(world.directory)).toBe(false);
    };
    const exit = setup();
    await exit.begin();
    exit.installer.fail(new BrowserInstallError("install-failed", "The browser download ended with code 1"));
    await failed(exit, "install-failed");

    const slow = setup({ env: { BROWSER__INSTALL_TIMEOUT_MS: "40" } });
    await slow.begin();
    await failed(slow, "install-timeout");

    const large = setup({ env: { BROWSER__INSTALL_MAX_BYTES: "50" } });
    await large.begin();
    await writeBuild(large.directory);
    // The folder is measured every second; the download itself never ends here.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await failed(large, "install-too-large");

    const unmarked = setup();
    await unmarked.begin();
    await unmarked.installer.finish(false);
    await failed(unmarked, "install-verify-failed");

    const checks: IVersionCheck[] = [{ version: "1.2.3.4", output: "" }, { output: "crash" }];
    for (const check of checks) {
      const wrong = setup({ checkVersion: async () => check });
      await wrong.begin();
      await wrong.installer.finish();
      await failed(wrong, "install-verify-failed");
    }
  });

  it("[C55] starts again from an empty folder after a failure and after a cancel", async () => {
    const { service, installer, begin, ended, states } = setup();
    await begin();
    installer.fail(new Error("disk"));
    await ended();
    expect(service.current).toMatchObject({ state: "failed", code: "install-failed" });
    expect((await service.start()).started).toBe(true);
    expect(service.current).toEqual({ t: "install", state: "downloading", progress: 0 });
    await eventually(() => expect(installer.runs).toHaveLength(2));
    expect(installer.found).toEqual([]);
    await service.cancel();
    await service.start();
    await eventually(() => expect(installer.runs).toHaveLength(3));
    expect(installer.found).toEqual([]);
    await installer.finish();
    await eventually(() => expect(service.current.state).toBe("ready"));
    expect(states().slice(-3)).toEqual(["extracting", "verifying", "ready"]);
  });

  it("[C57] refuses a machine without a published build", async () => {
    const { service, installer, states } = setup({ platform: "win32", arch: "arm64" });
    await expect(service.start()).rejects.toMatchObject({ failure: "unsupported-platform", code: 422 });
    const answer: [number, any][] = [];
    const response = { status: (code: number) => ({ json: (body: unknown) => answer.push([code, body]) }) };
    await new BrowserController(undefined as never).startInstall(response as never);
    expect(answer).toEqual([[422, expect.objectContaining({ code: "unsupported-platform", state: "idle" })]]);
    expect([installer.runs.length, states()]).toEqual([0, ["idle"]]);
  });
});

describe("linux libraries", () => {
  const command = `pkexec ${process.execPath} /plugins/playwright-core/cli.js install-deps chromium`;
  const manualCommand = command.replace("pkexec", "sudo");

  it.each<[PrivilegeOutcome, object]>([
    ["installed", { status: "installed" }],
    ["declined", { status: "declined", manualCommand }],
    ["unavailable", { status: "unavailable", manualCommand }],
    ["failed", { status: "failed", manualCommand }],
  ])("[C58] shows the exact command and ends ready when the step is %s", async (outcome, deps) => {
    const { service, installer, versions, privileged, events, begin } = setup();
    versions.unshift({ output: MISSING });
    await begin();
    await installer.finish();
    await eventually(() => expect(privileged).toHaveLength(1));
    expect(events.at(-1)).toEqual({
      t: "install",
      state: "installing-deps",
      deps: { status: "running", command, manualCommand },
    });
    expect(privileged[0]!.argv).toEqual([
      process.execPath,
      "/plugins/playwright-core/cli.js",
      "install-deps",
      "chromium",
    ]);
    privileged[0]!.settle(outcome);
    await eventually(() => expect(service.current).toEqual({ t: "install", state: "ready", deps }));
  });

  it("[C58] ends as failed when the libraries are still missing, and needs no step when none is", async () => {
    const { service, installer, privileged, begin } = setup({ checkVersion: async () => ({ output: MISSING }) });
    await begin();
    await installer.finish();
    await eventually(() => expect(privileged).toHaveLength(1));
    privileged[0]!.settle("installed");
    await eventually(() => expect(service.current).toMatchObject({ state: "ready", deps: { status: "failed" } }));
    expect(installer.runs).toHaveLength(1);
  });

  it.each<[number | "error", PrivilegeOutcome]>([
    [0, "installed"],
    [126, "declined"],
    [127, "unavailable"],
    [1, "failed"],
    ["error", "unavailable"],
  ])("[C58] reads the end %s of pkexec as %s", async (end, outcome) => {
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    const start = vi.fn(() => child as unknown as ChildProcess);
    const run = new PkexecRunner(start).run(["dnf", "install"], { signal: new AbortController().signal });
    if (end === "error") child.emit("error", new Error("ENOENT"));
    else child.emit("close", end);
    expect(await run).toBe(outcome);
    expect(start).toHaveBeenCalledWith("pkexec", ["dnf", "install"], { stdio: "ignore" });
  });

  it("[C53] stops pkexec while the dialog waits and holds the job until close after authorization", async () => {
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    const abort = new AbortController();
    const run = new PkexecRunner(() => child as unknown as ChildProcess).run(["true"], { signal: abort.signal });
    abort.abort();
    expect(child.kill).toHaveBeenCalledWith("SIGTERM");
    child.emit("close", null);
    expect(await run).toBe("declined");

    const root = Object.assign(new EventEmitter(), {
      kill: () => {
        root.emit("error", Object.assign(new Error("EPERM"), { code: "EPERM" }));
        return false;
      },
    });
    const later = new AbortController();
    const authorized = new PkexecRunner(() => root as unknown as ChildProcess).run(["true"], {
      signal: later.signal,
    });
    later.abort();
    // A refused signal does not end the root command; its own close does.
    await new Promise((resolve) => setTimeout(resolve, 10));
    root.emit("close", 0);
    expect(await authorized).toBe("installed");
  });
});

describe("playwright installer", () => {
  /** A stand-in for the Playwright CLI, run by the real process code. */
  async function run(script: string, options: { maxBytes?: number; signal?: AbortSignal } = {}) {
    const directory = mkdtempSync(join(root, "cli-"));
    const cli = join(directory, "cli.js");
    await writeFile(cli, script);
    const seen: unknown[] = [];
    const env = { PATH: process.env["PATH"], DEEPSEEK_API_KEY: "secret", HARNESS__AUTH__TOKEN: "secret" };
    const start = vi.fn(spawn as never) as Mock;
    const done = new PlaywrightInstaller(cli, start as never, env).install({
      directory,
      maxBytes: options.maxBytes ?? 1e9,
      signal: options.signal ?? new AbortController().signal,
      onProgress: (progress) => seen.push(progress),
      onExtracting: () => seen.push("extracting"),
    });
    return { directory, cli, seen, start, done };
  }

  it("[C50] runs the CLI with the target folder and none of the server keys", async () => {
    const { directory, cli, seen, start, done } = await run(`
      const { writeFileSync } = require("node:fs");
      writeFileSync(process.env.PLAYWRIGHT_BROWSERS_PATH + "/env.json", JSON.stringify([process.argv.slice(2), process.env]));
      for (const line of ["|     |   0% of 160.1 MiB", "|■■   |  50% of 160.1 MiB", "|■■■■| 100% of 160.1 MiB", "|■■   |  50% of 90 MiB"])
        console.log(line);`);
    await done;
    const [argv, env] = JSON.parse(readFileSync(join(directory, "env.json"), "utf8"));
    expect(argv).toEqual(["install", "chromium"]);
    expect(env.PLAYWRIGHT_BROWSERS_PATH).toBe(directory);
    expect(JSON.stringify(env)).not.toContain("secret");
    expect(seen).toEqual([0, 0.5, 1, "extracting"]);
    expect(start.mock.calls[0]!.slice(0, 2)).toEqual([process.execPath, [cli, "install", "chromium"]]);
  });

  it("[C54] fails with the exit code and stops an archive that is too large", async () => {
    await expect((await run("process.exit(1)")).done).rejects.toMatchObject({ failure: "install-failed" });
    const large = await run(`console.log("| | 0% of 200 MiB"); setInterval(() => {}, 1000);`, {
      maxBytes: 100 * 1024 * 1024,
    });
    await expect(large.done).rejects.toMatchObject({ failure: "install-too-large" });
  });

  it("[C53] stops the CLI and the processes it started", async () => {
    const abort = new AbortController();
    const { directory, done } = await run(
      `const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
       require("node:fs").writeFileSync(process.env.PLAYWRIGHT_BROWSERS_PATH + "/pid", String(child.pid));
       setInterval(() => {}, 1000);`,
      { signal: abort.signal }
    );
    const pid = join(directory, "pid");
    await eventually(() => expect(existsSync(pid) && readFileSync(pid, "utf8")).toMatch(/^\d+$/));
    abort.abort();
    await expect(done).rejects.toThrow();
    await eventually(() => expect(() => process.kill(Number(readFileSync(pid, "utf8")), 0)).toThrow("ESRCH"));
  });

  it("[C53] kills a download that ignores the stop for 5 s", async () => {
    vi.useFakeTimers();
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    const abort = new AbortController();
    const done = new PlaywrightInstaller("/cli.js", () => child as unknown as ChildProcess, {}).install({
      directory: root,
      maxBytes: 1,
      signal: abort.signal,
      onProgress: vi.fn(),
      onExtracting: vi.fn(),
    });
    abort.abort();
    expect(child.kill.mock.calls).toEqual([["SIGTERM"]]);
    vi.advanceTimersByTime(4_999);
    expect(child.kill).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(child.kill.mock.calls).toEqual([["SIGTERM"], ["SIGKILL"]]);
    child.emit("close", null);
    await expect(done).rejects.toThrow();
  });

  it("finds the CLI of the playwright-core the plugin depends on", () => {
    const cli = resolvePlaywrightCli(join(__dirname, "../../../../plugins/browser"));
    expect([cli.endsWith("playwright-core/cli.js"), existsSync(cli)]).toEqual([true, true]);
  });
});

describe("install boundaries", () => {
  const repository = join(__dirname, "../../../..");

  it("[C66] keeps the downloads out of git and never runs an official installer", async () => {
    const ignored = readFileSync(join(repository, ".gitignore"), "utf8").split("\n");
    expect(ignored).toContain("externals/");
    const sources = join(repository, "plugins/browser/src/backend");
    for (const file of await readdir(sources, { recursive: true })) {
      if (!file.endsWith(".ts")) continue;
      expect([file, /\.(msi|pkg|dmg)\b|setup\.exe/i.test(readFileSync(join(sources, file), "utf8"))]).toEqual([
        file,
        false,
      ]);
    }
    const ticket = "TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md";
    const artifacts = join(repository, "workdocs/ai/artifacts");
    const path = [join(artifacts, ticket), join(artifacts, ".history", ticket)].find(existsSync);
    expect(readFileSync(path!, "utf8")).toMatch(/official[\s\S]{0,80}installer/i);
  });
});
