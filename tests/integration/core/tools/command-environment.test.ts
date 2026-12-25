/**
 * Every command the model, a session or a workspace can start gets every server variable except
 * the names matching the editable filter and the internal names of the harness, then only what the
 * caller gives on purpose: `SSH_AUTH_SOCK`, `HTTPS_PROXY`, `DOCKER_HOST`, `KUBECONFIG`, `NVM_DIR`,
 * `PATH`, `HOME` and the secret answers of the session reach `shell`, `bash_persistent`, `pty`,
 * `job_create`, `POST /jobs`, a job without an environment and the packaged job runner, while
 * `FAKE_API_KEY`, `FAKE_TOKEN`, `HARNESS__X` and `PLUGINS__*` do not. With the list empty
 * `FAKE_API_KEY` passes and `HARNESS__X` still does not. The terminal tabs of the right panel, the
 * user's and the agent's (`terminal_create`), receive everything except the internal names. A
 * variable set on the server while a job starts and another-case name do not reach a job either.
 * The Programmatic tool calling and Creator (`cordis`) presets use the same builder. Real
 * processes, the real packaged runner and, when available, the real Bubblewrap runner.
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
import {
  CORDIS_PRESET_ID,
  PTC_PRESET_ID,
  WEB_PRESETS,
} from "../../../../src/backend/core/preset/builtins";
import { composeAgentPreset } from "../../../../src/backend/core/preset/compose";
import { PresetRegistry } from "../../../../src/backend/core/preset/PresetRegistry";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import {
  childEnvironment,
  configureCommandEnvironmentFilter,
} from "../../../../src/backend/core/tools/childEnvironment";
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

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const FAKE_KEY = "FAKE_API_KEY";
const FAKE_TOKEN = "FAKE_TOKEN";
const SECRET = "fake-session-secret-7788";
const SECRET_NAME = "HARNESS_SECRET_1";
const OTHER_CASE = "harness_secret_1";
const LATE_INTERNAL = "HARNESS__LATE_VALUE";
const PASSING = {
  SSH_AUTH_SOCK: "/tmp/fake-ssh-agent.sock",
  HTTPS_PROXY: "http://proxy.test:3128",
  DOCKER_HOST: "unix:///run/user/fake/docker.sock",
  KUBECONFIG: "/home/fake/.kube/config",
  NVM_DIR: "/home/fake/.nvm",
} as const;
const INTERNAL = {
  HARNESS__X: "fake-harness-internal",
  PLUGINS__ENABLED__0: "@decaf-ts/harness-core",
} as const;

/** Prints the variables a command received as one JSON line. */
const SHOW = `console.log(JSON.stringify({ssh:process.env.SSH_AUTH_SOCK??null,proxy:process.env.HTTPS_PROXY??null,docker:process.env.DOCKER_HOST??null,kube:process.env.KUBECONFIG??null,nvm:process.env.NVM_DIR??null,key:process.env.${FAKE_KEY}??null,token:process.env.${FAKE_TOKEN}??null,internal:process.env.HARNESS__X??null,plugins:process.env.PLUGINS__ENABLED__0??null,path:Boolean(process.env.PATH),home:Boolean(process.env.HOME),secret:process.env.${SECRET_NAME}??null,lower:process.env.${OTHER_CASE}??null}))`;

const SHOW_SHELL = `node -e '${SHOW}'`;

const SHOW_AGENT = `${SHOW.replace(
  "}))",
  ",term:process.env.TERM??null,colorterm:process.env.COLORTERM??null}))"
)}`;

interface Seen {
  ssh: string | null;
  proxy: string | null;
  docker: string | null;
  kube: string | null;
  nvm: string | null;
  key: string | null;
  token: string | null;
  internal: string | null;
  plugins: string | null;
  path: boolean;
  home: boolean;
  secret: string | null;
  lower: string | null;
  term?: string | null;
  colorterm?: string | null;
}

