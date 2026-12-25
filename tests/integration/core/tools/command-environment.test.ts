/**
 * Every command the model, a session or a workspace can start gets the shell allowlist, then only
 * what the caller gives on purpose: the server's provider key and `DATABASE_URL` never reach
 * `shell`, `bash_persistent`, `job_create`, `POST /jobs` or a job without an environment, while
 * `PATH`, `HOME` and the secret answers of the session do. Real processes, the real packaged
 * runner and, when available, the real Bubblewrap runner.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JobRegistry, createCommandSpec } from "@decaf-ts/integrations";
import { BwrapSandboxProvider } from "../../../../plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionSecretService } from "../../../../src/backend/core/interaction/SessionSecretService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import { PersistentBashTool } from "../../../../src/backend/core/tools/builtin/bash.tool";
import { HarnessJobService } from "../../../../src/backend/core/tools/builtin/job.service";
import { JobCreateTool, JobOutputTool } from "../../../../src/backend/core/tools/builtin/job.tool";
import { HarnessPtyService } from "../../../../src/backend/core/tools/builtin/pty.service";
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

/** Prints the variables a command received as one JSON line. */
const SHOW = `console.log(JSON.stringify({key:process.env.${SERVER_KEY}??null,db:process.env.${SERVER_DB}??null,path:Boolean(process.env.PATH),home:Boolean(process.env.HOME),secret:process.env.${SECRET_NAME}??null}))`;

const SHOW_SHELL = `node -e '${SHOW}'`;

interface Seen {
  key: string | null;
  db: string | null;
  path: boolean;
  home: boolean;
  secret: string | null;
}

function parseSeen(text: string): Seen {
  const line = text.split("\n").find((current) => current.trim().startsWith("{"));
  if (line === undefined) throw new Error(`no JSON line in output: ${text}`);
  return JSON.parse(line.trim()) as Seen;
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
    for (const name of [SERVER_KEY, SERVER_DB]) saved.set(name, process.env[name]);
    process.env[SERVER_KEY] = "fake-server-key-1";
    process.env[SERVER_DB] = "postgres://user:fake-db-password@db/app";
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

  async function runJobCreate(): Promise<string> {
    const tool = new JobCreateTool(jobs, { workspaceRoot: root, allowedCommands: ["node"] });
    const created = await tool.execute({ argv: ["node", "-e", SHOW] }, context);
    const id = String(created.meta?.jobId ?? "");
    expect(id.length).toBeGreaterThan(0);
    const output = new JobOutputTool(jobs);
    return (await output.execute({ job_id: id, wait: true, timeout_ms: 10_000 }, context)).content;
  }

  it("shell sees no server key or DATABASE_URL, and keeps PATH and HOME", async () => {
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"] });
    const output = await tool.execute({ argv: ["node", "-e", SHOW] }, context);
    expect(parseSeen(output.content)).toEqual({
      key: null,
      db: null,
      path: true,
      home: true,
      secret: null,
    });
  });

  it("bash_persistent sees no server key or DATABASE_URL, and keeps PATH and HOME", async () => {
    const tool = new PersistentBashTool(pty, { workspaceRoot: root });
    const output = await tool.execute({ command: SHOW_SHELL }, context);
    expect(parseSeen(output.content)).toEqual({
      key: null,
      db: null,
      path: true,
      home: true,
      secret: null,
    });
  });

  it("job_create sees no server key or DATABASE_URL, and keeps PATH and HOME", async () => {
    expect(parseSeen(await runJobCreate())).toEqual({
      key: null,
      db: null,
      path: true,
      home: true,
      secret: null,
    });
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
    expect(parseSeen(text)).toEqual({
      key: null,
      db: null,
      path: true,
      home: true,
      secret: null,
    });
  });

  it("a job without an environment gets the allowlist", async () => {
    const created = await jobs.createCommandJob({
      argv: ["node", "-e", SHOW],
      cwd: root,
    });
    await jobs.wait(created.id, 10_000);
    const read = await jobs.output(created.id);
    const text = read.chunks.map((chunk) => chunk.text).join("");
    expect(parseSeen(text)).toEqual({
      key: null,
      db: null,
      path: true,
      home: true,
      secret: null,
    });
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
      expect(parseSeen(shellOutput.content)).toEqual({
        key: null,
        db: null,
        path: true,
        home: true,
        secret: null,
      });
      const bash = new PersistentBashTool(pty, { workspaceRoot: root, sandbox: runner });
      const bashOutput = await bash.execute({ command: SHOW_SHELL }, context);
      expect(parseSeen(bashOutput.content)).toEqual({
        key: null,
        db: null,
        path: true,
        home: true,
        secret: null,
      });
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
      expect(parseSeen(jobText)).toEqual({
        key: null,
        db: null,
        path: true,
        home: true,
        secret: null,
      });
    });
  });
});
