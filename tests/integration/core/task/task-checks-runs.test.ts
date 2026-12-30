import "reflect-metadata";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ModelService, Repository, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { ProcessManager, ProcessTimeoutError } from "@decaf-ts/integrations";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { TaskChecksService } from "../../../../src/backend/core/task/checks/TaskChecksService";
import {
  WorkspaceCheckRun,
  WorkspaceChecks,
} from "../../../../src/backend/core/task/checks/models";
import { TaskError, TaskTransitionError } from "../../../../src/backend/core/task/errors";
import type {
  SandboxConfinedArgvLike,
  SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import { SubprocessService } from "../../../../src/backend/core/tools/SubprocessService";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { WORKSPACE_REGISTRY_CHANNEL } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { removeDir, sleep, waitFor } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function passThroughResolver(
  mode: "workspace-write" | "read-only" | "danger-full-access",
  workspaceRoot: string
): SandboxPolicyResolver {
  const policy = { mode, workspaceRoot };
  return {
    resolve: () => ({ ...policy }),
    confine: async (argv: string[]): Promise<SandboxConfinedArgvLike> => ({
      argv: [...argv],
      enforcement: "full",
      denialSignatures: [],
      runnerFailureRules: [],
    }),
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

/** Drops the ModelService and Repository singletons of the checks models between tests. */
function resetChecksSingletons(): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  for (const key of [
    "harness-task-checks",
    "WorkspaceChecksService",
    "WorkspaceCheckRunService",
  ]) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) {
    if (
      key.startsWith("harness_workspace_checks") ||
      key.startsWith("harness_workspace_check_runs")
    ) {
      delete repositories[key];
    }
  }
}

async function writeChecksFile(root: string, content: unknown): Promise<void> {
  await mkdir(join(root, ".harness"), { recursive: true });
  await writeFile(
    join(root, ".harness", "checks.json"),
    typeof content === "string" ? content : JSON.stringify(content),
    "utf8"
  );
}

describe("TaskChecksService runs", () => {
  let unit: ScopingUnit;
  let workspaceId: string;
  let root: string;
  let service: TaskChecksService;
  let manager: ProcessManager;
  let context: ToolExecutionContext;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-checks-runs");
    resetChecksSingletons();
    workspaceId = await unit.newWorkspace("Checks runs");
    root = await unit.registry.requireRoot(workspaceId);
    service = new TaskChecksService();
    manager = new ProcessManager();
    const subprocess = new SubprocessService({
      runner: manager,
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root),
    });
    service.useSubprocess(subprocess);
    context = {
      sessionId: "checks-session",
      workspaceRoot: root,
      workingDirectory: root,
      signal: new AbortController().signal,
    };
  });

  afterEach(async () => {
    await manager.dispose();
    await unit.dispose();
    resetChecksSingletons();
  });

  async function finishRun(
    ws: string,
    name?: string,
    timeoutMs = 10_000
  ): Promise<any[]> {
    await waitFor(
      async () => {
        const page = await service.page(ws, { limit: 600 });
        const rows = page.rows.filter((row) =>
          name === undefined ? true : row.name === name
        );
        return rows.length > 0 && rows.every((row) => row.result !== "running")
          ? rows
          : undefined;
      },
      (rows) => rows !== undefined,
      timeoutMs,
      20
    );
    return (await service.page(ws, { limit: 600 })).rows;
  }

  it("a run is there while it runs, and has its result after", async () => {
    await service.save(workspaceId, {
      checks: [
        { name: "slow", run: "sleep 0.4; echo done", minutes: 1 },
      ],
    });
    const started = await service.runNow(workspaceId, undefined);
    expect(started).toEqual({ names: ["slow"] });
    await waitFor(
      async () => service.page(workspaceId, {}),
      (page: any) => page.rows[0]?.result === "running",
      5_000,
      10
    );
    const view = await service.view(workspaceId);
    expect(view.running).toEqual({ names: ["slow"], current: "slow" });
    const rows = await finishRun(workspaceId, "slow");
    expect(rows[0]).toMatchObject({
      workspaceId,
      place: "workspace",
      name: "slow",
      command: "sleep 0.4; echo done",
      result: "pass",
      cut: false,
    });
    expect(typeof rows[0].seconds).toBe("number");
    const log = await service.runLog(workspaceId, rows[0].id);
    expect(log).toEqual({ log: "done\n", cut: false });
    expect((await service.view(workspaceId)).running).toBeUndefined();
  });

  it("keeps the last 65,536 characters and says that it was cut", async () => {
    await service.save(workspaceId, {
      checks: [
        {
          name: "big",
          run: "head -c 200000 /dev/zero | tr '\\0' a; printf END",
          minutes: 1,
        },
      ],
    });
    await service.runNow(workspaceId, undefined);
    const rows = await finishRun(workspaceId, "big");
    expect(rows[0].result).toBe("pass");
    expect(rows[0].cut).toBe(true);
    const { log, cut } = await service.runLog(workspaceId, rows[0].id);
    expect(cut).toBe(true);
    expect(log).toHaveLength(65536);
    expect(log.endsWith("END")).toBe(true);
  });

  it("a secret is not in the log, also at the cut", async () => {
    await service.save(workspaceId, {
      checks: [
        {
          name: "secret",
          run: "printf 'token=supersecretvalue\\n'; printf 'password='; head -c 70000 /dev/zero | tr '\\0' b",
          minutes: 1,
        },
        {
          name: "cut-secret",
          run: "head -c 70000 /dev/zero | tr '\\0' a; printf '\\npassword=supersecret\\n'",
          minutes: 1,
        },
      ],
    });
    await service.runNow(workspaceId, ["secret", "cut-secret"]);
    const rows = await finishRun(workspaceId, "cut-secret");
    const secretRow = rows.find((row) => row.name === "secret")!;
    const cutRow = rows.find((row) => row.name === "cut-secret")!;
    const first = await service.runLog(workspaceId, secretRow.id);
    expect(first.log).toContain("token=[redacted]");
    expect(first.log).toContain("password=[redacted]");
    expect(first.log).not.toContain("supersecret");
    expect(/b{20}/.test(first.log)).toBe(false);
    const second = await service.runLog(workspaceId, cutRow.id);
    expect(second.cut).toBe(true);
    expect(second.log).toContain("password=[redacted]");
    expect(second.log).not.toContain("supersecret");
  });

  it("two asks at once start one", async () => {
    await service.save(workspaceId, {
      checks: [{ name: "slow", run: "sleep 0.4; echo ok", minutes: 1 }],
    });
    const results = await Promise.allSettled([
      service.runNow(workspaceId, undefined),
      service.runNow(workspaceId, undefined),
    ]);
    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(TaskTransitionError);
    expect((rejected[0]!.reason as TaskTransitionError).code).toBe(409);
    expect((rejected[0]!.reason as Error).message).toContain(
      "The checks of this workspace are running"
    );
    await finishRun(workspaceId, "slow");
    const page = await service.page(workspaceId, { limit: 600 });
    expect(page.rows).toHaveLength(1);
  });

  it("runs only the names given, one after the other, never the setup", async () => {
    await service.save(workspaceId, {
      setup: "touch setup-ran.txt",
      checks: [
        { name: "one", run: "pwd > where.txt; echo one >> order.txt", minutes: 1 },
        { name: "two", run: "echo two >> order.txt", minutes: 1 },
        { name: "three", run: "echo three >> order.txt", minutes: 1 },
      ],
    });
    const started = await service.runNow(workspaceId, ["one", "two"]);
    expect(started).toEqual({ names: ["one", "two"] });
    await finishRun(workspaceId, "two");
    await waitFor(
      async () => (await service.page(workspaceId, { limit: 600 })).rows,
      (rows: any[]) => rows.length === 2 && rows.every((row) => row.result !== "running"),
      10_000,
      20
    );
    const rows = (await service.page(workspaceId, { limit: 600 })).rows;
    expect(rows.map((row) => row.name).sort()).toEqual(["one", "two"]);
    const order = await readFile(join(root, "order.txt"), "utf8");
    expect(order).toBe("one\ntwo\n");
    const where = (await readFile(join(root, "where.txt"), "utf8")).trim();
    expect(where).toBe(await unit.registry.requireRoot(workspaceId));
    await expect(readFile(join(root, "setup-ran.txt"), "utf8")).rejects.toThrow();
    const unknown = await rejection(service.runNow(workspaceId, ["nope"]));
    expect(unknown).toBeInstanceOf(TaskError);
    expect((unknown as TaskError).code).toBe(400);
    expect((unknown as Error).message).toContain('Unknown check "nope"');
  });

  it("a file changed after its approval runs nothing", async () => {
    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "types", run: "echo ok", minutes: 1 }],
    });
    const first = await service.resolve(workspaceId, root);
    await service.approveFile(workspaceId, first.file!.hash);
    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "lint", run: "echo lint", minutes: 1 }],
    });
    const changed = await rejection(service.runNow(workspaceId, undefined));
    expect(changed).toBeInstanceOf(TaskTransitionError);
    expect((changed as Error).message).toContain(
      "The checks of the repository wait for your approval"
    );
    await writeChecksFile(root, "{ not json");
    const wrong = await rejection(service.runNow(workspaceId, undefined));
    expect((wrong as Error).message).toContain("The file of the checks is wrong:");
    await removeDir(join(root, ".harness"));
    const none = await rejection(service.runNow(workspaceId, undefined));
    expect((none as Error).message).toContain("This workspace has no checks");
    expect((await service.page(workspaceId, {})).total).toBe(0);
  });

  it("stop ends the present one and starts no other", async () => {
    await service.save(workspaceId, {
      checks: [
        { name: "first", run: "echo started > started.txt; sleep 5", minutes: 1 },
        { name: "second", run: "echo second > second.txt", minutes: 1 },
      ],
    });
    await service.runNow(workspaceId, undefined);
    await waitFor(
      async () => readFile(join(root, "started.txt"), "utf8").catch(() => ""),
      (text: string) => text.includes("started"),
      5_000,
      10
    );
    const stopping = await service.stop(workspaceId);
    expect(stopping).toEqual({ stopped: 2 });
    expect(await service.stop(workspaceId)).toEqual({ stopped: 0 });
    const rows = await finishRun(workspaceId, "first");
    expect(rows[0].result).toBe("stopped");
    await sleep(150);
    const page = await service.page(workspaceId, { limit: 600 });
    expect(page.rows.map((row) => row.name)).toEqual(["first"]);
    await expect(readFile(join(root, "second.txt"), "utf8")).rejects.toThrow();
  });

  it("a service made again leaves what ran as stopped and runs nothing", async () => {
    await service.save(workspaceId, {
      checks: [{ name: "types", run: "echo ok", minutes: 1 }],
    });
    const runs = ModelService.forModel<WorkspaceCheckRun, ModelService<WorkspaceCheckRun>>(
      WorkspaceCheckRun
    );
    const left = await runs.create(
      new WorkspaceCheckRun({
        id: "left-running",
        workspaceId,
        place: "workspace",
        name: "types",
        command: "echo ok",
        result: "running",
        startedAt: Date.now(),
      })
    );
    expect(left.result).toBe("running");
    const again = new TaskChecksService();
    await again.recover();
    const rows = await again.page(workspaceId, { limit: 600 });
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ id: "left-running", result: "stopped" });
    const log = await again.runLog(workspaceId, "left-running");
    expect(log).toEqual({ log: "", cut: false });
  });

  it("keeps 20 of each name in each place, and the runs of tasks never take away the last one of the person", async () => {
    const checks = [{ name: "fast", run: "echo fast", minutes: 1 }];
    const personIds: string[] = [];
    for (let index = 0; index < 22; index += 1) {
      const [result] = await service.run(root, checks, context, { workspaceId });
      personIds.push(result!.runId);
    }
    let page = await service.page(workspaceId, { limit: 600 });
    expect(page.total).toBe(20);
    expect(page.rows.map((row) => row.id)).not.toContain(personIds[0]);
    expect(page.rows.map((row) => row.id)).toContain(personIds[21]);
    for (let index = 0; index < 21; index += 1) {
      await service.run(root, checks, context, { workspaceId, taskId: "task-1" });
    }
    page = await service.page(workspaceId, { limit: 600 });
    expect(page.total).toBe(40);
    const person = page.rows.filter((row) => row.place === "workspace");
    const task = page.rows.filter((row) => row.place === "task");
    expect(person).toHaveLength(20);
    expect(task).toHaveLength(20);
    expect(person.map((row) => row.id)).toContain(personIds[21]);
    expect(task.every((row) => row.taskId === "task-1")).toBe(true);
  });

  it("the pages: newest first, the total, a page after the last one", async () => {
    const checks = Array.from({ length: 25 }, (_, index) => ({
      name: `c${String(index + 1).padStart(2, "0")}`,
      run: "sleep 0.005",
      minutes: 1,
    }));
    await service.run(root, checks, context, { workspaceId });
    const first = await service.page(workspaceId, {});
    expect(first.total).toBe(25);
    expect(first.rows).toHaveLength(10);
    expect(first.rows.every((row) => !("log" in row))).toBe(true);
    for (let index = 0; index < first.rows.length - 1; index += 1) {
      const current = first.rows[index]!;
      const next = first.rows[index + 1]!;
      expect(current.startedAt).toBeGreaterThanOrEqual(next.startedAt);
    }
    const second = await service.page(workspaceId, { page: 2 });
    expect(second.total).toBe(25);
    expect(second.rows).toHaveLength(10);
    const third = await service.page(workspaceId, { page: 3 });
    expect(third.total).toBe(25);
    expect(third.rows).toHaveLength(5);
    const after = await service.page(workspaceId, { page: 4 });
    expect(after).toEqual({ rows: [], total: 25 });
    for (const query of [
      { page: "x" },
      { page: 0 },
      { limit: 0 },
      { limit: 601 },
      { limit: "1.5" },
    ]) {
      const error = await rejection(service.page(workspaceId, query));
      expect(error).toBeInstanceOf(TaskError);
      expect((error as TaskError).code).toBe(400);
    }
  });

  it("the log of another workspace is 404", async () => {
    const other = await unit.newWorkspace("Other");
    await service.save(workspaceId, {
      checks: [{ name: "types", run: "echo mine", minutes: 1 }],
    });
    const [result] = await service.run(
      root,
      [{ name: "types", run: "echo mine", minutes: 1 }],
      context,
      { workspaceId }
    );
    const own = await service.runLog(workspaceId, result!.runId);
    expect(own.log).toBe("mine\n");
    const foreign = await rejection(service.runLog(other, result!.runId));
    expect(foreign).toBeInstanceOf(TaskError);
    expect((foreign as TaskError).code).toBe(404);
    const missing = await rejection(service.runLog(workspaceId, "nope"));
    expect((missing as TaskError).code).toBe(404);
  });

  it("a workspace that leaves takes its runs, and the thread of a task stays", async () => {
    const gone = await unit.newWorkspace("Gone");
    const goneRoot = await unit.registry.requireRoot(gone);
    await service.save(gone, {
      setup: "echo setup",
      checks: [{ name: "types", run: "echo gone", minutes: 1 }],
    });
    const task = await unit.tasks.create({ title: "Kept thread", workspaceId: gone });
    const said = await unit.tasks.say({
      taskId: task.id,
      kind: "check",
      author: "program",
      text: "tail",
      facts: { name: "types", result: "pass", seconds: 1 },
    });
    await service.run(goneRoot, [{ name: "types", run: "echo gone", minutes: 1 }], context, {
      workspaceId: gone,
      taskId: task.id,
    });
    await service.run(goneRoot, [{ name: "types", run: "echo gone", minutes: 1 }], context, {
      workspaceId: gone,
    });
    expect((await service.page(gone, { limit: 600 })).total).toBe(2);
    const bus = Service.get<EventBus>("harness-event-bus");
    const changed: string[] = [];
    const stop = service.onChange((id) => changed.push(id));
    const dispatched = bus.dispatch(WORKSPACE_REGISTRY_CHANNEL, {
      type: "remove",
      workspaceId: gone,
    }) as Promise<unknown>;
    expect(dispatched).toBeDefined();
    await waitFor(
      async () => (await service.page(gone, { limit: 600 })).total,
      (total: number) => total === 0,
      5_000,
      10
    );
    const stored = await ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks)
      .read(gone)
      .catch(() => undefined);
    expect(stored).toBeUndefined();
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.some((row) => row.id === said.id && row.text === "tail")).toBe(true);
    await waitFor(
      async () => changed.includes(gone),
      (found: boolean) => found,
      2_000,
      10
    );
    stop();
  });

  it("a workspace that leaves stops the command that runs there", async () => {
    const gone = await unit.newWorkspace("Leaving with a run");
    const goneRoot = await unit.registry.requireRoot(gone);
    await service.save(gone, {
      checks: [
        {
          name: "slow",
          run: "echo started > started.txt; sleep 0.8; echo finished > finished.txt",
          minutes: 1,
        },
      ],
    });
    const changed: string[] = [];
    const stopWatch = service.onChange((id) => changed.push(id));
    const started = await service.runNow(gone, undefined);
    expect(started).toEqual({ names: ["slow"] });
    await waitFor(
      async () => readFile(join(goneRoot, "started.txt"), "utf8").catch(() => ""),
      (text: string) => text.includes("started"),
      5_000,
      20
    );
    const bus = Service.get<EventBus>("harness-event-bus");
    expect(await unit.registry.delete(gone)).toBe(true);
    await bus.dispatch(WORKSPACE_REGISTRY_CHANNEL, {
      type: "remove",
      workspaceId: gone,
    });
    await waitFor(
      async () => changed.includes(gone),
      (found: boolean) => found,
      5_000,
      10
    );
    await waitFor(
      async () => {
        const rows = await ModelService.forModel<
          WorkspaceCheckRun,
          ModelService<WorkspaceCheckRun>
        >(WorkspaceCheckRun).findBy("workspaceId", gone);
        return rows.length;
      },
      (count: number) => count === 0,
      5_000,
      20
    );
    await sleep(1_200);
    expect(
      await readFile(join(goneRoot, "finished.txt"), "utf8").catch(() => "")
    ).toBe("");
    stopWatch();
  });

  it("a timeout keeps stdout and stderr after a blank line", async () => {
    const timeout = new ProcessTimeoutError({
      processId: "token",
      owner: "checks-session",
      argv: ["bash", "-lc", "echo out; echo err >&2"],
      cwd: root,
      timeoutMs: 120,
      exitCode: null,
      signal: "SIGTERM",
      output: {
        stdout: "out",
        stderr: "err\n",
        stdoutTruncated: false,
        stderrTruncated: false,
        stdoutTotalBytes: 3,
        stderrTotalBytes: 4,
        stdoutRetainedBytes: 3,
        stderrRetainedBytes: 4,
      },
    });
    const subprocess = new SubprocessService({
      runner: {
        run: async () => {
          throw timeout;
        },
      },
      timeoutMs: 7_200_000,
      sandbox: passThroughResolver("workspace-write", root),
    });
    service.useSubprocess(subprocess);
    const [result] = await service.run(
      root,
      [{ name: "slow", run: "echo out; echo err >&2; sleep 5", minutes: 1 }],
      context,
      { workspaceId }
    );
    expect(result!.result).toBe("timeout");
    const log = await service.runLog(workspaceId, result!.runId);
    expect(log).toEqual({ log: "out\n\nerr\n", cut: false });
  });

  it("a copy of the repository uses the checks of the main one, and its own when it has them", async () => {
    const copy = await unit.newWorkspace("Copy");
    const copyRoot = await unit.registry.requireRoot(copy);
    const other = await unit.newWorkspace("Other copy");
    const otherRoot = await unit.registry.requireRoot(other);
    const folderOf = new Map<string, string>([
      [copyRoot, root],
      [otherRoot, root],
    ]);
    const stop = service.useMainFolder(async (folder) => folderOf.get(folder));
    await service.save(workspaceId, {
      setup: "npm ci",
      checks: [{ name: "main-check", run: "echo main", minutes: 1 }],
    });
    const copyView = await service.view(copy);
    expect(copyView.ownerWorkspaceId).toBe(workspaceId);
    expect(copyView.source).toBe("stored");
    expect(copyView.checks).toEqual([
      { name: "main-check", run: "echo main", minutes: 1 },
    ]);
    expect(copyView.setup).toBe("npm ci");
    await ModelService.forModel<WorkspaceChecks, ModelService<WorkspaceChecks>>(
      WorkspaceChecks
    ).create(
      new WorkspaceChecks({
        id: copy,
        setupMinutes: 30,
        checks: [{ name: "copy-check", run: "echo copy", minutes: 1 }],
        updatedAt: Date.now(),
      })
    );
    const ownView = await service.view(copy);
    expect(ownView.ownerWorkspaceId).toBe(copy);
    expect(ownView.source).toBe("stored");
    expect(ownView.checks).toEqual([
      { name: "copy-check", run: "echo copy", minutes: 1 },
    ]);
    const main = await service.view(workspaceId);
    expect(main.ownerWorkspaceId).toBe(workspaceId);
    expect(main.checks).toEqual([
      { name: "main-check", run: "echo main", minutes: 1 },
    ]);
    stop();
    const outside = await service.view(other);
    expect(outside.ownerWorkspaceId).toBe(other);
    expect(outside.source).toBe("none");
    expect(outside.checks).toEqual([]);
  });

  it("approving the file of a copy leaves the one of the main copy approved", async () => {
    const copy = await unit.newWorkspace("Copy");
    const copyRoot = await unit.registry.requireRoot(copy);
    const same = await unit.newWorkspace("Same copy");
    const sameRoot = await unit.registry.requireRoot(same);
    const folderOf = new Map<string, string>([
      [copyRoot, root],
      [sameRoot, root],
    ]);
    const stop = service.useMainFolder(async (folder) => folderOf.get(folder));
    await service.save(workspaceId, {
      setup: "npm ci",
      checks: [{ name: "main-check", run: "echo main", minutes: 1 }],
    });
    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "main-file", run: "echo main", minutes: 1 }],
    });
    const mainFile = await service.resolve(workspaceId, root);
    await service.approveFile(workspaceId, mainFile.file!.hash);
    const approvedMain = await service.view(workspaceId);
    expect(approvedMain.file?.approved).toBe(true);
    const mainRow = await ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks).read(workspaceId);
    expect(mainRow.approvedFileHash).toBe(mainFile.file!.hash);
    await writeChecksFile(copyRoot, {
      version: 1,
      checks: [{ name: "copy-file", run: "echo copy", minutes: 1 }],
    });
    const copyFile = await service.resolve(copy, copyRoot);
    expect(copyFile.ownerWorkspaceId).toBe(workspaceId);
    expect(copyFile.file?.approved).toBe(false);
    const approvedCopy = await service.approveFile(copy, copyFile.file!.hash);
    expect(approvedCopy.ownerWorkspaceId).toBe(copy);
    expect(approvedCopy.file?.approved).toBe(true);
    expect(approvedCopy.checks).toEqual([
      { name: "copy-file", run: "echo copy", minutes: 1 },
    ]);
    const stillMain = await service.view(workspaceId);
    expect(stillMain.file?.approved).toBe(true);
    expect(stillMain.file?.hash).toBe(mainFile.file!.hash);
    expect(stillMain.checks).toEqual([
      { name: "main-file", run: "echo main", minutes: 1 },
    ]);
    const mainAfter = await ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks).read(workspaceId);
    expect(mainAfter.approvedFileHash).toBe(mainFile.file!.hash);
    expect(mainAfter.checks).toEqual([
      { name: "main-check", run: "echo main", minutes: 1 },
    ]);
    const copyRow = await ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks).read(copy);
    expect(copyRow).toMatchObject({
      id: copy,
      setup: "npm ci",
      approvedFileHash: copyFile.file!.hash,
      checks: [{ name: "main-check", run: "echo main", minutes: 1 }],
    });
    await writeChecksFile(sameRoot, {
      version: 1,
      checks: [{ name: "main-file", run: "echo main", minutes: 1 }],
    });
    await service.approveFile(same, mainFile.file!.hash);
    expect((await service.view(same)).ownerWorkspaceId).toBe(workspaceId);
    const sameRow = await ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks)
      .read(same)
      .catch(() => undefined);
    expect(sameRow).toBeUndefined();
    stop();
  });

  it("a store that fails does not change a result", async () => {
    (service as unknown as { runs: () => never }).runs = () => {
      throw new Error("store down");
    };
    const results = await service.run(
      root,
      [{ name: "types", run: "echo hi", minutes: 1 }],
      context,
      { workspaceId }
    );
    expect(results).toHaveLength(1);
    expect(results[0]!.result).toBe("pass");
    expect(results[0]!.tail).toBe("hi");
    expect(typeof results[0]!.runId).toBe("string");
  });

  it("two savings of what was read once keep the first and refuse the second", async () => {
    const first = await service.save(workspaceId, {
      checks: [{ name: "one", run: "echo one", minutes: 1 }],
    });
    expect(typeof first.updatedAt).toBe("number");
    const readAt = first.updatedAt!;
    const results = await Promise.allSettled([
      service.save(workspaceId, {
        checks: [{ name: "two-a", run: "echo two a", minutes: 1 }],
        updatedAt: readAt,
      }),
      service.save(workspaceId, {
        checks: [{ name: "two-b", run: "echo two b", minutes: 1 }],
        updatedAt: readAt,
      }),
    ]);
    const fulfilled = results.filter(
      (entry): entry is PromiseFulfilledResult<any> =>
        entry.status === "fulfilled"
    );
    const rejected = results.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(TaskTransitionError);
    expect((rejected[0]!.reason as TaskTransitionError).code).toBe(409);
    expect((rejected[0]!.reason as Error).message).toContain(
      "The checks changed meanwhile"
    );
    const stored = await service.view(workspaceId);
    expect(stored.checks).toEqual(fulfilled[0]!.value.checks);
    expect(stored.updatedAt).toBeGreaterThan(readAt);
    const next = await service.save(workspaceId, {
      checks: [{ name: "three", run: "echo three", minutes: 1 }],
    });
    expect(next.updatedAt).toBeGreaterThan(stored.updatedAt!);
  });
});
