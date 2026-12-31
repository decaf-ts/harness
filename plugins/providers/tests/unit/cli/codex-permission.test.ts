import { afterEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as core from "../../../../../src/backend/core/llm/public";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import { createCliGate, type CliGate } from "../../../src/cli/backend/CliGate";
import { CodexDriver } from "../../../src/cli/backend/codex/CodexDriver";
import type { CliChunk, CliRequest, CliToolCall } from "../../../src/cli/backend/CliDriver";
import { fakePermissions, openBench, type CliBench } from "./support";

const TOKENS = (input: number, cached: number, output: number) => ({
  totalTokens: input + output,
  inputTokens: input,
  cachedInputTokens: cached,
  cacheWriteInputTokens: 0,
  outputTokens: output,
  reasoningOutputTokens: 0,
});

const usageOf = (chunks: CliChunk[]) =>
  chunks.filter((chunk): chunk is Extract<CliChunk, { type: "usage" }> => chunk.type === "usage");

const texts = (chunks: CliChunk[]) =>
  chunks.flatMap((chunk) => (chunk.type === "text" ? [chunk.text] : []));
const reasoning = (chunks: CliChunk[]) =>
  chunks.flatMap((chunk) => (chunk.type === "reasoning" ? [chunk.text] : []));

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
};

const until = async (check: () => boolean, ms = 15000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  expect(check()).toBe(true);
};

