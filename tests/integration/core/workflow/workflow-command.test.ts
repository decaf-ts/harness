import "reflect-metadata";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { ProcessManager } from "@decaf-ts/integrations";
import {
  commandMinutes,
  runCommandBlock,
  type CommandBlockRequest,
} from "../../../../src/backend/core/workflow/commandBlock";
import {
  WorkflowError,
  WorkflowRunError,
} from "../../../../src/backend/core/workflow/errors";
import "../../../../src/backend/core/workflow/WorkflowService";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import type { WorkflowRunView } from "../../../../src/backend/core/workflow/types";
import type {
  SandboxConfinedArgvLike,
  SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import {
  SubprocessService,
  type SubprocessRunRequest,
  type SubprocessRunResult,
  type SubprocessRunner,
} from "../../../../src/backend/core/tools/SubprocessService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { resetStudioWorkflowSingletons } from "./support";
import { waitFor } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function passThroughResolver(
  mode: "workspace-write" | "read-only" | "danger-full-access",
  workspaceRoot: string,
  seen?: Array<{ argv: string[]; context: unknown; options: unknown }>
): SandboxPolicyResolver {
  const policy = { mode, workspaceRoot };
  return {
    resolve: () => ({ ...policy }),
    confine: async (
      argv: string[],
      context: { sessionId: string; workspaceRoot: string; workingDirectory: string },
      options?: unknown
    ): Promise<SandboxConfinedArgvLike> => {
      seen?.push({ argv: [...argv], context: { ...context }, options });
      return {
        argv: [...argv],
        enforcement: "full",
        denialSignatures: [],
        runnerFailureRules: [],
      };
    },
  };
}

function commandBlock(command: string, config?: Record<string, unknown>) {
  return {
    id: "cmd-1",
    kind: "command" as const,
    command,
    ...(config ? { config } : {}),
  };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function processGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
}

describe("workflow command block", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-workflow-command-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function service(
    manager = new ProcessManager(),
    seen?: Array<{ argv: string[]; context: unknown; options: unknown }>
  ): SubprocessService {
    return new SubprocessService({
      runner: manager,
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root, seen),
    });
  }

  function request(overrides: Partial<CommandBlockRequest> = {}): CommandBlockRequest {
    return {
      runId: "run-1",
      block: commandBlock("true"),
      folder: root,
      values: {},
      input: "",
      minutes: 1,
      ...overrides,
    };
  }

  it("runs isolated in the right folder", async () => {
    const seen: Array<{ argv: string[]; context: unknown; options: unknown }> = [];
    const subprocess = service(new ProcessManager(), seen);
    const result = await runCommandBlock(
      { subprocess },
      request({ block: commandBlock("pwd") })
    );
    expect(result.output.trim()).toBe(await realpath(root));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.argv.slice(0, 2)).toEqual(["bash", "-lc"]);
    expect(seen[0]!.context).toMatchObject({
      sessionId: "workflow-run-1",
      workspaceRoot: root,
      workingDirectory: root,
    });
    expect(seen[0]!.options).toMatchObject({ toolName: "workflow_command" });

    const unconfined = new SubprocessService({ runner: new ProcessManager() });
    const error = await rejection(
      runCommandBlock({ subprocess: unconfined }, request({ block: commandBlock("pwd") }))
    );
    expect(error).toBeInstanceOf(WorkflowRunError);
    expect((error as WorkflowRunError).message).toContain("isolation");
  });

  it("a value never becomes part of the command", async () => {
    const calls: SubprocessRunRequest[] = [];
    const runner: SubprocessRunner = {
      run: async (call) => {
        calls.push(call);
        return {
          stdout: "ok",
          stderr: "",
          stdoutTruncated: false,
          stderrTruncated: false,
          stdoutTotalBytes: 2,
          stderrTotalBytes: 0,
          exitCode: 0,
          signal: null,
        } as SubprocessRunResult;
      },
    };
    const subprocess = new SubprocessService({
      runner,
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root),
    });
    const payloads = [
      "$(touch pwned)",
      "`touch pwned`",
      "'\"'\n; touch pwned #",
      "'; touch pwned; '",
      '"; touch pwned; "',
      "first\nsecond",
      "a; touch pwned",
    ];
    for (const payload of payloads) {
      calls.length = 0;
      const result = await runCommandBlock(
        { subprocess },
        request({
          block: commandBlock('printf "%s" "{{payload}}"'),
          values: { payload },
        })
      );
      expect(result.output).toBe("ok");
      const argv = calls[0]!.argv;
      expect(argv[2]).toBe('printf "%s" "${WF_1}"');
      expect(argv[2]).not.toContain(payload);
      expect(calls[0]!.env?.["WF_1"]).toBe(payload);
      expect(calls[0]!.env?.["WF_INPUT"]).toBe("");
      expect(calls[0]!.env?.["WF_LAST"]).toBe("");
    }

    // The real shell reads the value as data and runs nothing of it.
    const live = service();
    const output = await runCommandBlock(
      { subprocess: live },
      request({
        block: commandBlock('printf "%s" "{{payload}}"'),
        values: { payload: "$(touch pwned); touch pwned" },
      })
    );
    expect(output.output).toBe("$(touch pwned); touch pwned");
    expect(existsSync(join(root, "pwned"))).toBe(false);
  });

  it("a failure has its code and last lines", async () => {
    const subprocess = service();
    const error = await rejection(
      runCommandBlock(
        { subprocess },
        request({
          block: commandBlock(
            "for i in $(seq 1 25); do echo err-$i >&2; done; exit 3"
          ),
        })
      )
    );
    expect(error).toBeInstanceOf(WorkflowRunError);
    const message = (error as WorkflowRunError).message;
    expect(message).toContain("The command ended with 3");
    const body = message.slice(message.indexOf("The command ended with 3"));
    expect(body.split("\n")[0]).toBe("The command ended with 3");
    const lines = body.split("\n").slice(1);
    expect(lines).toHaveLength(20);
    expect(lines[0]).toBe("err-6");
    expect(lines[19]).toBe("err-25");

    const loud = await rejection(
      runCommandBlock(
        { subprocess },
        request({
          block: commandBlock("printf '%0600d\\n' 0; exit 2"),
        })
      )
    );
    const loudMessage = (loud as WorkflowRunError).message;
    const tail = loudMessage.slice(loudMessage.indexOf("\n") + 1).split("\n").slice(0, 1);
    expect(tail[0]).toHaveLength(500);

    const leaked = await rejection(
      runCommandBlock(
        { subprocess },
        request({
          block: commandBlock("printf '%s\\n' 'key sk-secret12345678' >&2; exit 4"),
        })
      )
    );
    const leakedMessage = (leaked as WorkflowRunError).message;
    expect(leakedMessage).toContain("The command ended with 4");
    expect(leakedMessage).toContain("[redacted]");
    expect(leakedMessage).not.toContain("sk-secret12345678");
  });

  it("timeoutMinutes falls back to 10 for a value that is not a number", () => {
    const block = (timeoutMinutes: unknown) => ({
      config: { timeoutMinutes } as Record<string, unknown>,
    });
    for (const value of [undefined, "", null, false, "abc", NaN, Infinity]) {
      expect(commandMinutes(block(value))).toBe(10);
    }
    expect(commandMinutes(block(0))).toBe(1);
    expect(commandMinutes(block(99))).toBe(99);
    expect(commandMinutes(block(900))).toBe(600);
    expect(commandMinutes(block(7.9))).toBe(7);
  });

  it("without a folder it says what is missing", async () => {
    const subprocess = service();
    for (const folder of [undefined, join(root, "missing")]) {
      const error = await rejection(
        runCommandBlock(
          { subprocess },
          request({ block: commandBlock("pwd"), ...(folder ? { folder } : { folder: undefined }) })
        )
      );
      expect(error).toBeInstanceOf(WorkflowRunError);
      expect((error as WorkflowRunError).message).toContain(
        "Choose a project with a workspace"
      );
    }
  });

  it("a cancel or the time ends the command and what it started", async () => {
    const manager = new ProcessManager();
    const slowRunner: SubprocessRunner = {
      run: (call) => manager.run({ ...call, timeoutMs: 1_000 }),
    };
    const timed = new SubprocessService({
      runner: slowRunner,
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root),
    });
    const childTimeoutFile = join(root, "child-timeout.pid");
    const timeout = await rejection(
      runCommandBlock(
        { subprocess: timed },
        request({
          block: commandBlock(
            `sleep 5 & echo $! > ${JSON.stringify(childTimeoutFile)}; wait`
          ),
          minutes: 7,
        })
      )
    );
    expect(timeout).toBeInstanceOf(WorkflowRunError);
    expect((timeout as WorkflowRunError).message).toContain(
      "The command took more than 7 minutes"
    );
    const timeoutPid = Number((await readFile(childTimeoutFile, "utf8")).trim());
    expect(Number.isInteger(timeoutPid) && timeoutPid > 0).toBe(true);
    await waitFor(() => processGone(timeoutPid), (gone) => gone, 5_000, 10);

    const pidFile = join(root, "command.pid");
    const childFile = join(root, "child.pid");
    await writeFile(pidFile, "", "utf8");
    await writeFile(childFile, "", "utf8");
    const controller = new AbortController();
    const running = service();
    const pending = runCommandBlock(
      { subprocess: running },
      request({
        block: commandBlock(
          `sleep 5 & echo $! > ${JSON.stringify(childFile)}; echo $$ > ${JSON.stringify(pidFile)}; wait`
        ),
        signal: controller.signal,
      })
    );
    await waitFor(
      async () => (await readFile(pidFile, "utf8")).trim(),
      (value) => value.length > 0,
      5_000,
      10
    );
    const pid = Number((await readFile(pidFile, "utf8")).trim());
    expect(Number.isInteger(pid)).toBe(true);
    const childPid = Number((await readFile(childFile, "utf8")).trim());
    expect(Number.isInteger(childPid) && childPid > 0).toBe(true);
    controller.abort();
    const cancelled = await rejection(pending);
    expect(cancelled).toBeInstanceOf(WorkflowRunError);
    await waitFor(() => processGone(pid), (gone) => gone, 5_000, 10);
    await waitFor(() => processGone(childPid), (gone) => gone, 5_000, 10);
  });
});

