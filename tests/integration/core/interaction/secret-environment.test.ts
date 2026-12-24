/**
 * The commands of a session get its secret answers as environment variables, and none of them
 * shows a value. Real processes, real pseudo-terminal, and the real sandbox runner when it is there.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BwrapSandboxProvider } from "../../../../plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import type { TerminalStreamEvent } from "../../../../plugins/terminal/src/shared/live";
import { HarnessError } from "../../../../src/shared/errors";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionSecretService } from "../../../../src/backend/core/interaction/SessionSecretService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { PersistentBashTool } from "../../../../src/backend/core/tools/builtin/bash.tool";
import { HarnessJobService } from "../../../../src/backend/core/tools/builtin/job.service";
import { JobCreateTool, JobOutputTool } from "../../../../src/backend/core/tools/builtin/job.tool";
import { HarnessPtyService } from "../../../../src/backend/core/tools/builtin/pty.service";
import { PtyTool } from "../../../../src/backend/core/tools/builtin/pty.tool";
import { ShellTool } from "../../../../src/backend/core/tools/builtin/shell.tool";
import { FsEditTool, FsReadTool, FsWriteTool } from "../../../../src/backend/core/tools/builtin/fs.tool";
import { PatchTool } from "../../../../src/backend/core/tools/builtin/patch.tool";
import { StrReplaceTool } from "../../../../src/backend/core/tools/builtin/str-replace.tool";
import { ShellService } from "../../../../src/backend/core/tools/shell.service";
import { waitFor } from "../../../unit/core/tools/support";
import { resetInjectableInstance } from "../../../unit/plugins/terminal/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 40_000, hookTimeout: 40_000 });

const VALUE = "fake-pässword-4242";
const NAME = "HARNESS_SECRET_1";
/** Prints the variable in two pieces, cut inside the value and inside a character of it. */
const SPLIT = `const b=Buffer.from(process.env.${NAME}??"none");process.stdout.write(b.subarray(0,7));setTimeout(()=>process.stdout.write(b.subarray(7)),200)`;

