/**
 * Every command the model, a session or a workspace can start gets the shell allowlist, then only
 * what the caller gives on purpose: the server's provider key and `DATABASE_URL` never reach
 * `shell`, `bash_persistent`, `pty`, `job_create`, `POST /jobs`, a job without an environment or
 * an agent terminal (`terminal_create`), while `PATH`, `HOME` and the secret answers of the session
 * do. A variable set on the server while a job starts and another-case name do not reach a job
 * either. Real processes, the real packaged runner and, when available, the real Bubblewrap runner.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JobRegistry, createCommandSpec } from "@decaf-ts/integrations";
import { BwrapSandboxProvider } from "../../../../plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { createTerminalTools } from "../../../../plugins/terminal/src/backend/tools/terminal.tools";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionSecretService } from "../../../../src/backend/core/interaction/SessionSecretService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import { childEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import { PersistentBashTool } from "../../../../src/backend/core/tools/builtin/bash.tool";
import { HarnessJobService } from "../../../../src/backend/core/tools/builtin/job.service";
import { JobCreateTool, JobOutputTool } from "../../../../src/backend/core/tools/builtin/job.tool";
import { HarnessPtyService } from "../../../../src/backend/core/tools/builtin/pty.service";
import { PtyTool } from "../../../../src/backend/core/tools/builtin/pty.tool";
import { ShellTool } from "../../../../src/backend/core/tools/builtin/shell.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { JobsController } from "../../../../src/backend/server/controllers/jobs.controller";
import { resetInjectableInstance } from "../../../unit/plugins/terminal/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 40_000, hookTimeout: 40_000 });

const SERVER_KEY = "FAKE_PROVIDER_API_KEY";
const SERVER_DB = "DATABASE_URL";
const SECRET = "fake-session-secret-7788";
const SECRET_NAME = "HARNESS_SECRET_1";
const OTHER_CASE = "harness_secret_1";
const LATE_SERVER_KEY = "FAKE_LATE_SERVER_KEY";
const LEAK_NAMES = ["STRIPE_KEY", "GITHUB_PAT", "AWS_ACCESS_KEY_ID", "DB_PASS"];

/** Prints the variables a command received as one JSON line. */
const SHOW = `console.log(JSON.stringify({key:process.env.${SERVER_KEY}??null,db:process.env.${SERVER_DB}??null,path:Boolean(process.env.PATH),home:Boolean(process.env.HOME),secret:process.env.${SECRET_NAME}??null,lower:process.env.${OTHER_CASE}??null}))`;

const SHOW_SHELL = `node -e '${SHOW}'`;

const SHOW_AGENT = `console.log(JSON.stringify({key:process.env.${SERVER_KEY}??null,db:process.env.${SERVER_DB}??null,path:Boolean(process.env.PATH),home:Boolean(process.env.HOME),secret:process.env.${SECRET_NAME}??null,lower:process.env.${OTHER_CASE}??null,stripe:process.env.STRIPE_KEY??null,pat:process.env.GITHUB_PAT??null,aws:process.env.AWS_ACCESS_KEY_ID??null,dbpass:process.env.DB_PASS??null,term:process.env.TERM??null,colorterm:process.env.COLORTERM??null}))`;

interface Seen {
  key: string | null;
  db: string | null;
  path: boolean;
  home: boolean;
  secret: string | null;
  lower: string | null;
}

function findJson(text: string): Seen | undefined {
  for (const line of text.split("\n")) {
    const start = line.indexOf("{");
    const end = line.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    try {
      const parsed = JSON.parse(line.slice(start, end + 1)) as Seen;
      if (parsed && typeof parsed === "object" && "key" in parsed) return parsed;
    } catch {
      // A half-written line; try the next one or read again.
    }
  }
  return undefined;
}

function parseSeen(text: string): Seen {
  const seen = findJson(text);
  if (seen === undefined) throw new Error(`no JSON line in output: ${text}`);
  return seen;
}

