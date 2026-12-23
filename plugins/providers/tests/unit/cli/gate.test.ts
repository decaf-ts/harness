import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "../../../../../src/backend/core/llm/public";
import { claudeToolCall, READ_TOOLS } from "../../../src/cli/backend/claude/tool-calls";
import { createCliGate } from "../../../src/cli/backend/CliGate";

const CONFINED = ["read-only", "workspace-write"] as const;

describe("the gate of a CLI", () => {
  let root: string;
  let cwd: string;
  let outside: string;
  let data: string;
  let mode: string;
  let answer: () => Promise<boolean | { approved: boolean }>;
  let asked: Array<{ name: string; reason: string }>;
  let services: Record<string, unknown>;

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-cli-gate-")));
    cwd = join(root, "workspace");
    outside = join(root, "outside");
    data = join(cwd, "data");
    for (const folder of [cwd, outside, data]) mkdirSync(folder, { recursive: true });
    writeFileSync(join(outside, "file"), "");
    symlinkSync(outside, join(cwd, "to-outside"));
    symlinkSync(join(outside, "file"), join(cwd, "file-outside"));
    symlinkSync(join(outside, "not-yet"), join(cwd, "dangling-outside"));
    symlinkSync(join(data, "not-yet"), join(cwd, "dangling-data"));
    symlinkSync(data, join(cwd, "to-data"));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  beforeEach(() => {
    mode = "workspace-write";
    asked = [];
    answer = async () => true;
    services = {
      "harness-permissions": { apply: async () => "edits" },
      "harness-sandbox-policy": {
        resolve: ({ workspaceRoot }: { workspaceRoot: string }) => ({
          mode,
          workspaceRoot,
          protectedRoots: [data],
        }),
      },
      "harness-approval-broker": {
        request: ({ call, reason }: { call: { name: string }; reason: string }) => {
          asked.push({ name: call.name, reason });
          return answer();
        },
      },
    };
  });

  const guard = () => createCliGate({ sessionId: "s-1", cwd, core, lookup: (name) => services[name] });
  const run = (name: string, input: Record<string, unknown> = {}, signal?: AbortSignal) =>
    guard().gate(claudeToolCall(name, input, "t-1", signal));
  const write = (path: string, tool = "Write") =>
    run(tool, { [tool === "NotebookEdit" ? "notebook_path" : "file_path"]: path });
  /** What the gate did: `allow`, `ask` when a person was asked, or `deny` without asking. */
  const did = async (decision: () => Promise<{ allowed: boolean }>) => {
    const before = asked.length;
    const { allowed } = await decision();
    if (asked.length > before) return "ask";
    return allowed ? "allow" : "deny";
  };

  it("C22 asks for a write outside the workspace", async () => {
    for (const tool of ["Write", "Edit", "MultiEdit", "NotebookEdit"]) {
      expect([tool, await did(() => write(join(cwd, "new", "file"), tool))]).toEqual([tool, "allow"]);
      expect([tool, await did(() => write(join(outside, "file"), tool))]).toEqual([tool, "ask"]);
    }
    expect(asked.at(-1)!.reason).toBe(`Write outside the session workspace: ${join(outside, "file")}`);
    for (const link of ["to-outside/file", "to-outside/new", "file-outside", "dangling-outside"]) {
      expect([link, await did(() => write(join(cwd, link)))]).toEqual([link, "ask"]);
    }
    // A path that may land elsewhere than it reads is not asked about: the program gives another.
    for (const path of ["file", "~/file", `${cwd}/to-outside/../file`, ""]) {
      expect([path, await did(() => write(path))]).toEqual([path, "deny"]);
    }
    expect(await did(() => run("Write"))).toBe("deny");
    // What configures the program is asked about also inside the workspace.
    for (const path of [".claude/settings.json", ".mcp.json", "sub/.claude/hooks.json"]) {
      expect([path, await did(() => write(join(cwd, path)))]).toEqual([path, "ask"]);
    }
  });

  it("C23 asks for every command", async () => {
    for (mode of CONFINED) {
      for (const tool of ["Bash", "PowerShell", "Monitor"]) {
        expect(await did(() => run(tool, { command: "ls" }))).toBe("ask");
        expect(asked.at(-1)!.reason).toBe(
          `Run a command without isolation while the sandbox mode is "${mode}": ls`
        );
      }
    }
    mode = "danger-full-access";
    expect(await did(() => run("Bash", { command: "ls" }))).toBe("allow");
  });

  it("C24 denies when nobody can answer", async () => {
    const bash = () => run("Bash", { command: "ls" });
    for (const refused of [
      async () => false,
      async () => ({ approved: false }),
      // The broker rejects a request nobody answered in its time.
      () => Promise.reject(new Error("Approval request timed out")),
    ]) {
      answer = refused;
      expect((await bash()).allowed).toBe(false);
    }
    answer = async () => true;
    const fail = () => Promise.reject(new Error("no answer"));
    for (const name of ["harness-permissions", "harness-sandbox-policy", "harness-approval-broker"]) {
      const kept = services[name];
      services[name] = { apply: fail, request: fail, resolve: () => fail().then() };
      if (name === "harness-sandbox-policy") {
        services[name] = {
          resolve: () => {
            throw new Error("no policy");
          },
        };
      }
      for (const call of [bash, () => write(join(cwd, "file"))]) {
        if (name === "harness-approval-broker" && call !== bash) continue;
        expect([name, (await call()).allowed]).toEqual([name, false]);
      }
      delete services[name];
      expect([name, (await bash()).allowed]).toEqual([name, false]);
      services[name] = kept;
    }
    // Stopped while a person was being asked.
    const stop = new AbortController();
    answer = () => new Promise(() => undefined);
    const waiting = run("Bash", { command: "ls" }, stop.signal);
    stop.abort();
    expect((await waiting).allowed).toBe(false);
  });

  it("C25 asks for a tool that is not known to only read", async () => {
    for (mode of CONFINED) {
      for (const tool of ["mcp__x__y", "Agent", "Skill", "SomethingNew"]) {
        expect([tool, await did(() => run(tool))]).toEqual([tool, "ask"]);
      }
      for (const tool of READ_TOOLS) {
        expect([tool, await did(() => run(tool, { file_path: join(outside, "file") }))]).toEqual([
          tool,
          "allow",
        ]);
      }
    }
  });

  it("C26 never writes the data of the harness", async () => {
    for (mode of CONFINED) {
      for (const path of ["data/file", "to-data/file", "dangling-data"]) {
        const target = join(cwd, path);
        expect([path, await did(() => write(target))]).toEqual([path, "deny"]);
        const call = claudeToolCall("Write", { file_path: target }, "t-1");
        expect(await guard().forbids(call)).toContain("is data of the harness");
      }
    }
    // The rule of the tools of the harness, which this change moved into `isSandboxData`.
    await expect(
      core.assertSandboxWrite(
        { resolve: () => ({ mode: "workspace-write", workspaceRoot: cwd, protectedRoots: [data] }) },
        { workspaceRoot: cwd },
        [{ path: join(data, "file"), subject: "it" }]
      )
    ).rejects.toThrow(/data of the server/);
    expect(await guard().forbids(claudeToolCall("Write", { file_path: join(cwd, "a") }, "t"))).toBeUndefined();
    expect(await guard().forbids(claudeToolCall("Bash", { command: "ls" }, "t"))).toBeUndefined();
  });

  it("C68 asks for every write in read-only", async () => {
    mode = "read-only";
    expect(await did(() => write(join(cwd, "file")))).toBe("ask");
    expect(asked.at(-1)!.reason).toBe(
      `Write while the sandbox mode is "read-only": ${join(cwd, "file")}`
    );
  });

  it("C70 full access never asks", async () => {
    mode = "danger-full-access";
    for (const call of [
      () => write(join(outside, "file")),
      () => write(join(data, "file")),
      () => run("Bash", { command: "ls" }),
      () => run("SomethingNew"),
    ]) {
      expect(await did(call)).toBe("allow");
    }
  });
});
