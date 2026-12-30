import { afterAll, beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "../../../../../src/backend/core/llm/public";
import { claudeToolCall, READ_TOOLS } from "../../../src/cli/backend/claude/tool-calls";
import { REVIEW_DENIED_TEXT, reviewVerdict } from "../../../../../src/backend/core/task/reviewGuard";
import { createCliGate } from "../../../src/cli/backend/CliGate";
import { cliPermission } from "../../../src/cli/backend/permission";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import { fakePermissions } from "./support";

/** The presets whose conversation the program does not run by itself. */
const CONFINED = ["read-only", "ask", "workspace-write", "auto"] as const;
const sandboxOf = (preset: string) => DEFAULT_PERMISSION_PRESETS[preset].sandbox;

describe("the gate of a CLI", () => {
  let root: string;
  let cwd: string;
  let outside: string;
  let data: string;
  let home: string;
  let preset: string;
  let chosen: boolean;
  let answer: () => Promise<boolean | { approved: boolean }>;
  let asked: Array<{ name: string; reason: string }>;
  let services: Record<string, unknown>;

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-cli-gate-")));
    cwd = join(root, "workspace");
    outside = join(root, "outside");
    data = join(cwd, "data");
    home = join(root, "home");
    for (const folder of [cwd, outside, data, home]) mkdirSync(folder, { recursive: true });
    writeFileSync(join(outside, "file"), "");
    symlinkSync(outside, join(cwd, "to-outside"));
    symlinkSync(join(outside, "file"), join(cwd, "file-outside"));
    symlinkSync(join(outside, "not-yet"), join(cwd, "dangling-outside"));
    symlinkSync(join(data, "not-yet"), join(cwd, "dangling-data"));
    symlinkSync(data, join(cwd, "to-data"));
    // The `..` leaves the folder `to-inner` leads to, so this lands in the data.
    mkdirSync(join(data, "inner"));
    symlinkSync(join(data, "inner"), join(cwd, "to-inner"));
    symlinkSync("to-inner/../not-yet", join(cwd, "climbing-data"));
    symlinkSync(join(cwd, "loop"), join(cwd, "loop"));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  beforeEach(() => {
    preset = "workspace-write";
    chosen = true;
    asked = [];
    answer = async () => true;
    services = {
      "harness-permissions": fakePermissions(
        () => preset,
        () => chosen
      ),
      "harness-sandbox-policy": {
        resolve: ({ workspaceRoot }: { workspaceRoot: string }) => ({
          mode: sandboxOf(preset),
          workspaceRoot,
          protectedRoots: [data, home],
          persistenceRoot: data,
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

  const guard = (rules: typeof core = core) =>
    createCliGate({ sessionId: "s-1", cwd, core: rules, lookup: (name) => services[name] });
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
    // Whatever reaches the gate goes to the person: with "ask" every write, with the two modes in
    // which the program accepts by itself what the program still asks.
    for (preset of ["ask", "workspace-write", "auto"]) {
      for (const tool of ["Write", "Edit", "MultiEdit", "NotebookEdit"]) {
        for (const path of [join(cwd, "new", "file"), join(outside, "file")]) {
          expect([preset, tool, path, await did(() => write(path, tool))]).toEqual([preset, tool, path, "ask"]);
        }
      }
      expect(asked.at(-1)!.reason).toBe(
        `Write while the sandbox mode is "workspace-write": "${join(outside, "file")}"`
      );
      for (const link of ["to-outside/file", "to-outside/new", "file-outside", "dangling-outside"]) {
        expect([link, await did(() => write(join(cwd, link)))]).toEqual([link, "ask"]);
        // The person reads where the file really goes first, then the link.
        const real = { "to-outside/file": "file", "to-outside/new": "new", "file-outside": "file" }[link];
        expect(asked.at(-1)!.reason).toBe(
          `Write while the sandbox mode is "workspace-write": "${join(outside, real ?? "not-yet")}", through the link in "${join(cwd, link)}"`
        );
      }
      // A name cannot reorder or hide the text of the question.
      expect(await did(() => write(join(outside, "a\u202eb\u2028")))).toBe("ask");
      expect(asked.at(-1)!.reason).toContain('a\\u202eb\\u2028"');
      // The link leads elsewhere when the person answers.
      const moving = join(cwd, "moving");
      symlinkSync(join(outside, "shown"), moving);
      answer = async () => {
        rmSync(moving);
        symlinkSync(join(outside, "other"), moving);
        return true;
      };
      expect(await write(moving)).toMatchObject({ allowed: false, message: expect.stringContaining("no longer leads") });
      rmSync(moving);
      answer = async () => true;
    }
    // A path that may land elsewhere than it reads is not asked about: the program gives another.
    for (preset of ["ask", "workspace-write", "danger-full-access"]) {
      for (const path of ["file", "~/file", `${cwd}/to-outside/../file`, ""]) {
        expect([preset, path, await did(() => write(path))]).toEqual([preset, path, "deny"]);
      }
      expect(await did(() => run("Write"))).toBe("deny");
    }
  });

  it("C22 asks for a write outside the workspace: the mode of each preset", () => {
    const of = (name: string, selected = true, humanWidening = true) =>
      cliPermission(DEFAULT_PERMISSION_PRESETS[name], selected, humanWidening);
    expect(Object.keys(DEFAULT_PERMISSION_PRESETS).map((name) => [name, of(name)])).toEqual([
      ["read-only", "read-only"],
      ["ask", "ask"],
      ["workspace-write", "edits"],
      ["auto", "auto"],
      ["danger-full-access", "full"],
    ]);
    // A default of the deployment nobody chose never skips a question; the web one keeps its edits.
    expect(of("danger-full-access", false)).toBe("ask");
    expect(of("workspace-write", false)).toBe("edits");
    expect(of("workspace-write", false, false)).toBe("ask");
    expect(of("read-only", false, false)).toBe("read-only");
    // A preset of a deployment that is none of the five takes the narrowest mode that fits it.
    expect(cliPermission({ sandbox: "danger-full-access", approval: "ask" }, true, true)).toBe("ask");
    expect(cliPermission({ sandbox: "workspace-write", approval: "never" }, true, true)).toBe("ask");
    // An auto-like default of the deployment nobody chose keeps the fall-through of the harness
    // tools on the web: confined, asking for approval, allowing everything, it runs the program in
    // "auto" (REVIEW-K note 3).
    expect(cliPermission({ sandbox: "workspace-write", approval: "ask", allow: "all" }, false, true)).toBe("auto");
  });

  it("C23 asks for every command", async () => {
    for (preset of CONFINED) {
      for (const tool of ["Bash", "PowerShell", "Monitor"]) {
        expect([preset, await did(() => run(tool, { command: "ls" }))]).toEqual([preset, "ask"]);
        expect(asked.at(-1)!.reason).toBe(
          `Run a command without isolation while the sandbox mode is "${sandboxOf(preset)}": ls`
        );
      }
    }
    preset = "danger-full-access";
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
      services[name] = {
        apply: fail,
        effective: fail,
        request: fail,
        resolve: () => {
          throw new Error("no policy");
        },
      };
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
    for (preset of CONFINED) {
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
    for (preset of [...CONFINED, "danger-full-access"]) {
      for (const path of ["data/file", "to-data/file", "dangling-data", "climbing-data"]) {
        const target = join(cwd, path);
        expect([preset, path, await did(() => write(target))]).toEqual([preset, path, "deny"]);
        const call = claudeToolCall("Write", { file_path: target }, "t-1");
        expect(await guard().forbids(call)).toContain("is data of the harness");
      }
    }
    for (preset of [...CONFINED, "danger-full-access"]) {
      expect([preset, await did(() => write(join(cwd, "loop")))]).toEqual([preset, "deny"]);
    }
    // A path that may land elsewhere than it reads is refused before the rules of the program.
    const climbing = claudeToolCall("Write", { file_path: `${cwd}/to-outside/../file` }, "t-1");
    expect(await guard().forbids(climbing)).toContain("absolute file path");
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

  it("C26 keeps the home of the harness from the confined modes only", async () => {
    const target = join(home, "skills", "x.md");
    const call = claudeToolCall("Write", { file_path: target }, "t-1");
    for (preset of CONFINED) {
      expect([preset, await did(() => write(target))]).toEqual([preset, "deny"]);
      expect(await guard().forbids(call)).toContain("is data of the harness");
    }
    preset = "danger-full-access";
    expect(await did(() => write(target))).toBe("allow");
    expect(await guard().forbids(call)).toBeUndefined();
    // The home may be the persistence root itself: then no mode writes it.
    services["harness-sandbox-policy"] = {
      resolve: () => ({
        mode: "danger-full-access",
        workspaceRoot: cwd,
        protectedRoots: [home],
        persistenceRoot: home,
      }),
    };
    expect(await did(() => write(target))).toBe("deny");
    expect(await guard().forbids(call)).toContain("is data of the harness");
  });

  it("C68 asks for every write in read-only", async () => {
    preset = "read-only";
    expect(await did(() => write(join(cwd, "file")))).toBe("ask");
    expect(asked.at(-1)!.reason).toBe(
      `Write while the sandbox mode is "read-only": "${join(cwd, "file")}"`
    );
  });

  it("C70 full access never asks", async () => {
    preset = "danger-full-access";
    for (const call of [
      () => write(join(outside, "file")),
      () => write(join(cwd, ".claude", "settings.json")),
      () => run("Bash", { command: "ls" }),
      () => run("SomethingNew"),
    ]) {
      expect(await did(call)).toBe("allow");
    }
    // Except for the data of the harness, which is refused without a question.
    expect(await did(() => write(join(data, "file")))).toBe("deny");
  });

  it("a review runs a command of its list, refuses the others and asks nobody", async () => {
    const flow = {
      readsOnly: async () => true,
      reviewDenial: (name: string, args: Record<string, unknown>) => {
        const verdict = reviewVerdict(name, args);
        return verdict === "allow" ? undefined : verdict.deny;
      },
    };
    services["harness-task-flow"] = flow;
    preset = "read-only";
    const before = asked.length;
    const command = (text: string) => run("Bash", { command: text });
    for (const text of ["git diff abc -- src/a.ts", "ls src"]) {
      expect([text, await did(() => command(text))]).toEqual([text, "allow"]);
    }
    const refused = [
      "git diff --outp''ut=x",
      "git diff $X",
      'git diff "a"',
      "npm test",
      "git diff; rm x",
    ];
    for (const text of refused) {
      expect([text, await did(() => command(text))]).toEqual([text, "deny"]);
    }
    expect(await did(() => write(join(cwd, "file")))).toBe("deny");
    expect(await did(() => run("mcp__other__tool"))).toBe("deny");
    const denied = await command("npm test");
    expect(denied).toMatchObject({ allowed: false, message: REVIEW_DENIED_TEXT });
    expect(asked.length).toBe(before);

    // A flow that throws refuses, and asks nobody.
    services["harness-task-flow"] = {
      readsOnly: () => Promise.reject(new Error("no read")),
      reviewDenial: flow.reviewDenial,
    };
    expect(await did(() => command("ls src"))).toBe("deny");
    expect(asked.length).toBe(before);

    // With no flow nothing changes.
    delete services["harness-task-flow"];
    preset = "workspace-write";
    expect(await did(() => command("npm test"))).toBe("ask");
  });

  it("C70 full access never asks: narrowed while a write is being checked", async () => {
    preset = "danger-full-access";
    const narrowing = {
      ...core,
      isSandboxData: async (...args: Parameters<typeof core.isSandboxData>) => {
        preset = "ask";
        return core.isSandboxData(...args);
      },
    };
    const call = claudeToolCall("Write", { file_path: join(outside, "file") }, "t-1");
    expect(await did(() => guard(narrowing).gate(call))).toBe("ask");
  });
});