async function waitSeen(read: () => Promise<string>): Promise<Seen> {
  const deadline = Date.now() + 10_000;
  let last: string | undefined;
  for (;;) {
    last = await read();
    const seen = findJson(last);
    if (seen !== undefined) return seen;
    if (Date.now() >= deadline) {
      throw new Error(`no complete JSON line in output: ${last ?? ""}`);
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
  }
}

/**
 * Builds the real HarnessJobService against the packaged job registry through
 * its documented loader seam.
 */
function createJobService(): HarnessJobService {
  const service = new HarnessJobService();
  const seam = service as unknown as {
    loader: () => Promise<{
      JobRegistry: typeof JobRegistry;
      createCommandSpec: typeof createCommandSpec;
    }>;
    modulePromise: unknown;
  };
  seam.loader = () => Promise.resolve({ JobRegistry, createCommandSpec });
  seam.modulePromise = undefined;
  return service;
}

describe.skipIf(process.platform === "win32")("child process environment", () => {
  let root: string;
  let sessions: SessionLogService;
  let pty: HarnessPtyService;
  let jobs: HarnessJobService;
  let secrets: SessionSecretService;
  let sessionId: string;
  let context: ToolExecutionContext;
  const saved = new Map<string, string | undefined>();

  beforeEach(async () => {
    for (const name of [SERVER_KEY, SERVER_DB, OTHER_CASE, LATE_SERVER_KEY, ...LEAK_NAMES]) {
      saved.set(name, process.env[name]);
      delete process.env[name];
    }
    process.env[SERVER_KEY] = "fake-server-key-1";
    process.env[SERVER_DB] = "postgres://user:fake-db-password@db/app";
    process.env.STRIPE_KEY = "fake-stripe-key-1";
    process.env.GITHUB_PAT = "fake-github-pat-1";
    process.env.AWS_ACCESS_KEY_ID = "fake-aws-key-id-1";
    process.env.DB_PASS = "fake-db-pass-1";
    root = await mkdtemp(join(tmpdir(), "harness-child-env-"));
    new EventBus();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: `child-env-${randomUUID()}` });
    secrets = new SessionSecretService();
    secrets.forget();
    pty = new HarnessPtyService();
    jobs = createJobService();
    sessionId = (await sessions.createSession({ title: "env" })).sessionId;
    context = {
      sessionId,
      workspaceRoot: root,
      workingDirectory: join(root, ".harness", "sessions", sessionId),
    };
  });

  afterEach(async () => {
    await jobs.dispose();
    await pty.dispose();
    secrets.forget();
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    saved.clear();
    await rm(root, { recursive: true, force: true });
  });

  const answer = () =>
    secrets.capture(sessionId, [{ question: "Secret?", secret: true }], [
      { selected: [], custom: SECRET },
    ]);

  async function runJobCreate(show = SHOW): Promise<string> {
    const tool = new JobCreateTool(jobs, { workspaceRoot: root, allowedCommands: ["node"] });
    const created = await tool.execute({ argv: ["node", "-e", show] }, context);
    const id = String(created.meta?.jobId ?? "");
    expect(id.length).toBeGreaterThan(0);
    const output = new JobOutputTool(jobs);
    return (await output.execute({ job_id: id, wait: true, timeout_ms: 10_000 }, context)).content;
  }

  const clean = {
    key: null,
    db: null,
    path: true,
    home: true,
    secret: null,
    lower: null,
  };

  it("shell sees no server key or DATABASE_URL, and keeps PATH and HOME", async () => {
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"] });
    const output = await tool.execute({ argv: ["node", "-e", SHOW] }, context);
    expect(parseSeen(output.content)).toEqual(clean);
  });

  it("bash_persistent sees no server key or DATABASE_URL, and keeps PATH and HOME", async () => {
    const tool = new PersistentBashTool(pty, { workspaceRoot: root });
    const output = await tool.execute({ command: SHOW_SHELL }, context);
    expect(parseSeen(output.content)).toEqual(clean);
  });

  it("pty sees no server key or DATABASE_URL, and keeps PATH, HOME and the session secret", async () => {
    await answer();
    const tool = new PtyTool(pty, { workspaceRoot: root });
    const opened = await tool.execute(
      { action: "open", argv: ["node", "-e", SHOW] },
      context
    );
    const id = String(opened.meta?.sessionId ?? "");
    expect(id.length).toBeGreaterThan(0);
    try {
      const seen = await waitSeen(
        async () =>
          (
            await tool.execute(
              { action: "read", session_id: id, count: 50 },
              context
            )
          ).content
      );
      expect(seen).toEqual({ ...clean, secret: "***" });
    } finally {
      await tool.execute({ action: "close", session_id: id }, context);
    }
  });

  it("terminal_create sees no server key or DATABASE_URL, and keeps PATH, HOME, TERM and COLORTERM", async (test) => {
    const live = new TerminalLiveService();
    live.configure({ workspaceRoot: root, childEnvironment });
    if (!(await live.status()).available) {
      await live.dispose();
      test.skip("node-pty is not available on this machine");
      return;
    }
    const tools = createTerminalTools(live);
    const create = tools.find((tool) => tool.name === "terminal_create");
    const close = tools.find((tool) => tool.name === "terminal_close");
    try {
      const created = await create?.execute(
        { title: "env", command: `node -e '${SHOW_AGENT}'` },
        context
      );
      expect(created?.isError).toBeUndefined();
      const uuid = String(created?.meta?.uuid ?? "");
      expect(uuid.length).toBeGreaterThan(0);
      const seen = await waitSeen(async () => live.agentRead(sessionId, uuid).text);
      expect(seen).toEqual({
        ...clean,
        stripe: null,
        pat: null,
        aws: null,
        dbpass: null,
        term: "xterm-256color",
        colorterm: "truecolor",
      });
      await close?.execute({ uuid }, context);
    } finally {
      await live.dispose();
    }
  });

  it("job_create sees no server key or DATABASE_URL, and keeps PATH and HOME", async () => {
    expect(parseSeen(await runJobCreate())).toEqual(clean);
  });

  it("a variable set on the server while the job starts does not reach the job", async () => {
    const original = SessionSecretService.prototype.scrubber;
    const spy = vi
      .spyOn(SessionSecretService.prototype, "scrubber")
      .mockImplementation(async function (
        this: SessionSecretService,
        id: string,
        ...args: any[]
      ) {
        process.env[LATE_SERVER_KEY] = "fake-late-server-value";
        return original.call(this, id, ...args);
      });
    try {
      const show = `console.log(JSON.stringify({key:process.env.${SERVER_KEY}??null,late:process.env.${LATE_SERVER_KEY}??null,path:Boolean(process.env.PATH)}))`;
      const text = await runJobCreate(show);
      const line = text.split("\n").find((current) => current.includes(`"late":`));
      expect(line).toBeDefined();
      expect(parseSeen(text)).toMatchObject({ key: null, path: true });
      expect((JSON.parse(line?.trim() ?? "{}") as { late?: unknown }).late).toBeNull();
    } finally {
      spy.mockRestore();
      delete process.env[LATE_SERVER_KEY];
    }
  });

  it("another-case name of the session secret stays on the server on POSIX", async () => {
    process.env[OTHER_CASE] = "fake-lower-case-value";
    await answer();
    const seen = parseSeen(await runJobCreate());
    expect(seen.secret).toBe("***");
    expect(seen.key).toBeNull();
    expect(seen.db).toBeNull();
    expect(seen.path).toBe(true);
    expect(seen.lower).toBeNull();
  });

  it("POST /jobs sees no server key or DATABASE_URL, and keeps PATH and HOME", async () => {
    const controller = new JobsController(jobs);
    const created = await controller.create({
      argv: ["node", "-e", SHOW],
      cwd: root,
      sessionId,
    });
    await jobs.wait(created.id, 10_000, sessionId);
    const read = await jobs.output(created.id, sessionId);
    const text = read.chunks.map((chunk) => chunk.text).join("");
    expect(parseSeen(text)).toEqual(clean);
  });

  it("a job without an environment gets the allowlist", async () => {
    const created = await jobs.createCommandJob({
      argv: ["node", "-e", SHOW],
      cwd: root,
    });
    await jobs.wait(created.id, 10_000);
    const read = await jobs.output(created.id);
    const text = read.chunks.map((chunk) => chunk.text).join("");
    expect(parseSeen(text)).toEqual(clean);
  });

  it("a secret answer of the session reaches shell, bash_persistent and job_create", async () => {
    await answer();
    const shell = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"] });
    const shellOutput = await shell.execute({ argv: ["node", "-e", SHOW] }, context);
    expect(parseSeen(shellOutput.content).secret).toBe("***");
    const bash = new PersistentBashTool(pty, { workspaceRoot: root });
    const bashOutput = await bash.execute({ command: SHOW_SHELL }, context);
    expect(parseSeen(bashOutput.content).secret).toBe("***");
    expect(parseSeen(await runJobCreate()).secret).toBe("***");
  });

  describe("under the sandbox runner", () => {
    let sandbox:
      | {
          resolve: (request: any) => any;
          confine: (argv: readonly string[], request: any) => Promise<any>;
        }
      | undefined;

    beforeEach(async () => {
      sandbox = undefined;
      const provider = new BwrapSandboxProvider();
      const usable = await provider
        .confine(["true"], { mode: "workspace-write", workspaceRoot: root })
        .then(() => true, () => false);
      if (!usable) return;
      const policy = new SandboxPolicyService();
      policy.configure({ defaultMode: "workspace-write", workspaceRoot: root });
      sandbox = {
        resolve: (request: any) => policy.resolve(request),
        confine: async (argv: readonly string[], request: any) =>
          provider.confine(argv, policy.resolve(request) as any),
      };
    });

    afterEach(() => {
      resetInjectableInstance("harness-sandbox-policy");
    });

    it("shell, bash_persistent and job_create keep the rule", async (test) => {
      if (sandbox === undefined) {
        test.skip("Bubblewrap is not available on this machine");
        return;
      }
      const runner = sandbox;
      const shell = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], sandbox: runner });
      const shellOutput = await shell.execute({ argv: ["node", "-e", SHOW] }, context);
      expect(parseSeen(shellOutput.content)).toEqual(clean);
      const bash = new PersistentBashTool(pty, { workspaceRoot: root, sandbox: runner });
      const bashOutput = await bash.execute({ command: SHOW_SHELL }, context);
      expect(parseSeen(bashOutput.content)).toEqual(clean);
      const jobTool = new JobCreateTool(jobs, {
        workspaceRoot: root,
        allowedCommands: ["node"],
        sandbox: runner,
      });
      const created = await jobTool.execute({ argv: ["node", "-e", SHOW] }, context);
      const output = new JobOutputTool(jobs);
      const jobText = (
        await output.execute(
          { job_id: created.meta?.jobId, wait: true, timeout_ms: 10_000 },
          context
        )
      ).content;
      expect(parseSeen(jobText)).toEqual(clean);
    });
  });
});