describe("Codex approvals, questions and activity", () => {
  let bench: CliBench | undefined;
  let fake: ReturnType<CliBench["installCodex"]>;
  let cwd: string;

  const open = async (): Promise<CliBench> => {
    bench = await openBench([{ label: "Codex", driver: new CodexDriver() }]);
    fake = bench.installCodex();
    cwd = join(bench.root, "workspace");
    mkdirSync(cwd, { recursive: true });
    return bench;
  };

  afterEach(async () => {
    vi.useRealTimers();
    await bench?.close();
    bench = undefined;
  });

  const config = () => bench!.service.config("codex");

  const request = async (more: Partial<CliRequest> = {}): Promise<CliRequest> => ({
    config: await config(),
    cwd,
    prompt: "hello",
    conversation: "s-1",
    ...more,
  });

  const collect = async (pieces: AsyncIterable<CliChunk>): Promise<CliChunk[]> => {
    const parts: CliChunk[] = [];
    for await (const part of pieces) parts.push(part);
    return parts;
  };

  const answer = async (more: Partial<CliRequest> = {}): Promise<CliChunk[]> =>
    collect(new CodexDriver().turn(await request(more)));

  const failure = async (more: Partial<CliRequest> = {}): Promise<unknown> =>
    answer(more).then(
      () => undefined,
      (error: unknown) => error
    );

  const received = (method: string) =>
    fake
      .received()
      .filter((frame) => frame.method === method && frame.id !== undefined && frame.id !== null);

  const replyTo = (id: number) =>
    fake.received().find((frame) => frame.id === id && frame.method === undefined);

  const stubGate = (
    calls: CliToolCall[],
    allowed: boolean | ((call: CliToolCall) => boolean) = true
  ): CliRequest["gate"] => {
    return async (call) => {
      calls.push(call);
      const ok = typeof allowed === "function" ? allowed(call) : allowed;
      return ok ? { allowed: true } : { allowed: false, message: "denied" };
    };
  };

  const realGate = (
    preset: () => string,
    asked: Array<{ name: string; reason: string }>,
    options: { card?: () => void } = {}
  ): CliGate => {
    const data = join(cwd, "data");
    const services: Record<string, unknown> = {
      "harness-permissions": fakePermissions(preset),
      "harness-sandbox-policy": {
        resolve: ({ workspaceRoot }: { workspaceRoot: string }) => ({
          mode: DEFAULT_PERMISSION_PRESETS[preset()]!.sandbox,
          workspaceRoot,
          protectedRoots: [data],
          persistenceRoot: data,
        }),
      },
      "harness-approval-broker": {
        request: async ({ call, reason }: { call: { name: string }; reason: string }) => {
          asked.push({ name: call.name, reason });
          return true;
        },
      },
      "harness-interactions": {
        askQuestions: async () => {
          options.card?.();
          return { answers: [{ selected: ["A"], custom: "mine" }] };
        },
      },
    };
    return createCliGate({
      sessionId: "s-1",
      cwd,
      core,
      lookup: (name) => services[name],
    });
  };

  const commandApproval = (id: number, extra: Record<string, unknown> = {}) => ({
    request: {
      id,
      method: "item/commandExecution/requestApproval",
      params: {
        kind: "command",
        threadId: "{{threadId}}",
        turnId: "{{turnId}}",
        itemId: "cmd-1",
        startedAtMs: 0,
        approvalId: null,
        environmentId: null,
        command: "ls",
        cwd,
        availableDecisions: ["acceptForSession"],
        ...extra,
      },
    },
    wait: true,
  });

  it("[C33] sends the policy of each mode", async () => {
    await open();
    fake.set({ turnScript: [{ complete: "completed" }] });
    const expected: Record<
      string,
      { sandbox?: string; permissions?: string; approvalPolicy: string }
    > = {
      "read-only": { sandbox: "read-only", approvalPolicy: "untrusted" },
      ask: { sandbox: "read-only", approvalPolicy: "untrusted" },
      edits: { permissions: "harness", approvalPolicy: "on-request" },
      auto: { permissions: "harness-auto", approvalPolicy: "on-request" },
      full: { sandbox: "danger-full-access", approvalPolicy: "untrusted" },
    };
    for (const [mode, policy] of Object.entries(expected)) {
      for (const resume of [undefined, "thread-old"]) {
        fake.forget();
        fake.set({ turnScript: [{ complete: "completed" }] });
        const calls: CliToolCall[] = [];
        await answer({
          permission: mode as CliRequest["permission"],
          gate: stubGate(calls),
          ...(resume ? { resume } : {}),
        });
        const params = received(resume ? "thread/resume" : "thread/start").at(-1)!.params;
        expect([mode, resume ?? "start", params.sandbox]).toEqual([
          mode,
          resume ?? "start",
          policy.sandbox,
        ]);
        expect([mode, params.permissions]).toEqual([mode, policy.permissions]);
        expect([mode, params.approvalPolicy, params.approvalsReviewer]).toEqual([
          mode,
          policy.approvalPolicy,
          "user",
        ]);
      }
    }
  });

  it("[C34] keeps the protected folders and sends both profiles", async () => {
    await open();
    const outer = join(cwd, "data");
    const inner = join(cwd, "sub");
    mkdirSync(outer, { recursive: true });
    mkdirSync(inner, { recursive: true });
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer({
      permission: "edits",
      gate: stubGate([]),
      protectedFolders: [outer, inner],
    });
    const start = received("thread/start").at(-1)!.params;
    expect(start.permissions).toBe("harness");
    expect(start.sandbox).toBeUndefined();
    expect(start.approvalPolicy).toBe("on-request");
    expect(start.config?.permissions).toEqual({
      harness: { extends: ":workspace", filesystem: { [outer]: "read", [inner]: "read" } },
      "harness-auto": {
        extends: ":workspace",
        filesystem: { [outer]: "read", [inner]: "read" },
        network: { enabled: true },
      },
    });

    // Auto-approve selects the other profile; the thread carries both for a narrower mode.
    fake.forget();
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer({
      permission: "auto",
      gate: stubGate([]),
      protectedFolders: [outer, inner],
    });
    const auto = received("thread/start").at(-1)!.params;
    expect(auto.permissions).toBe("harness-auto");
    expect(auto.sandbox).toBeUndefined();
    expect(auto.approvalPolicy).toBe("on-request");
    expect(auto.config?.permissions).toEqual(start.config?.permissions);
  });

  it("[C34b] opens the git folder and its hooks for each mode", async () => {
    await open();
    const outside = join(bench!.root, "outside");
    mkdirSync(outside, { recursive: true });
    execFileSync("git", ["init", "-q", cwd]);
    const gitDir = realpathSync(join(cwd, ".git"));
    const hooks = realpathSync(join(cwd, ".git", "hooks"));
    const protectedFolder = join(cwd, "data");
    mkdirSync(protectedFolder, { recursive: true });
    const profiles = async (permission: CliRequest["permission"]) => {
      fake.forget();
      fake.set({ turnScript: [{ complete: "completed" }] });
      await answer({ permission, gate: stubGate([]), protectedFolders: [protectedFolder] });
      const start = received("thread/start").at(-1)!.params;
      return { start, config: start.config?.permissions };
    };
    const config = join(gitDir, "config");
    const configWorktree = join(gitDir, "config.worktree");
    const edits = await profiles("edits");
    expect(edits.start.permissions).toBe("harness");
    expect(edits.start.approvalPolicy).toBe("on-request");
    expect(edits.config?.harness).toEqual({
      extends: ":workspace",
      filesystem: { [protectedFolder]: "read", [hooks]: "read" },
    });
    expect(edits.config?.["harness-auto"]).toEqual({
      extends: ":workspace",
      filesystem: {
        [protectedFolder]: "read",
        [gitDir]: "write",
        [hooks]: "read",
        [config]: "read",
        [configWorktree]: "read",
      },
      network: { enabled: true },
    });
    const auto = await profiles("auto");
    expect(auto.start.permissions).toBe("harness-auto");
    expect(auto.start.approvalPolicy).toBe("on-request");
    expect(auto.config).toEqual(edits.config);

    // A worktree keeps its git folder closed: a commit there keeps asking.
    const main = cwd;
    const wt = join(bench!.root, "worktree");
    writeFileSync(join(main, "file.txt"), "x");
    execFileSync("git", ["-C", main, "add", "file.txt"]);
    execFileSync("git", ["-C", main, "-c", "user.email=t@example.test", "-c", "user.name=t", "commit", "-qm", "one"]);
    execFileSync("git", ["-C", main, "worktree", "add", "-q", wt, "-b", "wt-branch"]);
    cwd = wt;
    const tree = await profiles("auto");
    expect(tree.config?.["harness-auto"].network).toEqual({ enabled: true });
    expect(tree.config?.harness.filesystem[realpathSync(join(main, ".git", "hooks"))]).toBe("read");
    expect(tree.config?.["harness-auto"].filesystem[realpathSync(join(main, ".git", "hooks"))]).toBe("read");
    expect(
      Object.values(tree.config?.["harness-auto"].filesystem ?? {}).filter((value) => value === "write")
    ).toEqual([]);
  });

  it("[C34c] decides the actions of Accept edits and Auto-approve", async () => {
    await open();
    execFileSync("git", ["init", "-q", cwd]);
    const gitDir = realpathSync(join(cwd, ".git"));
    const hooks = realpathSync(join(cwd, ".git", "hooks"));
    const outside = join(bench!.root, "outside");
    mkdirSync(outside, { recursive: true });
    mkdirSync(join(cwd, "data"), { recursive: true });
    for (const preset of ["workspace-write", "auto"]) {
      const mode = preset === "workspace-write" ? "edits" : "auto";
      const asked: Array<{ name: string; reason: string }> = [];
      const gate = realGate(() => preset, asked);
      const write = (fields: Partial<CliToolCall>) =>
        gate.gate({ id: "t", name: "Write", input: {}, access: "write", byMode: true, ...fields });

      // A patch inside the workspace passes with no question in both modes.
      let verdict = await write({ paths: [join(cwd, "new.txt")] });
      expect([mode, "workspace patch", verdict.allowed, asked.length]).toEqual([
        mode,
        "workspace patch",
        true,
        0,
      ]);

      // A command that leaves the sandbox reaches the gate and asks, without isolation.
      verdict = await gate.gate({
        id: "c1",
        name: "shell",
        input: { command: "printf x > file" },
        access: "command",
      });
      expect([mode, "command", verdict.allowed, asked.length]).toEqual([mode, "command", true, 1]);
      expect(asked.at(-1)!.reason).toContain("without isolation");

      // Outside the workspace: asks, and the write question does not claim isolation was removed.
      verdict = await write({ paths: [join(outside, "x")] });
      expect([mode, "outside", verdict.allowed, asked.length]).toEqual([mode, "outside", true, 2]);
      expect(asked.at(-1)!.reason).not.toContain("without isolation");

      // Network: a tool named by its host, no isolation claim.
      verdict = await gate.gate({ id: "n1", name: "api.example.test", input: { command: "curl" } });
      expect([mode, "network", verdict.allowed, asked.length]).toEqual([mode, "network", true, 3]);
      expect(asked.at(-1)!.reason).not.toContain("without isolation");

      // Protected folder: refused in both modes, with no question.
      verdict = await write({ paths: [join(cwd, "data", "secret")] });
      expect([mode, "protected", verdict.allowed, asked.length]).toEqual([
        mode,
        "protected",
        false,
        3,
      ]);

      // .git: asks in Accept edits, passes in Auto-approve.
      verdict = await write({ paths: [join(gitDir, "HEAD")] });
      expect([mode, ".git", verdict.allowed, asked.length]).toEqual([
        mode,
        ".git",
        true,
        mode === "edits" ? 4 : 3,
      ]);

      // .git/config and .git/config.worktree ask in both modes: hooksPath cannot be redirected.
      for (const name of ["config", "config.worktree"]) {
        const beforeConfig = asked.length;
        verdict = await write({ paths: [join(gitDir, name)] });
        expect([mode, `.git/${name}`, verdict.allowed, asked.length - beforeConfig]).toEqual([
          mode,
          `.git/${name}`,
          true,
          1,
        ]);
      }

      // .git/hooks asks in both modes.
      const before = asked.length;
      verdict = await write({ paths: [join(hooks, "pre-commit")] });
      expect([mode, ".git/hooks", verdict.allowed, asked.length - before]).toEqual([
        mode,
        ".git/hooks",
        true,
        1,
      ]);
    }
  });

  it("[C34d] asks in a worktree and keeps a call without byMode unchanged", async () => {
    await open();
    const main = cwd;
    execFileSync("git", ["init", "-q", main]);
    writeFileSync(join(main, "file.txt"), "x");
    execFileSync("git", ["-C", main, "add", "file.txt"]);
    execFileSync("git", [
      "-C",
      main,
      "-c",
      "user.email=t@example.test",
      "-c",
      "user.name=t",
      "commit",
      "-qm",
      "one",
    ]);
    const wt = join(bench!.root, "worktree");
    execFileSync("git", ["-C", main, "worktree", "add", "-q", wt, "-b", "wt-branch"]);
    cwd = wt;
    const asked: Array<{ name: string; reason: string }> = [];
    const gate = realGate(() => "auto", asked);
    const write = (path: string) =>
      gate.gate({
        id: "t",
        name: "Write",
        input: {},
        access: "write",
        path,
        byMode: true,
      });
    expect((await write(join(main, ".git", "config"))).allowed).toBe(true);
    expect(asked).toHaveLength(1);
    expect((await write(join(wt, ".git"))).allowed).toBe(true);
    expect(asked).toHaveLength(2);

    // A call without byMode (the shape of Claude Code) is asked as before in both modes.
    cwd = main;
    for (const preset of ["workspace-write", "auto"]) {
      const seen: Array<{ name: string; reason: string }> = [];
      const claude = realGate(() => preset, seen);
      const verdict = await claude.gate({
        id: "w",
        name: "Write",
        input: {},
        access: "write",
        path: join(main, "inside.txt"),
      });
      expect([preset, verdict.allowed, seen.length]).toEqual([preset, true, 1]);
      expect(seen[0]!.reason).toEqual(
        `Write while the sandbox mode is "workspace-write": "${join(main, "inside.txt")}"`
      );
      await claude.gate({
        id: "c",
        name: "shell",
        input: { command: "ls" },
        access: "command",
      });
      expect(seen.length).toBe(2);
      expect(seen[1]!.reason).toBe(
        `Run a command without isolation while the sandbox mode is "workspace-write": ls`
      );
    }
  });

  it("[C34e] asks when git does not answer but the workspace has a git folder", async () => {
    await open();
    execFileSync("git", ["init", "-q", cwd]);
    mkdirSync(join(cwd, "data"), { recursive: true });
    const saved = process.env.PATH;
    const noGit = join(bench!.root, "no-git");
    mkdirSync(noGit, { recursive: true });
    try {
      process.env.PATH = noGit;
      for (const preset of ["workspace-write", "auto"]) {
        const asked: Array<{ name: string; reason: string }> = [];
        const gate = realGate(() => preset, asked);
        const verdict = await gate.gate({
          id: "t",
          name: "Write",
          input: {},
          access: "write",
          paths: [join(cwd, ".git", "config")],
          byMode: true,
        });
        expect([preset, verdict.allowed, asked.length]).toEqual([preset, true, 1]);
        const inside = await gate.gate({
          id: "t2",
          name: "Write",
          input: {},
          access: "write",
          paths: [join(cwd, "file.txt")],
          byMode: true,
        });
        expect([preset, "fail closed", inside.allowed, asked.length]).toEqual([
          preset,
          "fail closed",
          true,
          2,
        ]);
      }
    } finally {
      process.env.PATH = saved;
    }
  });

  it("[C35a] words a command question by the approval policy", async () => {
    await open();
    for (const [permission, preset, sandbox] of [
      ["ask", "ask", "workspace-write"],
      ["read-only", "read-only", "read-only"],
    ] as const) {
      const asked: Array<{ name: string; reason: string }> = [];
      const gate = realGate(() => preset, asked);
      fake.forget();
      fake.set({ turnScript: [commandApproval(706, { command: "ls" }), { complete: "completed" }] });
      await answer({ permission, gate: (call) => gate.gate(call), currentPermission: gate.permission });
      expect(asked).toHaveLength(1);
      expect(asked[0]!.reason).toBe(
        `Run a command while the sandbox mode is "${sandbox}": ls`
      );
      expect(asked[0]!.reason).not.toContain("without isolation");
    }
    // Accept edits and Auto-approve ask for a sandbox retry, which runs without isolation.
    for (const [permission, preset] of [
      ["edits", "workspace-write"],
      ["auto", "auto"],
    ] as const) {
      const asked: Array<{ name: string; reason: string }> = [];
      const gate = realGate(() => preset, asked);
      fake.forget();
      fake.set({ turnScript: [commandApproval(707, { command: "ls" }), { complete: "completed" }] });
      await answer({ permission, gate: (call) => gate.gate(call), currentPermission: gate.permission });
      expect(asked).toHaveLength(1);
      expect(asked[0]!.reason).toContain("without isolation");
    }
  });

  it("[C35] decides a command", async () => {
    await open();
    // An approved command answers accept, never a lasting decision.
    const calls: CliToolCall[] = [];
    fake.set({ turnScript: [commandApproval(701), { complete: "completed" }] });
    await answer({ permission: "ask", gate: stubGate(calls, true) });
    expect(replyTo(701)?.result).toEqual({ decision: "accept" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ name: "shell", access: "command", input: { command: "ls" } });

    // A refused command answers decline.
    fake.forget();
    fake.set({ turnScript: [commandApproval(702), { complete: "completed" }] });
    const refused: CliToolCall[] = [];
    await answer({ permission: "ask", gate: stubGate(refused, false) });
    expect(replyTo(702)?.result).toEqual({ decision: "decline" });

    // A network request is asked as a tool named by its host, not as a command.
    fake.forget();
    fake.set({
      turnScript: [
        commandApproval(703, {
          command: "curl https://api.example.test",
          networkApprovalContext: { host: "api.example.test", protocol: "https" },
        }),
        { complete: "completed" },
      ],
    });
    const network: CliToolCall[] = [];
    await answer({ permission: "ask", gate: stubGate(network, true) });
    expect(network).toHaveLength(1);
    expect(network[0]!.name).toBe("api.example.test");
    expect(network[0]!.access).toBeUndefined();
    expect(replyTo(703)?.result).toEqual({ decision: "accept" });

    // Input to a running command is asked as a tool, without claiming isolation is removed.
    fake.forget();
    fake.set({
      turnScript: [
        commandApproval(705, { kind: "writeStdin", command: "" }),
        { complete: "completed" },
      ],
    });
    const stdin: CliToolCall[] = [];
    const stdinAsked: Array<{ name: string; reason: string }> = [];
    const stdinGate = realGate(() => "workspace-write", stdinAsked);
    await answer({
      permission: "edits",
      gate: async (call) => {
        stdin.push(call);
        return stdinGate.gate(call);
      },
    });
    expect(stdin).toHaveLength(1);
    expect(stdin[0]!.access).toBeUndefined();
    expect(stdinAsked).toHaveLength(1);
    expect(stdinAsked[0]!.reason).not.toContain("without isolation");

    // A stopped answer answers cancel.
    fake.forget();
    fake.set({ turnScript: [commandApproval(704), { complete: "completed" }] });
    const controller = new AbortController();
    const stopped: CliToolCall[] = [];
    const running = collect(
      new CodexDriver().turn(
        await request({
          permission: "ask",
          signal: controller.signal,
          gate: (call) => {
            stopped.push(call);
            return new Promise((done) => {
              call.signal?.addEventListener("abort", () =>
                done({ allowed: false, message: "stopped" })
              );
            });
          },
        })
      )
    ).catch((error: unknown) => error);
    await until(() => stopped.length === 1);
    controller.abort("it was stopped");
    await running;
    await until(() => replyTo(704) !== undefined);
    expect(replyTo(704)?.result).toEqual({ decision: "cancel" });
  });

  it("[C36] decides a patch", async () => {
    await open();
    const data = join(cwd, "data");
    mkdirSync(data, { recursive: true });
    const patch = (id: number, itemId: string, changes: unknown[]) => [
      {
        notify: [
          "item/started",
          {
            threadId: "{{threadId}}",
            turnId: "{{turnId}}",
            item: { type: "fileChange", id: itemId, changes, status: "inProgress" },
          },
        ],
      },
      {
        request: {
          id,
          method: "item/fileChange/requestApproval",
          params: { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId, startedAtMs: 0 },
        },
        wait: true,
      },
      { complete: "completed" as const },
    ];
    const changes = [
      { path: join(cwd, "new.txt"), kind: { type: "add" }, diff: "" },
      {
        path: join(cwd, "old.txt"),
        kind: { type: "update", move_path: join(cwd, "moved.txt") },
        diff: "",
      },
    ];

    // edits inside the workspace: the gate sees 3 paths and byMode, and asks nothing.
    let preset = "workspace-write";
    const asked: Array<{ name: string; reason: string }> = [];
    const gate = realGate(() => preset, asked);
    fake.set({ turnScript: patch(801, "fc-1", changes) });
    const calls: CliToolCall[] = [];
    const wrapped: CliRequest["gate"] = async (call) => {
      calls.push(call);
      return gate.gate(call);
    };
    await answer({
      permission: "edits",
      gate: wrapped,
      currentPermission: gate.permission,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.paths).toEqual([
      join(cwd, "new.txt"),
      join(cwd, "old.txt"),
      join(cwd, "moved.txt"),
    ]);
    expect(calls[0]!.byMode).toBe(true);
    expect(asked).toHaveLength(0);
    expect(replyTo(801)?.result).toEqual({ decision: "accept" });

    // ask: 1 question.
    fake.forget();
    asked.length = 0;
    preset = "ask";
    fake.set({ turnScript: patch(802, "fc-2", changes) });
    await answer({
      permission: "ask",
      gate: (call) => gate.gate(call),
      currentPermission: gate.permission,
    });
    expect(asked).toHaveLength(1);
    expect(replyTo(802)?.result).toEqual({ decision: "accept" });

    // full on the data of the harness: declined with no question.
    fake.forget();
    asked.length = 0;
    preset = "danger-full-access";
    fake.set({
      turnScript: patch(803, "fc-3", [
        { path: join(data, "secret.txt"), kind: { type: "add" }, diff: "" },
      ]),
    });
    await answer({
      permission: "full",
      gate: (call) => gate.gate(call),
      currentPermission: gate.permission,
    });
    expect(asked).toHaveLength(0);
    expect(replyTo(803)?.result).toEqual({ decision: "decline" });

    // Unknown item: declined without a question.
    fake.forget();
    asked.length = 0;
    const unknown: CliToolCall[] = [];
    fake.set({
      turnScript: [
        {
          request: {
            id: 804,
            method: "item/fileChange/requestApproval",
            params: { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "missing", startedAtMs: 0 },
          },
          wait: true,
        },
        { complete: "completed" },
      ],
    });
    await answer({ permission: "ask", gate: stubGate(unknown) });
    expect(unknown).toHaveLength(0);
    expect(asked).toHaveLength(0);
    expect(replyTo(804)?.result).toEqual({ decision: "decline" });
  });

  it("[C37] grants nothing more", async () => {
    await open();
    const calls: CliToolCall[] = [];
    fake.set({
      turnScript: [
        {
          request: {
            id: 901,
            method: "item/permissions/requestApproval",
            params: {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              itemId: "perm-1",
              environmentId: null,
              startedAtMs: 0,
              cwd,
              reason: null,
              permissions: { network: null, fileSystem: null },
            },
          },
          wait: true,
        },
        {
          request: {
            id: 902,
            method: "mcpServer/elicitation/request",
            params: {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              serverName: "docs",
              environmentId: null,
              mode: "openai/form",
              _meta: { "openai/ui": "mcp_tool_call_approval" },
              message: "Allow the tool?",
              requestedSchema: { tool: "search" },
            },
          },
          wait: true,
        },
        {
          request: {
            id: 903,
            method: "mcpServer/elicitation/request",
            params: {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              serverName: "other",
              environmentId: null,
              mode: "form",
              _meta: null,
              message: "Fill this in",
              requestedSchema: { type: "object", properties: {} },
            },
          },
          wait: true,
        },
        {
          request: {
            id: 904,
            method: "execCommandApproval",
            params: {
              conversationId: "{{threadId}}",
              callId: "legacy-1",
              command: ["ls"],
              cwd,
              reason: null,
              parsedCmd: [],
            },
          },
          wait: true,
        },
        {
          request: {
            id: 905,
            method: "applyPatchApproval",
            params: {
              conversationId: "{{threadId}}",
              callId: "legacy-2",
              fileChanges: {},
              reason: null,
              grantRoot: null,
            },
          },
          wait: true,
        },
        { complete: "completed" },
      ],
    });
    await answer({ permission: "ask", gate: stubGate(calls, true) });
    expect(replyTo(901)?.result).toEqual({ permissions: {}, scope: "turn" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.name).toBe("docs.search");
    expect(calls[0]!.access).toBeUndefined();
    expect(replyTo(902)?.result).toEqual({ action: "accept", content: null, _meta: null });
    expect(replyTo(903)?.result).toEqual({ action: "cancel", content: null, _meta: null });
    expect(replyTo(904)?.result?.decision).toHaveProperty("denied");
    expect(replyTo(905)?.result?.decision).toHaveProperty("denied");
  });

  it("[C38] asks for the tools of a server", async () => {
    await open();
    const owner = join(bench!.root, "home", ".codex");
    mkdirSync(owner, { recursive: true });
    writeFileSync(join(owner, "config.toml"), '[mcp_servers.home]\ncommand = "x"\n');
    await bench!.service.update("codex", {
      mcpServers: [{ name: "ours", command: ["node", "server.js"] }],
    });
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer({ permission: "ask", gate: stubGate([]) });
    const asked = received("thread/start").at(-1)!.params.config?.mcp_servers;
    expect(asked?.home).toMatchObject({
      enabled: false,
      default_tools_approval_mode: "prompt",
    });
    expect(asked?.ours).toMatchObject({
      command: "node",
      args: ["server.js"],
      enabled: true,
      default_tools_approval_mode: "prompt",
    });

    fake.forget();
    await answer({ permission: "edits", gate: stubGate([]) });
    const edits = received("thread/start").at(-1)!.params.config?.mcp_servers;
    expect(edits?.home?.default_tools_approval_mode).toBeUndefined();
    expect(edits?.ours?.default_tools_approval_mode).toBe("prompt");

    // Not isolated: the settings servers get their prompt mode in every mode, and the home
    // servers only in the modes that ask the person.
    await bench!.service.update("codex", { isolated: false });
    fake.forget();
    await answer({ permission: "edits", gate: stubGate([]) });
    const localEdits = received("thread/start").at(-1)!.params.config?.mcp_servers;
    expect(localEdits?.home?.default_tools_approval_mode).toBeUndefined();
    expect(localEdits?.ours).toMatchObject({
      command: "node",
      args: ["server.js"],
      enabled: true,
      default_tools_approval_mode: "prompt",
    });

    fake.forget();
    await answer({ permission: "ask", gate: stubGate([]) });
    const localAsk = received("thread/start").at(-1)!.params.config?.mcp_servers;
    expect(localAsk?.home?.default_tools_approval_mode).toBe("prompt");
    expect(localAsk?.ours?.default_tools_approval_mode).toBe("prompt");
  });

  it("[C39] follows a narrower mode", async () => {
    await open();
    // full narrowed to ask: the next approval asks the person.
    let preset = "danger-full-access";
    const asked: Array<{ name: string; reason: string }> = [];
    const gate = realGate(() => preset, asked);
    fake.set({
      turnScript: [
        { sleep: 150 },
        commandApproval(1001, { availableDecisions: ["acceptForSession"] }),
        { complete: "completed" },
      ],
    });
    const running = answer({
      permission: "full",
      gate: (call) => gate.gate(call),
      currentPermission: gate.permission,
    });
    await until(() => received("turn/start").length === 1);
    preset = "ask";
    await running;
    expect(asked).toHaveLength(1);
    expect(asked[0]!.name).toBe("shell");
    expect(replyTo(1001)?.result).toEqual({ decision: "accept" });

    // auto narrowed to ask: the next action interrupts the turn and it goes on in the same
    // thread, read-only, once.
    fake.forget();
    fake.set({
      turns: [
        [
          {
            notify: [
              "item/started",
              {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                item: { type: "commandExecution", id: "cmd-1", command: "ls", cwd },
              },
            ],
          },
          { sleep: 500 },
          { complete: "completed" },
        ],
        [
          {
            notify: [
              "item/agentMessage/delta",
              { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "continued" },
            ],
          },
          { complete: "completed" },
        ],
      ],
    });
    const chunks = await answer({
      permission: "auto",
      gate: stubGate([]),
      currentPermission: async () => "ask",
    });
    expect(texts(chunks)).toEqual(["continued"]);
    expect(received("turn/interrupt")).toHaveLength(1);
    const starts = received("turn/start");
    expect(starts).toHaveLength(2);
    expect(starts[1]!.params.threadId).toBe(starts[0]!.params.threadId);
    expect(starts[1]!.params.approvalPolicy).toBe("untrusted");
    expect(starts[1]!.params.sandboxPolicy).toEqual({ type: "readOnly", networkAccess: false });
  });

  it("[C40] refuses when rules would skip the question", async () => {
    await open();
    const owner = join(bench!.root, "home", ".codex");
    const rules = join(owner, "rules");
    mkdirSync(rules, { recursive: true });
    const file = join(rules, "default.rules");
    writeFileSync(file, "prefix_rule(pattern = [\"ls\"], decision = \"allow\")\n");
    fake.set({ turnScript: [{ complete: "completed" }] });
    for (const mode of ["ask", "read-only"] as const) {
      fake.forget();
      const error = await failure({ permission: mode, gate: stubGate([]) });
      expect(String((error as Error)?.message)).toContain("profile of the harness");
      expect(String((error as Error)?.message)).toContain("another mode");
      expect(received("thread/start")).toHaveLength(0);
    }
    fake.forget();
    const chunks = await answer({ permission: "edits", gate: stubGate([]) });
    expect(chunks.some((chunk) => chunk.type === "usage")).toBe(true);
    expect(received("thread/start")).toHaveLength(1);

    // With no rule file, ask goes on.
    unlinkSync(file);
    fake.forget();
    await answer({ permission: "ask", gate: stubGate([]) });
    expect(received("thread/start")).toHaveLength(1);
  });

  it("[C41] asks and waits", async () => {
    await open();
    for (const mode of ["read-only", "ask", "edits", "auto", "full"] as const) {
      fake.forget();
      fake.set({
        turnScript: [
          {
            request: {
              id: 1101,
              method: "item/tool/requestUserInput",
              params: {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                itemId: "q-item",
                questions: [
                  {
                    id: "q1",
                    header: "Pick",
                    question: "Which one?",
                    isOther: true,
                    isSecret: false,
                    options: [{ label: "A", description: "first" }],
                  },
                ],
                isBlocking: true,
                autoResolutionMs: null,
              },
            },
            wait: true,
          },
          {
            notify: [
              "item/agentMessage/delta",
              { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "done" },
            ],
          },
          { complete: "completed" },
        ],
      });
      let cards = 0;
      const gate = realGate(() => "ask", [], { card: () => (cards += 1) });
      const chunks = await answer({
        permission: mode,
        gate: stubGate([]),
        askUser: gate.askUser,
      });
      expect([mode, cards]).toEqual([mode, 1]);
      expect(replyTo(1101)?.result).toEqual({ answers: { q1: { answers: ["A, mine"] } } });
      expect(texts(chunks)).toEqual(["done"]);
    }
  });

  it("[C42] asks without waiting", async () => {
    await open();
    // A question that does not wait enters the running turn by turn/steer.
    const firstAsk = deferred<Record<string, string>>();
    let firstCards = 0;
    fake.set({
      turnScript: [
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: {
                type: "agentMessage",
                id: "am-1",
                text: "",
                phase: null,
                memoryCitation: null,
                delivery: "async",
                questions: [{ title: "Pick", options: ["A", "B"] }],
                fileEnvironment: null,
              },
            },
          ],
        },
        { sleep: 400 },
        { complete: "completed" },
      ],
    });
    const running = answer({
      permission: "ask",
      gate: stubGate([]),
      askUser: (questions) => {
        firstCards += 1;
        expect(questions[0]).toMatchObject({
          question: "Pick",
          options: [{ label: "A" }, { label: "B" }],
        });
        return firstAsk.promise;
      },
    });
    await until(() => firstCards === 1);
    firstAsk.resolve({ Pick: "A" });
    await running;
    expect(firstCards).toBe(1);
    const steers = received("turn/steer");
    expect(steers).toHaveLength(1);
    expect(steers[0]!.params.threadId).toMatch(/^thread-\d+$/);
    expect(steers[0]!.params.expectedTurnId).toBe("turn-1");
    expect(steers[0]!.params.input).toEqual([{ type: "text", text: "A" }]);

    // A non-blocking requestUserInput follows the same path.
    fake.forget();
    const secondAsk = deferred<Record<string, string>>();
    let secondCards = 0;
    fake.set({
      turnScript: [
        {
          request: {
            id: 1201,
            method: "item/tool/requestUserInput",
            params: {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              itemId: "q-item",
              questions: [
                { id: "q1", header: "Pick", question: "Pick one?", isOther: true, isSecret: false, options: [{ label: "A", description: "" }] },
              ],
              isBlocking: false,
              autoResolutionMs: null,
            },
          },
          wait: true,
        },
        { sleep: 400 },
        { complete: "completed" },
      ],
    });
    const nonBlocking = answer({
      permission: "ask",
      gate: stubGate([]),
      askUser: () => {
        secondCards += 1;
        return secondAsk.promise;
      },
    });
    await until(() => secondCards === 1);
    expect(replyTo(1201)?.result).toEqual({ answers: {} });
    secondAsk.resolve({ "Pick one?": "A" });
    await nonBlocking;
    expect(secondCards).toBe(1);
    expect(received("turn/steer").at(-1)!.params.input).toEqual([{ type: "text", text: "A" }]);

    // With the turn over, the answer starts one new turn in the same thread before the answer ends.
    fake.forget();
    const thirdAsk = deferred<Record<string, string>>();
    let thirdCards = 0;
    fake.set({
      turns: [
        [
          {
            notify: [
              "item/started",
              {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                item: {
                  type: "agentMessage",
                  id: "am-2",
                  text: "",
                  phase: null,
                  memoryCitation: null,
                  delivery: "async",
                  questions: [{ title: "Pick", options: ["A"] }],
                  fileEnvironment: null,
                },
              },
            ],
          },
          { complete: "completed" },
        ],
        [
          {
            notify: [
              "item/agentMessage/delta",
              { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "after" },
            ],
          },
          { complete: "completed" },
        ],
      ],
    });
    const late = answer({
      permission: "ask",
      gate: stubGate([]),
      askUser: () => {
        thirdCards += 1;
        return thirdAsk.promise;
      },
    });
    await until(() => thirdCards === 1);
    await new Promise((resolve) => setTimeout(resolve, 150));
    thirdAsk.resolve({ Pick: "A" });
    const lateChunks = await late;
    expect(thirdCards).toBe(1);
    const starts = received("turn/start");
    expect(starts).toHaveLength(2);
    expect(starts[1]!.params.threadId).toBe(starts[0]!.params.threadId);
    expect(starts[1]!.params.input).toEqual([{ type: "text", text: "A" }]);
    expect(texts(lateChunks)).toEqual(["after"]);

    // A refused turn/steer does not drop the answer: a new turn in the same thread carries it.
    // The old turn's late completion arrives before the slow new turn answers and is ignored,
    // whether the old turn completed, failed or was interrupted.
    for (const late of ["completed", "failed", "interrupted"] as const) {
      fake.forget();
      fake.set({
        turnSteerError: { code: -32600, message: "turn is not running" },
        turns: [
          [
            {
              notify: [
                "item/started",
                {
                  threadId: "{{threadId}}",
                  turnId: "{{turnId}}",
                  item: {
                    type: "agentMessage",
                    id: `am-refused-${late}`,
                    text: "",
                    phase: null,
                    memoryCitation: null,
                    delivery: "async",
                    questions: [{ title: "Pick", options: ["A"] }],
                    fileEnvironment: null,
                  },
                },
              ],
            },
            { sleep: 100 },
            {
              complete: late,
              ...(late === "failed" ? { error: { message: "old turn failed" } } : {}),
            },
          ],
          [
            { sleep: 300 },
            {
              notify: [
                "item/agentMessage/delta",
                { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "again" },
              ],
            },
            { complete: "completed" },
          ],
        ],
      });
      const refused = await answer({
        permission: "ask",
        gate: stubGate([]),
        askUser: async () => ({ Pick: "A" }),
      });
      expect(received("turn/steer")).toHaveLength(1);
      const refusedStarts = received("turn/start");
      expect(refusedStarts).toHaveLength(2);
      expect(refusedStarts[1]!.params.threadId).toBe(refusedStarts[0]!.params.threadId);
      expect(refusedStarts[1]!.params.input).toEqual([{ type: "text", text: "A" }]);
      expect(texts(refused)).toEqual(["again"]);
    }

    // A refused steer while a mode-change restart is pending is queued for the continuation; the
    // interrupted completion of the steered turn must still start it, and the answer reaches it.
    fake.forget();
    fake.set({
      turnSteerError: { code: -32600, message: "turn is not running", turnId: "turn-1" },
      interruptDelay: 80,
      turns: [
        [
          {
            notify: [
              "item/started",
              {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                item: { type: "commandExecution", id: "cmd-narrow", command: "ls", cwd },
              },
            ],
          },
          {
            notify: [
              "item/started",
              {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                item: {
                  type: "agentMessage",
                  id: "am-narrow",
                  text: "",
                  phase: null,
                  memoryCitation: null,
                  delivery: "async",
                  questions: [{ title: "Pick", options: ["A"] }],
                  fileEnvironment: null,
                },
              },
            ],
          },
          { hang: true },
        ],
        [
          { sleep: 120 },
          {
            notify: [
              "item/agentMessage/delta",
              { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "after" },
            ],
          },
          { complete: "completed" },
        ],
      ],
    });
    const narrowingAsk = deferred<Record<string, string>>();
    let narrowingCards = 0;
    const controller = new AbortController();
    const narrowed = collect(
      new CodexDriver().turn(
        await request({
          permission: "auto",
          gate: stubGate([]),
          signal: controller.signal,
          currentPermission: async () => "ask",
          askUser: () => {
            narrowingCards += 1;
            return narrowingAsk.promise;
          },
        })
      )
    ).catch((error: unknown) => error);
    let narrowedResult: CliChunk[] | unknown;
    try {
      await until(() => narrowingCards === 1 && received("turn/interrupt").length === 1);
      narrowingAsk.resolve({ Pick: "A" });
      await until(() => received("turn/start").length === 2, 3000);
      narrowedResult = await narrowed;
    } finally {
      controller.abort("the test is over");
      await narrowed;
    }
    expect(narrowedResult).toEqual(expect.any(Array));
    expect(texts(narrowedResult as CliChunk[])).toEqual(["after"]);
    const narrowedStarts = received("turn/start");
    expect(narrowedStarts).toHaveLength(2);
    expect(narrowedStarts[1]!.params.threadId).toBe(narrowedStarts[0]!.params.threadId);
    expect(narrowedStarts[1]!.params.approvalPolicy).toBe("untrusted");
    expect(narrowedStarts[1]!.params.sandboxPolicy).toMatchObject({ type: "readOnly" });
    const narrowedSteers = received("turn/steer");
    expect(narrowedSteers).toHaveLength(2);
    expect(narrowedSteers[0]!.params.expectedTurnId).toBe("turn-1");
    expect(narrowedSteers[1]!.params.expectedTurnId).toBe("turn-2");
    expect(narrowedSteers[1]!.params.input).toEqual([{ type: "text", text: "A" }]);
  });

  it("[C43] nobody can answer", async () => {
    await open();
    // Blocking question: the reply carries the advice.
    fake.set({
      turnScript: [
        {
          request: {
            id: 1301,
            method: "item/tool/requestUserInput",
            params: {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              itemId: "q-item",
              questions: [
                { id: "q1", header: "Pick", question: "Which one?", isOther: true, isSecret: false, options: [{ label: "A", description: "" }] },
              ],
              isBlocking: true,
              autoResolutionMs: null,
            },
          },
          wait: true,
        },
        { complete: "completed" },
      ],
    });
    await answer({ permission: "ask", gate: stubGate([]) });
    const advice = replyTo(1301)?.result?.answers?.q1?.answers?.[0] as string;
    expect(advice).toMatch(/best judgment/i);

    // Asynchronous question: the advice goes to the running turn.
    fake.forget();
    fake.set({
      turnScript: [
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: {
                type: "agentMessage",
                id: "am-advice",
                text: "",
                phase: null,
                memoryCitation: null,
                delivery: "async",
                questions: [{ title: "Pick", options: ["A"] }],
                fileEnvironment: null,
              },
            },
          ],
        },
        { sleep: 250 },
        { complete: "completed" },
      ],
    });
    await answer({ permission: "ask", gate: stubGate([]) });
    const steers = received("turn/steer");
    expect(steers).toHaveLength(1);
    expect(steers[0]!.params.input[0].text).toMatch(/best judgment/i);
  });

  it("[C44] shows the activity", async () => {
    await open();
    fake.set({
      turnScript: [
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: { type: "commandExecution", id: "c-1", command: "echo SECRET", cwd },
            },
          ],
        },
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: {
                type: "fileChange",
                id: "f-1",
                changes: [{ path: join(cwd, "src", "a.ts"), kind: { type: "add" }, diff: "" }],
                status: "inProgress",
              },
            },
          ],
        },
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: { type: "mcpToolCall", id: "m-1", server: "docs", tool: "search", status: "inProgress" },
            },
          ],
        },
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: { type: "webSearch", id: "w-1", query: "SECRET QUERY" },
            },
          ],
        },
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: { type: "collabAgentToolCall", id: "a-1", tool: "spawnAgent", status: "inProgress" },
            },
          ],
        },
        {
          notify: [
            "turn/plan/updated",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              explanation: null,
              plan: [{ step: "Do it", status: "inProgress" }],
            },
          ],
        },
        { complete: "completed" },
      ],
    });
    const chunks = await answer({ permission: "ask", gate: stubGate([]) });
    const lines = reasoning(chunks);
    expect(lines).toContain("[tool] shell\n");
    expect(lines).toContain("[tool] edit src/a.ts\n");
    expect(lines).toContain("[tool] docs.search\n");
    expect(lines).toContain("[tool] web search\n");
    expect(lines).toContain("[task] spawnAgent\n");
    expect(lines).toContain("[plan] inProgress: Do it\n");
    expect(lines.join("")).not.toContain("SECRET");

    // 25 actions give 20 lines and the omission marker.
    fake.forget();
    fake.set({
      turnScript: [
        ...Array.from({ length: 25 }, (_, index) => ({
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: { type: "commandExecution", id: `c-${index}`, command: "ls", cwd },
            },
          ] as [string, Record<string, unknown>],
        })),
        { complete: "completed" as const },
      ],
    });
    const capped = reasoning(await answer({ permission: "ask", gate: stubGate([]) }));
    expect(capped.filter((line) => line === "[tool] shell\n")).toHaveLength(20);
    expect(capped).toHaveLength(21);
    expect(capped.at(-1)).toContain("more tool calls omitted");

    // A path of 300 characters is cut at 160 for the line.
    fake.forget();
    const longPath = join(cwd, "dir", `${"a".repeat(300)}.ts`);
    fake.set({
      turnScript: [
        {
          notify: [
            "item/started",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              item: {
                type: "fileChange",
                id: "f-long",
                changes: [{ path: longPath, kind: { type: "add" }, diff: "" }],
                status: "inProgress",
              },
            },
          ],
        },
        { complete: "completed" },
      ],
    });
    const [long] = reasoning(await answer({ permission: "ask", gate: stubGate([]) }));
    expect(long!.endsWith("\n")).toBe(true);
    const body = long!.slice(0, -1);
    expect(body.length).toBe(160);
    expect(body.endsWith("…")).toBe(true);
  });

  it("[C39b] narrows Auto-approve to Accept edits in the same thread", async () => {
    await open();
    fake.set({
      turns: [
        [
          {
            notify: [
              "item/started",
              {
                threadId: "{{threadId}}",
                turnId: "{{turnId}}",
                item: { type: "commandExecution", id: "cmd-1", command: "ls", cwd },
              },
            ],
          },
          { sleep: 500 },
          { complete: "completed" },
        ],
        [
          {
            notify: [
              "item/agentMessage/delta",
              { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "continued" },
            ],
          },
          { complete: "completed" },
        ],
      ],
    });
    const chunks = await answer({
      permission: "auto",
      gate: stubGate([]),
      currentPermission: async () => "edits",
    });
    expect(texts(chunks)).toEqual(["continued"]);
    expect(received("turn/interrupt")).toHaveLength(1);
    const starts = received("turn/start");
    expect(starts).toHaveLength(2);
    expect(starts[1]!.params.threadId).toBe(starts[0]!.params.threadId);
    expect(starts[1]!.params.approvalPolicy).toBe("on-request");
    expect(starts[1]!.params.permissions).toBe("harness");
    expect(starts[1]!.params.sandboxPolicy).toBeUndefined();
    const config = received("thread/start").at(-1)!.params.config;
    expect(config.permissions["harness"]).toBeDefined();
    expect(config.permissions["harness-auto"]).toBeDefined();
  });

  it("[C39c] follows the mode the gate reports for a child session", async () => {
    await open();
    execFileSync("git", ["init", "-q", cwd]);
    const data = join(cwd, "data");
    mkdirSync(data, { recursive: true });
    const asked: Array<{ name: string; reason: string }> = [];
    // The parent is on Auto-approve; the permission owner answers the narrower mode of its child.
    const parent = "auto";
    const gate = createCliGate({
      sessionId: "child",
      cwd,
      core,
      lookup: (name) =>
        ({
          "harness-permissions": fakePermissions(() => "workspace-write"),
          "harness-sandbox-policy": {
            resolve: ({ workspaceRoot }: { workspaceRoot: string }) => ({
              mode: DEFAULT_PERMISSION_PRESETS["workspace-write"]!.sandbox,
              workspaceRoot,
              protectedRoots: [data],
              persistenceRoot: data,
            }),
          },
          "harness-approval-broker": {
            request: async ({ call, reason }: { call: { name: string }; reason: string }) => {
              asked.push({ name: call.name, reason });
              return true;
            },
          },
        })[name],
    });
    const mode = await gate.permission();
    expect([parent, mode]).toEqual(["auto", "edits"]);
    fake.set({ turnScript: [{ complete: "completed" }] });
    await answer({
      permission: mode,
      gate: (call) => gate.gate(call),
      currentPermission: gate.permission,
    });
    const start = received("thread/start").at(-1)!.params;
    expect(start.permissions).toBe("harness");
    expect(start.approvalPolicy).toBe("on-request");
    const verdict = await gate.gate({
      id: "w",
      name: "Write",
      input: {},
      access: "write",
      paths: [join(cwd, ".git", "config")],
      byMode: true,
    });
    expect(verdict.allowed).toBe(true);
    expect(asked).toHaveLength(1);
  });

  it("[C39d] sends a subagent approval to the gate under the narrower mode", async () => {
    await open();
    execFileSync("git", ["init", "-q", cwd]);
    const asked: Array<{ name: string; reason: string }> = [];
    const gate = realGate(() => "workspace-write", asked);
    fake.set({
      turnScript: [
        {
          notify: [
            "item/started",
            {
              threadId: "sub-thread",
              turnId: "sub-turn",
              item: {
                type: "fileChange",
                id: "fc-sub",
                changes: [
                  { path: join(cwd, ".git", "config"), kind: { type: "add" }, diff: "" },
                ],
                status: "inProgress",
              },
            },
          ],
        },
        {
          request: {
            id: 1501,
            method: "item/fileChange/requestApproval",
            params: {
              threadId: "sub-thread",
              turnId: "sub-turn",
              itemId: "fc-sub",
              startedAtMs: 0,
            },
          },
          wait: true,
        },
        { complete: "completed" },
      ],
    });
    await answer({
      permission: "auto",
      gate: (call) => gate.gate(call),
      currentPermission: gate.permission,
    });
    expect(replyTo(1501)?.result).toEqual({ decision: "accept" });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.reason).toContain("Write while the sandbox mode is");
  });

  it("[C45] keeps a subagent apart", async () => {
    await open();
    const calls: CliToolCall[] = [];
    fake.set({
      turnScript: [
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "sub-thread", turnId: "sub-turn", itemId: "s", delta: "LEAK-TEXT" },
          ],
        },
        {
          notify: [
            "thread/tokenUsage/updated",
            {
              threadId: "sub-thread",
              turnId: "sub-turn",
              tokenUsage: { total: TOKENS(9999, 0, 9999), last: TOKENS(9999, 0, 9999) },
            },
          ],
        },
        {
          request: {
            id: 1401,
            method: "item/commandExecution/requestApproval",
            params: {
              kind: "command",
              threadId: "sub-thread",
              turnId: "sub-turn",
              itemId: "sub-cmd",
              startedAtMs: 0,
              approvalId: null,
              environmentId: null,
              command: "touch x",
              cwd,
            },
          },
          wait: true,
        },
        {
          notify: [
            "item/agentMessage/delta",
            { threadId: "{{threadId}}", turnId: "{{turnId}}", itemId: "a", delta: "MINE" },
          ],
        },
        {
          notify: [
            "thread/tokenUsage/updated",
            {
              threadId: "{{threadId}}",
              turnId: "{{turnId}}",
              tokenUsage: { total: TOKENS(100, 40, 10), last: TOKENS(100, 40, 10) },
            },
          ],
        },
        { complete: "completed" },
      ],
    });
    const chunks = await answer({ permission: "ask", gate: stubGate(calls, true) });
    expect(texts(chunks)).toEqual(["MINE"]);
    expect(usageOf(chunks)).toEqual([
      { type: "usage", inputTokens: 60, outputTokens: 10, cacheReadTokens: 40, cacheWriteTokens: 0 },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.input).toMatchObject({ command: "touch x" });
    expect(replyTo(1401)?.result).toEqual({ decision: "accept" });
  });
});
