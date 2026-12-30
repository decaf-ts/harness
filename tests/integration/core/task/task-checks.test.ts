import "reflect-metadata";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ProcessManager } from "@decaf-ts/integrations";
import { TaskChecksService } from "../../../../src/backend/core/task/checks/TaskChecksService";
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
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { removeDir, tempDir, waitFor } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function passThroughResolver(
  mode: "workspace-write" | "read-only" | "danger-full-access",
  workspaceRoot: string,
  enforcement: "full" | "none" = "full"
): SandboxPolicyResolver {
  const policy = { mode, workspaceRoot };
  return {
    resolve: () => ({ ...policy }),
    confine: async (argv: string[]): Promise<SandboxConfinedArgvLike> => ({
      argv: [...argv],
      enforcement,
      denialSignatures: [],
      runnerFailureRules: [],
    }),
  };
}

function okRunner(
  calls: SubprocessRunRequest[],
  result: Partial<SubprocessRunResult> = {}
): SubprocessRunner {
  return {
    run: async (request) => {
      calls.push(request);
      return {
        stdout: "setup ok\n",
        stderr: "",
        stdoutTruncated: false,
        stderrTruncated: false,
        stdoutTotalBytes: 9,
        stderrTotalBytes: 0,
        exitCode: 0,
        signal: null,
        ...result,
      };
    },
  };
}

