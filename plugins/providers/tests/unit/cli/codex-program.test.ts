import { afterEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CodexDriver } from "../../../src/cli/backend/codex/CodexDriver";
import { signInCommand } from "../../../src/cli/backend/codex/status";
import { openBench, type CliBench } from "./support";
import { isRunning } from "../../../../../tests/integration/server/fixtures/fake-claude";
import { FAKE_CODEX_ACCOUNT } from "../../../../../tests/integration/server/fixtures/fake-codex";

const CODEX = join(__dirname, "../../../src/cli/backend/codex");

vi.mock("../../../src/cli/backend/executable", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../src/cli/backend/executable")>();
  const { delimiter, isAbsolute, join } = await import("node:path");
  return {
    ...actual,
    findExecutable: (
      command: string,
      env: NodeJS.ProcessEnv,
      os?: NodeJS.Platform
    ) => {
      const platform = os ?? process.platform;
      const name = command.trim();
      if (!name) return undefined;
      if (/[\\/]/.test(name)) return actual.findExecutable(name, env, platform);
      const folders = (env.PATH ?? "")
        .split(delimiter)
        .map((folder) => folder.trim().replace(/^"+|"+$/g, ""))
        .filter((folder) => isAbsolute(folder));
      for (const folder of folders) {
        const found = actual.findExecutable(join(folder, name), env, platform);
        if (found) return found;
      }
      return undefined;
    },
  };
});

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sources(join(folder, entry.name)) : [join(folder, entry.name)]
  );
}

/** Fake timers that leave I/O alone. */
const FAKE_TIMERS = [
  "setTimeout",
  "clearTimeout",
  "setInterval",
  "clearInterval",
  "process.hrtime",
  "captureStackTrace",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "cancelIdleCallback",
  "performance",
  "Date",
] as const;