describe.skipIf(process.platform === "win32")("secret answers in the commands of a session", () => {
  let root: string;
  let bus: EventBus;
  let sessions: SessionLogService;
  let secrets: SessionSecretService;
  let registry: ToolRegistry;
  let jobs: HarnessJobService;
  let pty: HarnessPtyService;
  let session: string;
  let calls = 0;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-secret-env-"));
    bus = new EventBus();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: `secret-env-${randomUUID()}` });
    secrets = new SessionSecretService();
    secrets.forget();
    registry = new ToolRegistry();
    registry.configure({ guardMode: "auto", workspaceRoot: root });
    jobs = new HarnessJobService();
    pty = new HarnessPtyService();
    session = (await sessions.createSession({ title: "secrets" })).sessionId;
  });

  afterEach(async () => {
    await jobs.dispose();
    await pty.dispose();
    await rm(root, { recursive: true, force: true });
  });

  const answer = (value: string, id = session) =>
    secrets.capture(id, [{ question: "Password?", secret: true }], [{ selected: [], custom: value }]);

  const run = async (name: string, args: Record<string, unknown>, id = session) =>
    (await registry.execute(id, [{ id: `call-${++calls}`, name, args }]))[0];

  it("shell: gives it to its session only, and hides it also when a chunk cuts it", async () => {
    const dispose = registry.register(new ShellTool({ workspaceRoot: root, allowedCommands: ["node"] }));
    try {
      const other = (await sessions.createSession({ title: "other" })).sessionId;
      await answer(VALUE);
      const result = await run("shell", { argv: ["node", "-e", SPLIT] });
      expect(result.isError).toBe(false);
      expect(result.content).toContain("stdout:\n***");
      expect(JSON.stringify(result)).not.toContain(VALUE);
      expect((await run("shell", { argv: ["node", "-e", SPLIT] }, other)).content).toContain("stdout:\nnone");
      expect(process.env[NAME]).toBeUndefined();
    } finally {
      dispose();
    }
  });

  it("shell: a cut at the output limit leaves no part of it", async () => {
    const dispose = registry.register(
      new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], maxOutputBytes: 20 })
    );
    try {
      await answer(VALUE);
      const result = await run("shell", {
        argv: ["node", "-e", `process.stdout.write("0123456789"+process.env.${NAME}+"tail".repeat(9))`],
      });
      expect(result.content).toContain("0123456789***tail");
      expect(result.content).not.toContain("fake-");
    } finally {
      dispose();
    }
  });

  it("hides it in a file that another tool reads, before spill and hooks see the result", async () => {
    const seen: unknown[] = [];
    const dispose = [
      bus.register("tools/post-execute", "serial", (payload: any) => void seen.push(payload.result)),
      registry.register(new ShellTool({ workspaceRoot: root, allowedCommands: ["node"] })),
      registry.register(new FsReadTool({ workspaceRoot: root })),
    ];
    try {
      await answer(VALUE);
      await run("shell", {
        argv: ["node", "-e", `fs.writeFileSync("out.txt",process.env.${NAME})`],
        cwd: ".",
      });
      const read = await run("fs_read", { path: "out.txt" });
      expect(read.isError).toBe(false);
      expect(read.content).toContain("***");
      expect(seen).toHaveLength(2);
      expect(JSON.stringify([read, seen])).not.toContain(VALUE);
    } finally {
      for (const each of dispose) each();
    }
  });

  it("job: hides it in the events, the kept output and the tool result", async () => {
    const dispose = [
      registry.register(new JobCreateTool(jobs, { workspaceRoot: root, allowedCommands: ["node"] })),
      registry.register(new JobOutputTool(jobs)),
    ];
    const events: unknown[] = [];
    const stop = await jobs.subscribe({ owners: "all" }, (event) => events.push(event));
    try {
      await answer(VALUE);
      const created = await run("job_create", { argv: ["node", "-e", SPLIT] });
      const id = String(created.meta?.jobId);
      const output = await run("job_output", { job_id: id, wait: true, timeout_ms: 10_000 });
      expect(output.content).toContain("***\n[status: completed");
      expect(JSON.stringify(await jobs.readAt(id, 0, session))).toContain("***");
      const seen = JSON.stringify([events, output, created, await jobs.readAt(id, 0, session)]);
      expect(events.length).toBeGreaterThan(1);
      expect(seen).not.toContain("fake-");
    } finally {
      stop();
      for (const each of dispose) each();
    }
  });

  it("bash_persistent: a shell that was open gets it, in the same folder", async () => {
    const dispose = registry.register(new PersistentBashTool(pty, { workspaceRoot: root }));
    try {
      await run("bash_persistent", { command: "mkdir -p sub && cd sub" });
      expect((await run("bash_persistent", { command: `echo "[$${NAME}]"` })).content).toContain("[]");
      await answer(VALUE);
      const result = await run("bash_persistent", {
        command: `echo "[$${NAME}]"; echo "$${NAME}" | base64; test "$${NAME}" = '${"fake-p"}''ässword-4242' && echo same; basename "$PWD"`,
      });
      expect(result.content).toMatch(/\[\*\*\*\]\n\*\*\*=*\nsame\nsub\n/);
      // The shell stays open while nothing changes.
      await run("bash_persistent", { command: "KEPT=1" });
      expect((await run("bash_persistent", { command: "echo kept=$KEPT" })).content).toContain("kept=1");
    } finally {
      dispose();
    }
  });

  it("bash_persistent: a PIN of four digits does not break the markers", async () => {
    const dispose = registry.register(new PersistentBashTool(pty, { workspaceRoot: root }));
    try {
      for (const pin of ["1234", "4821", "a1b2"]) await answer(pin);
      for (let index = 0; index < 5; index += 1) {
        const result = await run("bash_persistent", { command: "echo $HARNESS_SECRET_2", timeout_ms: 5000 });
        expect(result.content).toBe("***\n[Command finished with exit code 0]");
      }
    } finally {
      dispose();
    }
  });

  it("pty: hides it in every page and in the screen", async () => {
    const dispose = registry.register(new PtyTool(pty, { workspaceRoot: root }));
    try {
      await answer(VALUE.repeat(12));
      const opened = await run("pty", { action: "open", argv: ["/bin/sh"] });
      const id = opened.meta?.sessionId;
      await run("pty", { action: "write", session_id: id, data: `echo "<$${NAME}>"` });
      await waitFor(
        async () => (await run("pty", { action: "read", session_id: id })).content,
        (text) => text.includes(">")
      );
      expect((await run("pty", { action: "read", session_id: id })).content).toContain("<***>");
      expect((await run("pty", { action: "screen", session_id: id })).content).toContain("<***>");
      expect((await run("pty", { action: "read", session_id: id, max_bytes: 6 })).content).not.toContain("4242");
    } finally {
      dispose();
    }
  });

  it("terminal: an agent's has it and hides it, a user's does not have it", async (test) => {
    const live = new TerminalLiveService();
    live.configure({ workspaceRoot: root });
    if (!(await live.status()).available) test.skip();
    const events: TerminalStreamEvent[] = [];
    live.connect("page", {
      send: (event) => (events.push(event), true),
      onDrain: () => () => undefined,
      onClose: () => undefined,
    });
    try {
      await answer(VALUE);
      const command = `printf '<%s>\\n' "$${NAME}"; exit`;
      const agent = await live.createAgentTerminal(session, {
        title: "agent",
        command,
        argv: ["/bin/sh"],
        workspaceRoot: root,
      });
      await live.attach("page", { id: agent.id, sessionId: session });
      const read = () => live.agentRead(session, agent.id).text;
      await waitFor(async () => read(), (text) => text.includes("<***>"));
      await live.attach("page", { id: "user-tab", sessionId: session });
      await live.input("page", "user-tab", `printf '<%s>\\n' "$${NAME}"\r`);
      await waitFor(async () => JSON.stringify(events), (text) => text.includes("<>"));
      expect(JSON.stringify(events)).not.toContain(VALUE);
      expect(read()).not.toContain(VALUE);
    } finally {
      await live.dispose();
    }
  });

  it("sandbox runner: passes it by the environment, never in the arguments", async (test) => {
    const provider = new BwrapSandboxProvider();
    const usable = await provider
      .confine(["true"], { mode: "workspace-write", workspaceRoot: root })
      .then(() => true, () => false);
    if (!usable) test.skip();
    const argvs: string[][] = [];
    const policy = new SandboxPolicyService();
    policy.configure({ defaultMode: "workspace-write", workspaceRoot: root });
    const sandbox = {
      resolve: (request: any) => policy.resolve(request),
      confine: async (argv: readonly string[], request: any) => {
        const confined = await provider.confine(argv, policy.resolve(request) as any);
        argvs.push([...confined.argv]);
        return confined as any;
      },
    };
    const dispose = [
      registry.register(new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], sandbox })),
      registry.register(new PersistentBashTool(pty, { workspaceRoot: root, sandbox })),
      registry.register(
        new JobCreateTool(jobs, { workspaceRoot: root, allowedCommands: ["node"], sandbox })
      ),
      registry.register(new JobOutputTool(jobs)),
    ];
    try {
      await answer(VALUE);
      const show = ["node", "-e", `console.log("<"+process.env.${NAME}+">")`];
      expect((await run("shell", { argv: show })).content).toContain("<***>");
      expect((await run("bash_persistent", { command: `echo "<$${NAME}>"` })).content).toContain("<***>");
      const job = await run("job_create", { argv: show });
      const output = await run("job_output", { job_id: job.meta?.jobId, wait: true });
      expect(output.content).toContain("<***>");
      expect(argvs).toHaveLength(3);
      for (const argv of argvs) expect(argv[0]).toBe("bwrap");
      expect(JSON.stringify(argvs)).not.toContain(VALUE);
    } finally {
      resetInjectableInstance("harness-sandbox-policy");
      for (const each of dispose) each();
    }
  });

  /** The value a variable never gave to the session, in every way its family can meet it. */
  it("hides it for the whole family, also after the archive and the eviction, and not for others", async () => {
    const dispose = [
      registry.register(new FsReadTool({ workspaceRoot: root })),
      registry.register(new ShellTool({ workspaceRoot: root, allowedCommands: ["cat"] })),
      registry.register(new PersistentBashTool(pty, { workspaceRoot: root })),
      registry.register(new JobCreateTool(jobs, { workspaceRoot: root, allowedCommands: ["cat"] })),
      registry.register(new JobOutputTool(jobs)),
    ];
    const events: unknown[] = [];
    const stop = await jobs.subscribe({ owners: "all" }, (event) => events.push(event));
    try {
      const open = async (parent?: string, origin?: string) =>
        (await sessions.createSession({ title: "x", parentSessionId: parent, origin } as any)).sessionId;
      const child = await open(session, "subagent");
      const grandchild = await open(child, "subagent");
      const rewind = await open(session, "rewind");
      const stranger = await open();
      await answer(VALUE, child);
      await writeFile(join(root, ".env"), `PASS=${VALUE}\n`);
      const read = async (id: string) => (await run("fs_read", { path: ".env" }, id)).content;
      for (const id of [session, child, grandchild, rewind]) {
        expect(await read(id)).toContain("PASS=***");
        expect(secrets.environment(id)[NAME]).toBe(id === child ? VALUE : undefined);
      }
      const bash = await run("bash_persistent", { command: `cat ${root}/.env` }, rewind);
      expect(bash.content).toContain("PASS=***");
      const job = await run("job_create", { argv: ["cat", ".env"], cwd: "../../.." }, grandchild);
      const output = await run("job_output", { job_id: job.meta?.jobId, wait: true }, grandchild);
      expect(output.content).toContain("PASS=***");
      expect(JSON.stringify(events)).not.toContain(VALUE);
      expect(await read(stranger)).toContain(VALUE);

      for (let index = 0; index < 20; index += 1) await answer(`fake-other-${index}`, child);
      expect(secrets.environment(child)[NAME]).toBeUndefined();
      expect(await read(child)).toContain("PASS=***");
      secrets.forget(child);
      expect(secrets.environment(child)).toEqual({});
      expect(await read(child)).toContain("PASS=***");
      expect(await read(session)).toContain("PASS=***");
    } finally {
      stop();
      for (const each of dispose) each();
    }
  });

  it("the tools that write refuse to put the mask in place of a secret", async () => {
    const dispose = [
      new FsWriteTool({ workspaceRoot: root }),
      new FsEditTool({ workspaceRoot: root }),
      new StrReplaceTool({ workspaceRoot: root }),
      new PatchTool({ workspaceRoot: root }),
    ].map((tool) => registry.register(tool));
    const file = join(root, ".env");
    const held = `USER=a\nPASS=${VALUE}\nPORT=1\n`;
    const patch = (from: string, to: string) =>
      `*** Begin Patch\n*** Update File: .env\n@@\n-${from}\n+${to}\n*** End Patch`;
    try {
      const child = (await sessions.createSession({ title: "c", parentSessionId: session } as any)).sessionId;
      await answer(VALUE);
      await writeFile(file, held);
      for (const [name, args] of [
        ["fs_write", { path: ".env", content: "USER=b\nPASS=***\nPORT=1\n" }],
        ["fs_edit", { path: ".env", old_string: "PORT=1", new_string: "PASS=***\nPORT=2" }],
        ["str_replace", { path: ".env", old_str: "PORT=1", new_str: "PASS=***\nPORT=2" }],
        ["apply_patch", { input: patch("PORT=1", "PASS=***") }],
        ["apply_patch", { input: `*** Begin Patch\n*** Add File: .env\n+PASS=***\n*** End Patch` }],
      ] as const) {
        for (const id of [session, child]) {
          const result = await run(name, args, id);
          expect(result.isError, name).toBe(true);
          expect(result.content, name).toContain("environment variable");
          expect(await readFile(file, "utf8"), name).toBe(held);
        }
      }
      // Other lines, and files without a secret, change as before.
      expect((await run("fs_edit", { path: ".env", old_string: "PORT=1", new_string: "PORT=2" })).isError).toBe(false);
      expect((await run("str_replace", { path: ".env", old_str: "PORT=2", new_str: "PORT=3" })).isError).toBe(false);
      expect((await run("apply_patch", { input: patch("PORT=3", "PORT=4") })).isError).toBe(false);
      expect(await readFile(file, "utf8")).toBe(held.replace("PORT=1", "PORT=4"));
      await writeFile(join(root, "note.md"), "text\n");
      expect((await run("fs_write", { path: "note.md", content: "a\n\n***\n" })).isError).toBe(false);
    } finally {
      for (const each of dispose) each();
    }
  });

  it("bash_persistent: a secret made of the old marker text does no harm", async () => {
    const dispose = registry.register(new PersistentBashTool(pty, { workspaceRoot: root }));
    try {
      for (const value of ["HARNESS_BASH", "HARNESS", "START"]) await answer(value);
      const result = await run("bash_persistent", { command: "echo in", timeout_ms: 3000 });
      expect(result.content).toBe("in\n[Command finished with exit code 0]");
    } finally {
      dispose();
    }
  });

  it("bash_persistent: never remembers a folder whose name hides a secret", async () => {
    const shell = new ShellService();
    const dispose = registry.register(new PersistentBashTool(pty, { workspaceRoot: root }, shell));
    try {
      await answer("secret-folder");
      await run("bash_persistent", { command: "mkdir -p sub/secret-folder && cd sub" });
      expect(shell.state(session).cwd).toMatch(/\/sub$/);
      await run("bash_persistent", { command: "cd secret-folder" });
      expect(shell.state(session).cwd).toMatch(/\/sub$/);
    } finally {
      dispose();
    }
  });

  describe("when the parent of the session cannot be read", () => {
    let child: string;
    let dispose: Array<() => void>;

    beforeEach(async () => {
      child = (await sessions.createSession({ title: "c", parentSessionId: session } as any)).sessionId;
      dispose = [
        new ShellTool({ workspaceRoot: root, allowedCommands: ["echo"] }),
        new PersistentBashTool(pty, { workspaceRoot: root }),
        new PtyTool(pty, { workspaceRoot: root }),
        new JobCreateTool(jobs, { workspaceRoot: root, allowedCommands: ["echo"] }),
        new FsWriteTool({ workspaceRoot: root }),
      ].map((tool) => registry.register(tool));
      // Registers the family of a session that has no secret.
      expect((await run("shell", { argv: ["echo", "first"] })).isError).toBe(false);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      for (const each of dispose) each();
    });

    function breakParent(): void {
      const read = sessions.getSession.bind(sessions);
      vi.spyOn(sessions, "getSession").mockImplementation(async (id, ...args) => {
        if (id === session) throw new HarnessError("the row cannot be read", "SessionReadError");
        return read(id, ...args);
      });
    }

    it("nothing fails while there is no secret", async () => {
      breakParent();
      for (const [name, args] of [
        ["shell", { argv: ["echo", "ok"] }],
        ["bash_persistent", { command: "echo ok" }],
        ["pty", { action: "open", argv: ["/bin/sh"] }],
        ["job_create", { argv: ["echo", "ok"] }],
        ["fs_write", { path: "note.md", content: "***" }],
      ] as const) {
        const result = await run(name, args, child);
        expect(result.isError, `${name}: ${result.content}`).toBe(false);
      }
    });

    it("the result is withheld while there is one", async () => {
      await answer(VALUE);
      const tool = {
        name: "show",
        description: "",
        parameters: { type: "object" },
        definition: () => ({ name: "show", description: "", parameters: {}, requiresApproval: false }),
        execute: async () => ({ content: `PASS=${VALUE}`, meta: { value: VALUE } }),
      };
      dispose.push(registry.register(tool as any));
      expect((await run("show", {}, child)).content).toBe("PASS=***");
      breakParent();
      const result = await run("show", {}, child);
      expect(result.isError).toBe(true);
      expect(result.content).toContain("the row cannot be read");
      expect(JSON.stringify([result, await sessions.history(child)])).not.toContain(VALUE);
    });
  });

  it("tells the model what it loses", async () => {
    const note = secrets.note(await answer(VALUE));
    expect(note).toContain("the processes it had left in the background");
    expect(note).toContain("Never write *** to a file");
  });

  it("keeps the names of the fields of a result", async () => {
    await answer("exitCode");
    expect(await secrets.redact(session, { exitCode: 1, text: "exitCode" })).toEqual({
      exitCode: 1,
      text: "***",
    });
  });

  it("does not keep a value that is too short, and refuses one the system cannot pass", async () => {
    expect(await answer("abc")).toEqual([{ selected: [], secret: true, tooShort: true }]);
    expect(await answer("")).toEqual([{ selected: [], secret: true }]);
    expect(secrets.environment(session)).toEqual({});
    for (const value of ["fake\0value", "x".repeat(40_000)]) {
      const error = await answer(value).then(() => undefined, (failure: Error) => failure);
      expect(error?.message).toContain("cannot be kept as a secret");
      expect(error?.message).not.toContain(value);
    }
  });

  it("keeps the last twenty and never gives a name twice", async () => {
    for (let index = 1; index <= 21; index += 1) await answer(`fake-value-${index}`);
    expect(Object.keys(secrets.environment(session))).toHaveLength(20);
    expect(secrets.environment(session)[NAME]).toBeUndefined();
    secrets.forget(session);
    expect(secrets.environment(session)).toEqual({});
    expect((await answer(VALUE))[0].variable).toBe("HARNESS_SECRET_22");
  });
});