async function writeChecksFile(root: string, content: unknown): Promise<void> {
  await mkdir(join(root, ".harness"), { recursive: true });
  await writeFile(
    join(root, ".harness", "checks.json"),
    typeof content === "string" ? content : JSON.stringify(content),
    "utf8"
  );
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("TaskChecksService", () => {
  let unit: ScopingUnit;
  let workspaceId: string;
  let root: string;
  let service: TaskChecksService;
  let context: ToolExecutionContext;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-checks");
    workspaceId = await unit.newWorkspace("Checks workspace");
    root = await unit.registry.requireRoot(workspaceId);
    service = new TaskChecksService();
    context = {
      sessionId: "checks-session",
      workspaceRoot: root,
      workingDirectory: root,
    };
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("a file not approved runs nothing", async () => {
    await writeChecksFile(root, {
      version: 1,
      setup: "echo prepare",
      setupMinutes: 12,
      checks: [{ name: "types", run: "echo types", minutes: 5 }],
    });
    await service.save(workspaceId, {
      checks: [{ name: "stored", run: "echo stored", minutes: 1 }],
    });
    const view = await service.resolve(workspaceId, root);
    expect(view.source).toBe("file");
    expect(view.file?.approved).toBe(false);
    expect(view.checks).toEqual([]);
    expect(view.setup).toBeUndefined();
    expect(view.setupMinutes).toBe(12);
    expect(view.file?.checks).toEqual([
      { name: "types", run: "echo types", minutes: 5 },
    ]);
    expect(view.file?.setup).toBe("echo prepare");
  });

  it("a change of the file needs a new approval", async () => {
    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "types", run: "echo types", minutes: 5 }],
    });
    const first = await service.resolve(workspaceId, root);
    const firstHash = first.file!.hash;
    const approved = await service.approveFile(workspaceId, firstHash);
    expect(approved.file?.approved).toBe(true);
    expect(approved.checks).toEqual([
      { name: "types", run: "echo types", minutes: 5 },
    ]);
    await writeChecksFile(root, {
      version: 1,
      checks: [
        { name: "types", run: "echo types", minutes: 5 },
        { name: "lint", run: "echo lint", minutes: 5 },
      ],
    });
    const changed = await service.resolve(workspaceId, root);
    expect(changed.file?.hash).not.toBe(firstHash);
    expect(changed.file?.approved).toBe(false);
    expect(changed.checks).toEqual([]);
    expect(changed.file?.checks).toHaveLength(2);
  });

  it("approving an old hash is refused with 409", async () => {
    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "types", run: "echo types", minutes: 5 }],
    });
    const first = await service.resolve(workspaceId, root);
    const oldHash = first.file!.hash;
    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "lint", run: "echo lint", minutes: 5 }],
    });
    const error = await rejection(service.approveFile(workspaceId, oldHash));
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);
  });

  it("every check runs, also after a failure, and the tail has the last 20 lines", async () => {
    const runner = okRunner([]);
    const subprocess = new SubprocessService({
      runner: new ProcessManager(),
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root),
    });
    service.useSubprocess(subprocess);
    const results = await service.run(
      root,
      [
        { name: "fails", run: "echo first; echo second; exit 3", minutes: 1 },
        {
          name: "many",
          run: "for i in $(seq 1 25); do echo line-$i; done",
          minutes: 1,
        },
        {
          name: "long",
          run: "printf '%0600d\\n' 0",
          minutes: 1,
        },
      ],
      context,
      { workspaceId }
    );
    expect(results.map((result) => result.name)).toEqual([
      "fails",
      "many",
      "long",
    ]);
    expect(results[0]!.result).toBe("fail");
    expect(results[0]!.tail).toBe("first\nsecond");
    expect(results[1]!.result).toBe("pass");
    const lines = results[1]!.tail.split("\n");
    expect(lines).toHaveLength(20);
    expect(lines[0]).toBe("line-6");
    expect(lines[19]).toBe("line-25");
    expect(results[2]!.result).toBe("pass");
    expect(results[2]!.tail.split("\n")[0]).toHaveLength(500);
    expect(runner).toBeDefined();
  });

  it("a check past its time is a timeout and its process is gone", async () => {
    const manager = new ProcessManager();
    const runner: SubprocessRunner = {
      run: (request) => manager.run({ ...request, timeoutMs: 120 }),
    };
    const subprocess = new SubprocessService({
      runner,
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root),
    });
    service.useSubprocess(subprocess);
    const pidFile = join(root, "check.pid");
    const results = await service.run(
      root,
      [
        {
          name: "slow",
          run: `echo $$ > ${JSON.stringify(pidFile)}; sleep 5`,
          minutes: 1,
        },
      ],
      context,
      { workspaceId }
    );
    expect(results[0]!.result).toBe("timeout");
    const pid = Number((await readFile(pidFile, "utf8")).trim());
    expect(Number.isInteger(pid)).toBe(true);
    await waitFor(
      () => {
        try {
          process.kill(pid, 0);
          return false;
        } catch {
          return true;
        }
      },
      (gone) => gone === true,
      5000,
      20
    );
    await manager.dispose();
  });

  it("a wrong file says why and runs nothing", async () => {
    await writeChecksFile(root, "{ not json");
    const broken = await service.resolve(workspaceId, root);
    expect(broken.source).toBe("file");
    expect(broken.checks).toEqual([]);
    expect(broken.file?.approved).toBe(false);
    expect(broken.file?.error).toContain("not valid JSON");
    expect(broken.file?.checks).toEqual([]);

    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "types", run: "echo ok", minutes: 5, extra: true }],
    });
    const unknown = await service.resolve(workspaceId, root);
    expect(unknown.file?.error).toContain("extra");
    expect(unknown.checks).toEqual([]);

    const badSave = await rejection(
      service.save(workspaceId, { checks: "not a list" })
    );
    expect(badSave).toBeInstanceOf(Error);
    expect((badSave as Error).message).toContain("checks");
    const badName = await rejection(
      service.save(workspaceId, {
        checks: [{ name: "Not Valid", run: "true", minutes: 1 }],
      })
    );
    expect((badName as Error).message).toContain("checks[0].name");
  });

  it("a link in the place of the file is refused", async () => {
    const outside = await tempDir("harness-checks-link-");
    const target = join(outside, "checks.json");
    await writeFile(
      target,
      JSON.stringify({
        version: 1,
        checks: [{ name: "types", run: "echo ok", minutes: 5 }],
      }),
      "utf8"
    );
    await mkdir(join(root, ".harness"), { recursive: true });
    await symlink(target, join(root, ".harness", "checks.json"));
    const view = await service.resolve(workspaceId, root);
    expect(view.source).toBe("file");
    expect(view.checks).toEqual([]);
    expect(view.file?.approved).toBe(false);
    expect(view.file?.error).toContain("link");
    await removeDir(outside);
  });

  it("the setup comes from the lock file, and is not run in the folder of the person", async () => {
    const calls: SubprocessRunRequest[] = [];
    const subprocess = new SubprocessService({
      runner: okRunner(calls),
      timeoutMs: 7_200_000,
    });
    service.useSubprocess(subprocess);
    await writeFile(join(root, "package.json"), "{}", "utf8");
    await writeFile(join(root, "package-lock.json"), "{}", "utf8");
    const personView = await service.resolve(workspaceId, root);
    const inPerson = await service.setup(personView, root, context, { workspaceId });
    expect(inPerson).toBeUndefined();
    expect(calls).toHaveLength(0);

    const taskFolder = await tempDir("harness-checks-setup-");
    await writeFile(join(taskFolder, "package.json"), "{}", "utf8");
    await writeFile(join(taskFolder, "yarn.lock"), "", "utf8");
    await writeFile(join(taskFolder, "pnpm-lock.yaml"), "", "utf8");
    const result = await service.setup(personView, taskFolder, context, { workspaceId });
    expect(result?.result).toBe("pass");
    expect(result?.name).toBe("setup");
    expect(calls[0]!.argv).toEqual([
      "bash",
      "-lc",
      "pnpm install --frozen-lockfile",
    ]);
    await removeDir(taskFolder);

    const npmFolder = await tempDir("harness-checks-npm-");
    await writeFile(join(npmFolder, "package.json"), "{}", "utf8");
    await writeFile(join(npmFolder, "package-lock.json"), "{}", "utf8");
    calls.length = 0;
    await service.setup(personView, npmFolder, context, { workspaceId });
    expect(calls[0]!.argv).toEqual(["bash", "-lc", "npm ci"]);
    await removeDir(npmFolder);
  });

  it("a command may take more than ten minutes", async () => {
    const calls: SubprocessRunRequest[] = [];
    const subprocess = new SubprocessService({
      runner: okRunner(calls),
      timeoutMs: 7_200_000,
    });
    const stop = service.useSubprocess(subprocess);
    const results = await service.run(
      root,
      [{ name: "long", run: "echo long", minutes: 15 }],
      context,
      { workspaceId }
    );
    expect(results[0]!.result).toBe("pass");
    expect(calls[0]!.timeoutMs).toBe(15 * 60_000);
    stop();
    const none = await service.run(
      root,
      [{ name: "none", run: "echo none", minutes: 1 }],
      context,
      { workspaceId }
    );
    expect(none[0]!.result).toBe("fail");
    expect(none[0]!.tail).toContain("subprocess");
  });

  it("a refused isolation is a fail whose tail says so", async () => {
    const subprocess = new SubprocessService({
      runner: okRunner([]),
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root, "none"),
    });
    service.useSubprocess(subprocess);
    const results = await service.run(
      root,
      [{ name: "confined", run: "echo hi", minutes: 1 }],
      context,
      { workspaceId }
    );
    expect(results[0]!.result).toBe("fail");
    expect(results[0]!.tail.toLowerCase()).toContain("sandbox");
  });
});