describe("the Codex program, its login, its models and its quota", () => {
  let bench: CliBench | undefined;
  afterEach(async () => {
    vi.useRealTimers();
    await bench?.close();
    bench = undefined;
  });

  const open = async (variables: Record<string, string> = {}): Promise<CliBench> => {
    bench = await openBench([{ label: "Codex", driver: new CodexDriver() }], variables);
    return bench;
  };

  it("[C8] tells the program and its login", async () => {
    const { service } = await open();
    // No program on PATH.
    expect(await service.status("codex")).toEqual({ installed: false });
    expect(service.processes.size).toBe(0);

    const fake = bench!.installCodex();
    fake.forget();
    const state = await service.status("codex");
    expect(state).toEqual({
      installed: true,
      version: "0.180.0",
      signedIn: true,
      account: FAKE_CODEX_ACCOUNT.email,
      organization: FAKE_CODEX_ACCOUNT.workspaceName,
      plan: FAKE_CODEX_ACCOUNT.planType,
      signInCommand: "codex login",
    });
    const requests = fake
      .received()
      .filter((frame) => frame.id !== undefined && frame.id !== null && frame.method);
    expect(requests.map((frame) => frame.method)).toEqual(["initialize", "account/read"]);
    expect(requests[1].params).toEqual({ refreshToken: false });
    expect(fake.calls().map(({ args }) => args[0])).toContain("--version");

    // Signed out.
    fake.set({ account: null });
    expect(await service.status("codex")).toEqual({
      installed: true,
      version: "0.180.0",
      signedIn: false,
      signInCommand: "codex login",
    });

    // An API key login: signed in, with no account.
    fake.set({ account: { type: "apiKey" } });
    expect(await service.status("codex")).toEqual({
      installed: true,
      version: "0.180.0",
      signedIn: true,
      signInCommand: "codex login",
    });
  });

  it("[C9] did not answer", async () => {
    const { service } = await open();
    const fake = bench!.installCodex();
    const good = await service.status("codex");
    expect(good).toMatchObject({
      version: "0.180.0",
      signedIn: true,
      account: FAKE_CODEX_ACCOUNT.email,
    });

    // A program that refuses initialize.
    fake.set({ refuseInitialize: true });
    expect(await service.status("codex")).toMatchObject({
      installed: true,
      version: "0.180.0",
      stale: true,
      reason: "unanswered",
      signedIn: true,
      account: FAKE_CODEX_ACCOUNT.email,
      organization: FAKE_CODEX_ACCOUNT.workspaceName,
      plan: FAKE_CODEX_ACCOUNT.planType,
    });

    // A program silent for 30 seconds, which started a child of its own.
    fake.set({ hang: true });
    fake.forget();
    const started = service.processes.size;
    vi.useFakeTimers({ toFake: [...FAKE_TIMERS] });
    let silent: Record<string, unknown>;
    try {
      const answer = service.status("codex");
      for (let tries = 0; tries < 100_000 && service.processes.size < started + 2; tries += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(service.processes.size).toBe(started + 2);
      await vi.advanceTimersByTimeAsync(30_000);
      silent = (await answer) as unknown as Record<string, unknown>;
    } finally {
      vi.useRealTimers();
    }
    expect(silent).toMatchObject({
      installed: true,
      version: "0.180.0",
      stale: true,
      reason: "unanswered",
      signedIn: true,
      account: FAKE_CODEX_ACCOUNT.email,
    });
    expect(silent.signedIn).not.toBe(false);
    expect(service.processes.size).toBe(0);
    for (const call of fake.calls()) {
      expect(isRunning(call.pid)).toBe(false);
      if (call.child !== undefined) expect(isRunning(call.child)).toBe(false);
    }
  });

  it("[C10] reads every page of the models", async () => {
    const { service } = await open();
    const fake = bench!.installCodex();
    fake.set({
      modelPages: [
        [
          {
            id: "hidden-one",
            displayName: "Hidden",
            hidden: true,
            isDefault: false,
            supportedReasoningEfforts: [{ reasoningEffort: "low" }],
            inputModalities: ["text", "image"],
          },
          {
            id: "gpt-6",
            displayName: "GPT-6",
            hidden: false,
            isDefault: false,
            supportedReasoningEfforts: [
              { reasoningEffort: "low", description: "Fast" },
              { reasoningEffort: "high", description: "Deep" },
            ],
            inputModalities: ["text", "image"],
          },
        ],
        [
          {
            id: "gpt-6-mini",
            displayName: "GPT-6 mini",
            hidden: false,
            isDefault: true,
            supportedReasoningEfforts: [],
            inputModalities: ["text"],
          },
        ],
      ],
    });
    const view = await service.update("codex", { on: true });
    expect(view.models).toEqual([
      { id: "gpt-6-mini", name: "GPT-6 mini", vision: false },
      { id: "gpt-6", name: "GPT-6", vision: true, reasoningEfforts: ["low", "high"] },
    ]);
    expect(bench!.llm.effortsOf("codex-cli", "gpt-6")).toEqual(["low", "high"]);
    const pages = fake
      .received()
      .filter((frame) => frame.method === "model/list")
      .map((frame) => frame.params);
    expect(pages).toEqual([{}, { cursor: "1" }]);
  });

  it("[C11] names the windows of the quota", async () => {
    const { service } = await open();
    const fake = bench!.installCodex();
    const main = {
      limitId: "codex",
      limitName: null,
      normalModelSlug: null,
      primary: { usedPercent: 30, windowDurationMins: 300, resetsAt: 1_800_000_000 },
      secondary: { usedPercent: 40, windowDurationMins: 10_080, resetsAt: 1_800_604_800 },
      planType: "plus",
    };
    const model = {
      limitId: "codex-gpt-6-sol",
      limitName: "GPT-6-Sol",
      normalModelSlug: "gpt-6-sol",
      primary: { usedPercent: 60, windowDurationMins: 43_200, resetsAt: 1_800_000_000 },
      secondary: { usedPercent: 10, windowDurationMins: 720, resetsAt: null },
      planType: "plus",
    };
    fake.set({
      usage: {
        rateLimits: main,
        rateLimitsByLimitId: { codex: main, "codex-gpt-6-sol": model },
      },
    });
    await service.save("codex", () => ({ on: true }));
    const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
    expect(await service.quota.read("codex")).toEqual({
      status: "ok",
      plan: "plus",
      stale: false,
      fetchedAt: expect.any(Number),
      windows: [
        {
          kind: "5h",
          usedPercent: 30,
          remainingPercent: 70,
          resetsAt: iso(1_800_000_000),
        },
        {
          kind: "week",
          usedPercent: 40,
          remainingPercent: 60,
          resetsAt: iso(1_800_604_800),
        },
        {
          kind: "30d",
          model: "GPT-6-Sol",
          usedPercent: 60,
          remainingPercent: 40,
          resetsAt: iso(1_800_000_000),
        },
        {
          kind: "12h",
          model: "GPT-6-Sol",
          usedPercent: 10,
          remainingPercent: 90,
          resetsAt: null,
        },
      ],
    });
  });

  it("[C12] tells why there is no quota", async () => {
    const { service } = await open();
    const fake = bench!.installCodex();
    await service.save("codex", () => ({ on: true }));
    const read = (refresh = true) => service.quota.read("codex", { refresh });

    // An API key login has no plan.
    fake.set({ account: { type: "apiKey" } });
    fake.forget();
    expect(await read()).toEqual({
      status: "unsupported",
      windows: [],
      stale: false,
      fetchedAt: expect.any(Number),
    });
    expect(fake.received().map((frame) => frame.method)).not.toContain(
      "account/rateLimits/read"
    );

    // Codex refuses the login.
    fake.set({
      usageError: {
        code: -32600,
        message: "codex account authentication required to read rate limits",
      },
    });
    expect(await read()).toMatchObject({
      status: "unauthorized",
      windows: [],
      stale: false,
      fetchedAt: expect.any(Number),
    });

    // Another failure.
    service.quota.forget();
    fake.set({ usageError: { code: -32603, message: "the quota could not be read" } });
    expect(await read()).toEqual({ status: "unavailable", windows: [], stale: true });
  });

  it("[C13] cleans the environment", async () => {
    const LEAK = "leaked-value";
    const dropped = [
      "OPENAI_API_KEY",
      "CODEX_API_KEY",
      "CODEX_ACCESS_TOKEN",
      "OPENAI_BASE_URL",
      "OPENAI_ORGANIZATION",
      "OPENAI_FEDERATION_RULE_ID",
      "OPENAI_IDENTITY_TOKEN_FILE",
      "CODEX_THREAD_ID",
    ];
    const { service } = await open({
      ...Object.fromEntries(dropped.map((name) => [name, LEAK])),
      GITHUB_TOKEN: "token-of-the-user",
    });
    const fake = bench!.installCodex();
    await service.status("codex");
    expect(fake.calls().length).toBeGreaterThanOrEqual(2);
    for (const { env } of fake.calls()) {
      expect(dropped.filter((name) => name in env)).toEqual([]);
      expect(Object.values(env)).not.toContain(LEAK);
      expect(env.GITHUB_TOKEN).toBe("token-of-the-user");
    }

    // The variables of the user come after and win.
    fake.forget();
    await service.update("codex", {
      environment: [{ name: "OPENAI_BASE_URL", value: "https://proxy.example.test" }],
    });
    fake.forget();
    await service.status("codex");
    expect(fake.calls().length).toBeGreaterThanOrEqual(2);
    for (const { env } of fake.calls()) {
      expect(env.OPENAI_BASE_URL).toBe("https://proxy.example.test");
      expect(dropped.filter((name) => name !== "OPENAI_BASE_URL" && name in env)).toEqual([]);
    }
  });

  it("[C14] runs each profile in its home", async () => {
    const computerHome = "/computer/codex-home";
    const { service } = await open({ CODEX_HOME: computerHome });
    const fake = bench!.installCodex();

    // The login of this computer keeps its own CODEX_HOME.
    const terminal = await service.status("codex");
    expect(terminal.signInCommand).toBe("codex login");
    expect(fake.calls().length).toBeGreaterThanOrEqual(2);
    expect(fake.calls().every(({ env }) => env.CODEX_HOME === computerHome)).toBe(true);

    const work = await service.profiles.create("codex", "Work");
    const token = "a-login-token-of-the-profile";
    await service.profiles.update("codex", work.id, { token });
    await service.profiles.update("codex", work.id, { isDefault: true });
    fake.forget();
    const state = await service.status("codex");
    const folder = join(bench!.root, "harness", "cli", "codex", work.id);
    expect(fake.calls().length).toBeGreaterThanOrEqual(2);
    for (const { env } of fake.calls()) {
      expect(env.CODEX_HOME).toBe(folder);
      expect(env.CODEX_ACCESS_TOKEN).toBe(token);
    }
    expect(state.signInCommand).toBe(signInCommand(folder));
    expect(JSON.stringify(state)).not.toContain(token);

    const quoted = "/tmp/it's a folder";
    expect(signInCommand(undefined, "linux")).toBe("codex login");
    expect(signInCommand(undefined, "win32")).toBe("codex login");
    expect(signInCommand(quoted, "linux")).toBe(
      "CODEX_HOME='/tmp/it'\\''s a folder' codex login"
    );
    expect(signInCommand(quoted, "win32")).toBe(
      "$env:CODEX_HOME='/tmp/it''s a folder'; codex login"
    );
  });

  it("[C15] never reads the login file", async () => {
    const { service } = await open();
    const fake = bench!.installCodex();
    const mark = "mark-inside-the-login-file-9f3";
    const work = await service.profiles.create("codex", "Work");
    const folders = [
      join(bench!.root, "home", ".codex"),
      join(bench!.root, "harness", "cli", "codex", work.id),
    ];
    for (const folder of folders) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "auth.json"), JSON.stringify({ token: mark }));
    }
    const status = await service.status("codex");
    const view = await service.update("codex", { on: true });
    const quota = await service.quota.read("codex", { refresh: true });
    const cwd = join(bench!.root, "workspace");
    mkdirSync(cwd, { recursive: true });
    const turn = new CodexDriver().turn({
      config: await service.config("codex"),
      cwd,
      prompt: "hello",
      conversation: "s-1",
    });
    const chunks = [];
    for await (const chunk of turn) chunks.push(chunk);
    expect(chunks.length).toBeGreaterThan(0);
    const everything = JSON.stringify([
      status,
      view,
      quota,
      chunks,
      bench!.log,
      fake.calls(),
      fake.received(),
    ]);
    expect(everything).not.toContain(mark);
    const named = sources(CODEX).filter((file) => /auth\.json/i.test(readFileSync(file, "utf8")));
    expect(named).toEqual([]);
  });

  it("[C16] leaves no process", async () => {
    const { service } = await open();
    const fake = bench!.installCodex();
    const idle = () => {
      expect(service.processes.size).toBe(0);
      for (const call of fake.calls()) {
        expect(isRunning(call.pid)).toBe(false);
        if (call.child !== undefined) expect(isRunning(call.child)).toBe(false);
      }
    };

    await service.status("codex");
    idle();
    await service.update("codex", { on: true });
    idle();
    await service.quota.read("codex", { refresh: true });
    idle();

    // Each question that fails leaves nothing behind either.
    fake.set({ modelError: { code: -32603, message: "the list failed" } });
    await expect(service.models.fetch("codex")).rejects.toMatchObject({ code: 503 });
    idle();
    fake.set({ refuseInitialize: true });
    expect(await service.status("codex")).toMatchObject({ stale: true, reason: "unanswered" });
    idle();
    fake.set({ usageError: { code: -32603, message: "the quota failed" } });
    service.quota.forget();
    expect(await service.quota.read("codex", { refresh: true })).toMatchObject({
      status: "unavailable",
    });
    idle();
  });
});
