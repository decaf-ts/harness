import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { ModelService, Repository } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { ProcessManager } from "@decaf-ts/integrations";
import { TaskChecksService } from "../../../../src/backend/core/task/checks/TaskChecksService";
import { WorkspaceChecks } from "../../../../src/backend/core/task/checks/models";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import type {
  SandboxConfinedArgvLike,
  SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import { SubprocessService } from "../../../../src/backend/core/tools/SubprocessService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { removeDir, tempDir, waitFor } from "../../../unit/core/tools/support";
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

describe("TaskChecksService checks file", () => {
  let unit: ScopingUnit;
  let workspaceId: string;
  let root: string;
  let service: TaskChecksService;
  let manager: ProcessManager;
  const extra: string[] = [];

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-checks-file");
    resetChecksSingletons();
    workspaceId = await unit.newWorkspace("Checks file");
    root = await unit.registry.requireRoot(workspaceId);
    service = new TaskChecksService();
    manager = new ProcessManager();
    service.useSubprocess(
      new SubprocessService({
        runner: manager,
        timeoutMs: 7_200_000,
        sandbox: passThroughResolver("workspace-write", root),
      })
    );
  });

  afterEach(async () => {
    await manager.dispose();
    await unit.dispose();
    await Promise.all(extra.splice(0).map((dir) => removeDir(dir)));
    resetChecksSingletons();
  });

  async function newWorkspace(title: string): Promise<string> {
    return unit.newWorkspace(title);
  }

  it("writes what is stored, and it may run at once", async () => {
    const stored = {
      checks: [{ name: "lint", run: "echo lint-ok", minutes: 1 }],
    };
    await service.save(workspaceId, {
      setup: "npm ci",
      setupMinutes: 20,
      ...stored,
    });
    const view = await service.writeFile(workspaceId);
    const text = await readFile(
      join(root, ".harness", "checks.json"),
      "utf8"
    );
    expect(text).toBe(
      `${JSON.stringify(
        {
          version: 1,
          setup: "npm ci",
          setupMinutes: 20,
          checks: stored.checks,
        },
        null,
        2
      )}\n`
    );
    const hash = createHash("sha256").update(text, "utf8").digest("hex");
    expect(view.source).toBe("file");
    expect(view.setup).toBe("npm ci");
    expect(view.checks).toEqual(stored.checks);
    expect(view.file).toMatchObject({ hash, approved: true });
    const row = await ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks).read(workspaceId);
    expect(row.approvedFileHash).toBe(hash);

    const started = await service.runNow(workspaceId, undefined);
    expect(started).toEqual({ names: ["lint"] });
    await waitFor(
      async () => service.page(workspaceId, {}),
      (page: any) =>
        page.rows.length === 1 && page.rows[0].result === "pass",
      10_000,
      20
    );
  });

  it("an existing file is not touched, a link neither", async () => {
    await service.save(workspaceId, {
      checks: [{ name: "lint", run: "echo lint", minutes: 1 }],
    });
    await writeChecksFile(root, "keep me");
    const existing = await rejection(service.writeFile(workspaceId));
    expect(existing).toBeInstanceOf(TaskTransitionError);
    expect((existing as TaskTransitionError).code).toBe(409);
    expect((existing as Error).message).toContain(
      "The file .harness/checks.json already exists"
    );
    expect(
      await readFile(join(root, ".harness", "checks.json"), "utf8")
    ).toBe("keep me");

    const linked = await newWorkspace("Linked file");
    const linkedRoot = await unit.registry.requireRoot(linked);
    await service.save(linked, {
      checks: [{ name: "lint", run: "echo lint", minutes: 1 }],
    });
    await mkdir(join(linkedRoot, ".harness"), { recursive: true });
    const target = join(linkedRoot, "target.json");
    await symlink(target, join(linkedRoot, ".harness", "checks.json"));
    const linkError = await rejection(service.writeFile(linked));
    expect(linkError).toBeInstanceOf(TaskTransitionError);
    expect((linkError as Error).message).toContain(
      "The file .harness/checks.json already exists"
    );
    expect(
      (await lstat(join(linkedRoot, ".harness", "checks.json"))).isSymbolicLink()
    ).toBe(true);
    await expect(readFile(target, "utf8")).rejects.toThrow();
  });

  it("a folder .harness that is a link is refused", async () => {
    await service.save(workspaceId, {
      checks: [{ name: "lint", run: "echo lint", minutes: 1 }],
    });
    const outside = await tempDir("harness-checks-outside-");
    extra.push(outside);
    await symlink(outside, join(root, ".harness"));
    const error = await rejection(service.writeFile(workspaceId));
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);
    expect((error as Error).message).toContain(
      "The folder .harness is not a real folder"
    );
    expect(await readdir(outside)).toEqual([]);

    const plainFile = await newWorkspace("Plain file");
    const plainRoot = await unit.registry.requireRoot(plainFile);
    await service.save(plainFile, {
      checks: [{ name: "lint", run: "echo lint", minutes: 1 }],
    });
    await writeFile(join(plainRoot, ".harness"), "not a folder", "utf8");
    const notFolder = await rejection(service.writeFile(plainFile));
    expect(notFolder).toBeInstanceOf(TaskTransitionError);
    expect((notFolder as Error).message).toContain(
      "The folder .harness is not a real folder"
    );
    expect(await readFile(join(plainRoot, ".harness"), "utf8")).toBe(
      "not a folder"
    );
  });

  it("nothing stored writes nothing", async () => {
    const error = await rejection(service.writeFile(workspaceId));
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);
    expect((error as Error).message).toContain("There are no checks to write");
    expect(await readdir(root)).not.toContain(".harness");

    const empty = await newWorkspace("Empty checks");
    const emptyRoot = await unit.registry.requireRoot(empty);
    await service.save(empty, { checks: [] });
    const emptyError = await rejection(service.writeFile(empty));
    expect(emptyError).toBeInstanceOf(TaskTransitionError);
    expect((emptyError as Error).message).toContain("There are no checks to write");
    expect(await readdir(emptyRoot)).not.toContain(".harness");
  });

  it("the file written in a copy leaves the one of the main copy approved", async () => {
    const copy = await newWorkspace("Copy");
    const copyRoot = await unit.registry.requireRoot(copy);
    const folderOf = new Map<string, string>([[copyRoot, root]]);
    const stop = service.useMainFolder(async (folder) => folderOf.get(folder));
    try {
      await service.save(workspaceId, {
        setup: "npm ci",
        checks: [{ name: "main-check", run: "echo main", minutes: 1 }],
      });
      await writeChecksFile(root, {
        version: 1,
        checks: [{ name: "main-file", run: "echo main-file", minutes: 1 }],
      });
      const mainFile = await service.resolve(workspaceId, root);
      await service.approveFile(workspaceId, mainFile.file!.hash);

      const view = await service.writeFile(copy);
      const text = await readFile(
        join(copyRoot, ".harness", "checks.json"),
        "utf8"
      );
      const hash = createHash("sha256").update(text, "utf8").digest("hex");
      expect(view.ownerWorkspaceId).toBe(copy);
      expect(view.source).toBe("file");
      expect(view.setup).toBe("npm ci");
      expect(view.checks).toEqual([
        { name: "main-check", run: "echo main", minutes: 1 },
      ]);
      expect(view.file).toMatchObject({ hash, approved: true });

      const copyRow = await ModelService.forModel<
        WorkspaceChecks,
        ModelService<WorkspaceChecks>
      >(WorkspaceChecks).read(copy);
      expect(copyRow).toMatchObject({
        id: copy,
        setup: "npm ci",
        checks: [{ name: "main-check", run: "echo main", minutes: 1 }],
        approvedFileHash: hash,
      });
      const mainAfter = await service.view(workspaceId);
      expect(mainAfter.ownerWorkspaceId).toBe(workspaceId);
      expect(mainAfter.file).toMatchObject({
        hash: mainFile.file!.hash,
        approved: true,
      });
      expect(mainAfter.checks).toEqual([
        { name: "main-file", run: "echo main-file", minutes: 1 },
      ]);
      const mainRow = await ModelService.forModel<
        WorkspaceChecks,
        ModelService<WorkspaceChecks>
      >(WorkspaceChecks).read(workspaceId);
      expect(mainRow.approvedFileHash).toBe(mainFile.file!.hash);
      expect(mainRow.checks).toEqual([
        { name: "main-check", run: "echo main", minutes: 1 },
      ]);
    } finally {
      stop();
    }
  });

  it("the file changed after it waits for an approval", async () => {
    await service.save(workspaceId, {
      checks: [{ name: "lint", run: "echo lint", minutes: 1 }],
    });
    await service.writeFile(workspaceId);
    await writeChecksFile(root, {
      version: 1,
      checks: [{ name: "other", run: "echo other", minutes: 1 }],
    });
    const view = await service.view(workspaceId);
    expect(view.source).toBe("file");
    expect(view.file?.approved).toBe(false);
    expect(view.checks).toEqual([]);
    const refused = await rejection(service.runNow(workspaceId, undefined));
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as TaskTransitionError).code).toBe(409);
    expect((refused as Error).message).toContain(
      "The checks of the repository wait for your approval"
    );
  });

  it("the file deleted, the stored ones hold again", async () => {
    const stored = [{ name: "lint", run: "echo lint", minutes: 1 }];
    await service.save(workspaceId, {
      setup: "npm ci",
      checks: stored,
    });
    await service.writeFile(workspaceId);
    await rm(join(root, ".harness", "checks.json"));
    const view = await service.view(workspaceId);
    expect(view.source).toBe("stored");
    expect(view.setup).toBe("npm ci");
    expect(view.checks).toEqual(stored);
    expect(view.file).toBeUndefined();
  });
});
