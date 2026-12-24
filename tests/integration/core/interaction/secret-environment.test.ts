/**
 * The commands of a session get its secret answers as environment variables, and none of them
 * shows a value. Real processes, real pseudo-terminal, and the real sandbox runner when it is there.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BwrapSandboxProvider } from "../../../../plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import type { TerminalStreamEvent } from "../../../../plugins/terminal/src/shared/live";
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
import { FsReadTool } from "../../../../src/backend/core/tools/builtin/fs.tool";
import { waitFor } from "../../../unit/core/tools/support";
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
      for (const each of dispose) each();
    }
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