function findJson(text: string): Seen | undefined {
  for (const line of text.split("\n")) {
    const start = line.indexOf("{");
    const end = line.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    try {
      const parsed = JSON.parse(line.slice(start, end + 1)) as Seen;
      if (parsed && typeof parsed === "object" && "ssh" in parsed) return parsed;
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

/** What the filter let through: every allowed name, nothing sensitive, no internal name. */
function filtered(secret: string | null = null): Seen {
  return {
    ssh: PASSING.SSH_AUTH_SOCK,
    proxy: PASSING.HTTPS_PROXY,
    docker: PASSING.DOCKER_HOST,
    kube: PASSING.KUBECONFIG,
    nvm: PASSING.NVM_DIR,
    key: null,
    token: null,
    internal: null,
    plugins: null,
    path: true,
    home: true,
    secret,
    lower: null,
  };
}

/** With the list empty everything passes except the internal names. */
function unfiltered(secret: string | null = null): Seen {
  return {
    ssh: PASSING.SSH_AUTH_SOCK,
    proxy: PASSING.HTTPS_PROXY,
    docker: PASSING.DOCKER_HOST,
    kube: PASSING.KUBECONFIG,
    nvm: PASSING.NVM_DIR,
    key: "fake-api-key-1",
    token: "fake-token-1",
    internal: null,
    plugins: null,
    path: true,
    home: true,
    secret,
    lower: null,
  };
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
    for (const name of [
      FAKE_KEY,
      FAKE_TOKEN,
      OTHER_CASE,
      LATE_INTERNAL,
      ...Object.keys(PASSING),
      ...Object.keys(INTERNAL),
    ]) {
      saved.set(name, process.env[name]);
      delete process.env[name];
    }
    process.env[FAKE_KEY] = "fake-api-key-1";
    process.env[FAKE_TOKEN] = "fake-token-1";
    for (const [name, value] of Object.entries(PASSING)) process.env[name] = value;
    for (const [name, value] of Object.entries(INTERNAL)) process.env[name] = value;
    configureCommandEnvironmentFilter(undefined);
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
    configureCommandEnvironmentFilter(undefined);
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

  async function runShell(show = SHOW): Promise<Seen> {
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"] });
    const output = await tool.execute({ argv: ["node", "-e", show] }, context);
    return parseSeen(output.content);
  }

  async function runBash(show = SHOW_SHELL): Promise<Seen> {
    const tool = new PersistentBashTool(pty, { workspaceRoot: root });
    const output = await tool.execute({ command: show }, context);
    return parseSeen(output.content);
  }

  async function runPty(show = SHOW): Promise<Seen> {
    const tool = new PtyTool(pty, { workspaceRoot: root });
    const opened = await tool.execute({ action: "open", argv: ["node", "-e", show] }, context);
    const id = String(opened.meta?.sessionId ?? "");
    expect(id.length).toBeGreaterThan(0);
    try {
      return await waitSeen(
        async () =>
          (await tool.execute({ action: "read", session_id: id, count: 50 }, context)).content
      );
    } finally {
      await tool.execute({ action: "close", session_id: id }, context);
    }
  }

  async function runPostJob(show = SHOW): Promise<Seen> {
    const controller = new JobsController(jobs);
    const created = await controller.create({
      argv: ["node", "-e", show],
      cwd: root,
      sessionId,
    });
    await jobs.wait(created.id, 10_000, sessionId);
    const read = await jobs.output(created.id, sessionId);
    return parseSeen(read.chunks.map((chunk) => chunk.text).join(""));
  }

  async function runDirectJob(show = SHOW): Promise<Seen> {
    const created = await jobs.createCommandJob({
      argv: ["node", "-e", show],
      cwd: root,
    });
    await jobs.wait(created.id, 10_000);
    const read = await jobs.output(created.id);
    return parseSeen(read.chunks.map((chunk) => chunk.text).join(""));
  }

  it("shell receives the server variables that pass the filter and hides the filtered and internal ones", async () => {
    expect(await runShell()).toEqual(filtered());
  });

  it("bash_persistent receives the server variables that pass the filter and hides the filtered and internal ones", async () => {
    expect(await runBash()).toEqual(filtered());
  });

  it("pty receives the server variables that pass the filter, hides the filtered and internal ones, and keeps the session secret", async () => {
    await answer();
    expect(await runPty()).toEqual(filtered("***"));
  });

  it("pty hides a filtered name even when the packaged PTY lists it", async () => {
    configureCommandEnvironmentFilter(["HOME", "KEY", "TOKEN"]);
    const seen = await runPty();
    expect(seen.home).toBe(false);
    expect(seen.path).toBe(true);
    expect(seen.key).toBeNull();
    expect(seen.token).toBeNull();
  });

  it("job_create receives the server variables that pass the filter and hides the filtered and internal ones", async () => {
    expect(parseSeen(await runJobCreate())).toEqual(filtered());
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
        process.env[LATE_INTERNAL] = "fake-late-internal-value";
        return original.call(this, id, ...args);
      });
    try {
      const show = `console.log(JSON.stringify({ssh:process.env.SSH_AUTH_SOCK??null,late:process.env.${LATE_INTERNAL}??null,path:Boolean(process.env.PATH)}))`;
      const text = await runJobCreate(show);
      const line = text.split("\n").find((current) => current.includes(`"late":`));
      expect(line).toBeDefined();
      expect(parseSeen(text)).toMatchObject({ ssh: PASSING.SSH_AUTH_SOCK, path: true });
      expect((JSON.parse(line?.trim() ?? "{}") as { late?: unknown }).late).toBeNull();
    } finally {
      spy.mockRestore();
      delete process.env[LATE_INTERNAL];
    }
  });

  it("another-case name of the session secret stays on the server on POSIX", async () => {
    process.env[OTHER_CASE] = "fake-lower-case-value";
    await answer();
    const seen = parseSeen(await runJobCreate());
    expect(seen.secret).toBe("***");
    expect(seen.lower).toBeNull();
    expect(seen.key).toBeNull();
    expect(seen.path).toBe(true);
  });

  it("POST /jobs receives the server variables that pass the filter and hides the filtered and internal ones", async () => {
    expect(await runPostJob()).toEqual(filtered());
  });

  it("a job without an environment gets the filtered server environment", async () => {
    expect(await runDirectJob()).toEqual(filtered());
  });

  it("a secret answer of the session reaches shell, bash_persistent and job_create", async () => {
    await answer();
    expect(await runShell()).toEqual(filtered("***"));
    expect(await runBash()).toEqual(filtered("***"));
    expect(parseSeen(await runJobCreate())).toEqual(filtered("***"));
  });

  it("with the list empty every server variable passes except the internal names on every command path", async () => {
    configureCommandEnvironmentFilter([]);
    expect(await runShell()).toEqual(unfiltered());
    expect(await runBash()).toEqual(unfiltered());
    expect(await runPty()).toEqual(unfiltered());
    expect(parseSeen(await runJobCreate())).toEqual(unfiltered());
    expect(await runPostJob()).toEqual(unfiltered());
    expect(await runDirectJob()).toEqual(unfiltered());
  });

  it("terminal_create receives the whole environment minus the internal names, and keeps TERM and COLORTERM", async (test) => {
    await answer();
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
      // A login shell (`-l`) may let the user's own profile set a variable again.
      const { nvm: _nvm, ...expected } = unfiltered("***");
      expect(seen).toMatchObject({
        ...expected,
        term: "xterm-256color",
        colorterm: "truecolor",
      });
      expect(seen.nvm).toBeTruthy();
      await close?.execute({ uuid }, context);
    } finally {
      await live.dispose();
    }
  });

  it("the Programmatic tool calling and Creator presets use the same filter", async () => {
    const registry = new PresetRegistry();
    registry.initialize({ presets: [...WEB_PRESETS] });
    for (const preset of [PTC_PRESET_ID, CORDIS_PRESET_ID]) {
      const composition = composeAgentPreset(registry.resolve(preset));
      expect(composition.toolNames, preset).toContain("shell");
      expect(await runShell(), preset).toEqual(filtered());
      configureCommandEnvironmentFilter([]);
      expect(await runShell(), preset).toEqual(unfiltered());
      configureCommandEnvironmentFilter(undefined);
    }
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
      expect(parseSeen(shellOutput.content)).toEqual(filtered());
      const bash = new PersistentBashTool(pty, { workspaceRoot: root, sandbox: runner });
      const bashOutput = await bash.execute({ command: SHOW_SHELL }, context);
      expect(parseSeen(bashOutput.content)).toEqual(filtered());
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
      expect(parseSeen(jobText)).toEqual(filtered());
    });
  });
});