describe("WorkflowService command blocks", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("workflow-command");
    resetStudioWorkflowSingletons();
  });

  afterEach(async () => {
    resetStudioWorkflowSingletons();
    await unit.dispose();
  });

  function workflows(): WorkflowService {
    return Service.get<WorkflowService>("harness-workflows");
  }

  function sandboxed(root: string): SubprocessService {
    return new SubprocessService({
      runner: new ProcessManager(),
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root),
    });
  }

  function document(command: string, extra: Record<string, unknown> = {}) {
    return {
      nodes: [
        { id: "trigger", kind: "trigger" as const },
        {
          id: "cmd",
          kind: "command" as const,
          command,
          ...extra,
        },
        { id: "done", kind: "notify" as const, message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "cmd" },
        { from: "cmd", to: "done" },
      ],
      entry: "trigger",
    };
  }

  it("runs in the workspace of the project of the workflow", async () => {
    const workspaceId = await unit.newWorkspace("Command workspace");
    const root = await unit.registry.requireRoot(workspaceId);
    const project = await unit.projects.create({
      name: "Command project",
      key: "CMD",
      workspaceId,
    });
    const service = workflows();
    service.useSubprocess(sandboxed(root));
    const created = await service.create({
      name: "Run pwd",
      projectId: project.id,
      document: document("pwd"),
    });
    const run = await service.run(created.id, { input: "go" });
    expect(run.status).toBe("succeeded");
    expect(run.output?.trim()).toBe(await realpath(root));
  });

  it("runs in the worktree of the card of the run", async () => {
    const workspaceId = await unit.newWorkspace("Card workspace");
    const cardRoot = await mkdtemp(join(tmpdir(), "harness-workflow-command-card-"));
    await mkdir(cardRoot, { recursive: true });
    try {
      const task = await unit.tasks.create({
        title: "Card",
        projectId: (await unit.projects.create({ name: "Card project", key: "CARD", workspaceId })).id,
        workspaceId,
      });
      await unit.tasks.settle(task.id, {
        worktree: {
          path: cardRoot,
          branch: "task/card",
          base: "main",
          baseCommit: "abc123",
          workspaceId,
        },
      });
      const service = workflows();
      service.useSubprocess(sandboxed(cardRoot));
      const created = await service.create({
        name: "Run on card",
        document: document("pwd"),
      });
      const run = await service.run(created.id, {
        variables: { taskId: task.id },
      });
      expect(run.status).toBe("succeeded");
      expect(run.output?.trim()).toBe(await realpath(cardRoot));
    } finally {
      await rm(cardRoot, { recursive: true, force: true });
    }
  });

  it("without a project it says what is missing", async () => {
    const service = workflows();
    const created = await service.create({
      name: "No project",
      document: document("pwd"),
    });
    const run = (await service.run(created.id, {})) as WorkflowRunView;
    expect(run.status).toBe("failed");
    expect(run.error).toContain("Choose a project with a workspace");
  });

  it("a block with only a message answers it", async () => {
    const service = workflows();
    const created = await service.create({
      name: "Message only",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" as const },
          { id: "cmd", kind: "command" as const, message: "ran {{input}}" },
          { id: "done", kind: "notify" as const, message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "cmd" },
          { from: "cmd", to: "done" },
        ],
        entry: "trigger",
      },
    });
    const run = await service.run(created.id, { input: "hello" });
    expect(run.status).toBe("succeeded");
    expect(run.output).toBe("ran hello");
  });

  it("a person running a command is checked once", async () => {
    const workspaceId = await unit.newWorkspace("Checked workspace");
    const root = await unit.registry.requireRoot(workspaceId);
    const project = await unit.projects.create({
      name: "Checked project",
      key: "CHK",
      workspaceId,
    });
    const service = workflows();
    service.useSubprocess(sandboxed(root));
    const created = await service.create({
      name: "Checked command",
      projectId: project.id,
      document: document("true"),
    });
    let asked = 0;
    const ok = await service.run(created.id, {}, {
      approve: async () => {
        asked += 1;
      },
    });
    expect(ok.status).toBe("succeeded");
    expect(asked).toBe(1);

    await expect(
      service.run(created.id, {}, {
        approve: async () => {
          throw new WorkflowError("approval required", 401);
        },
      })
    ).rejects.toMatchObject({ code: 401 });
  });
});
