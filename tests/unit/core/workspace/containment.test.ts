import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceFiles } from "../../../../src/backend/core/workspace/WorkspaceFiles";
import { WorkspaceError } from "../../../../src/backend/core/workspace/errors";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("WorkspaceRegistry allowed-root containment (SAA-2867 F-2)", () => {
  const reporter = installReporter("unit-workspace-containment");
  let base: string;
  let allowed: string;
  let outside: string;
  let registry: WorkspaceRegistry;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    return directory;
  }

  beforeEach(async () => {
    base = await newDir("harness-ws-containment-");
    allowed = join(base, "allowed");
    outside = join(base, "outside");
    await mkdir(allowed, { recursive: true });
    await mkdir(outside, { recursive: true });
    registry = new WorkspaceRegistry();
    await registry.initialize(
      {},
      {
        adapter: "ram",
        alias: `harness-ws-containment-${randomUUID()}`,
        allowedRoots: [allowed],
      }
    );
  });

  afterEach(async () => {
    await registry.dispose();
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - a directory inside an allowed root creates while an outside path is 403 WORKSPACE_PATH_NOT_ALLOWED",
    async () => {
      const report = newReport();
      const child = join(allowed, "child");
      await mkdir(child);

      const created = await registry.create({ path: child, title: "child" });
      report.assertToBe(true, created.created, "allowed subdirectory creates");
      report.assertToBe(
        child,
        created.workspace.path,
        "workspace path is the canonical allowed directory"
      );

      const rejected = await captureRejection(
        registry.create({ path: outside })
      );
      report.assertToBe(
        "WORKSPACE_PATH_NOT_ALLOWED",
        (rejected as WorkspaceError).reason,
        "outside path reason"
      );
      report.assertToBe(
        403,
        (rejected as WorkspaceError).code,
        "outside path status"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { workspace: created.workspace },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the filesystem root and the home root are 403 WORKSPACE_FORBIDDEN_ROOT",
    async () => {
      const report = newReport();

      const root = await captureRejection(registry.create({ path: "/" }));
      report.assertToBe(
        "WORKSPACE_FORBIDDEN_ROOT",
        (root as WorkspaceError).reason,
        "filesystem root reason"
      );
      report.assertToBe(403, (root as WorkspaceError).code, "filesystem root status");

      const home = homedir();
      if (existsSync(home)) {
        const homeRejection = await captureRejection(
          registry.create({ path: home })
        );
        report.assertToBe(
          "WORKSPACE_FORBIDDEN_ROOT",
          (homeRejection as WorkspaceError).reason,
          "home root reason"
        );
        report.assertToBe(
          403,
          (homeRejection as WorkspaceError).code,
          "home root status"
        );
      }

      await submitReport(reporter, report, { status: 200, data: { home } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - protected system subtrees and sensitive home subtrees are 403",
    async () => {
      const report = newReport();
      const protectedPaths = ["/etc", "/proc", "/sys"].filter((path) =>
        existsSync(path)
      );
      for (const path of protectedPaths) {
        const rejected = await captureRejection(
          registry.create({ path })
        );
        report.assertToBe(
          "WORKSPACE_FORBIDDEN_ROOT",
          (rejected as WorkspaceError).reason,
          `${path} reason`
        );
        report.assertToBe(403, (rejected as WorkspaceError).code, `${path} status`);
      }

      for (const subtree of [".ssh", ".aws", ".gnupg", ".kube", ".decaf-harness"]) {
        const candidate = join(homedir(), subtree);
        if (!existsSync(candidate)) continue;
        const rejected = await captureRejection(
          registry.create({ path: candidate })
        );
        report.assertToBe(
          "WORKSPACE_FORBIDDEN_ROOT",
          (rejected as WorkspaceError).reason,
          `${subtree} reason`
        );
        report.assertToBe(403, (rejected as WorkspaceError).code, `${subtree} status`);
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { protectedPaths },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - requireRoot re-realpaths and fails once the workspace is replaced by a link outside the allowlist",
    async () => {
      const report = newReport();
      const workspacePath = join(allowed, "movable");
      await mkdir(workspacePath);
      const created = await registry.create({ path: workspacePath });
      const wsId = created.workspace.workspaceId;

      const before = await registry.requireRoot(wsId);
      report.assertToBe(workspacePath, before, "allowed workspace resolves before the move");

      const moved = join(outside, "moved-workspace");
      await rename(workspacePath, moved);
      await symlink(moved, workspacePath, "dir");

      const after = await captureRejection(registry.requireRoot(wsId));
      report.assertToBe(
        "WORKSPACE_PATH_NOT_ALLOWED",
        (after as WorkspaceError).reason,
        "moved workspace reason"
      );
      report.assertToBe(403, (after as WorkspaceError).code, "moved workspace status");

      await submitReport(reporter, report, {
        status: 200,
        data: { before, moved },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - WorkspaceFiles reads an allowed workspace and rejects one swapped outside the allowlist",
    async () => {
      const report = newReport();
      const readablePath = join(allowed, "readable");
      await mkdir(readablePath);
      await writeFile(join(readablePath, "hello.txt"), "hello-allowed", "utf8");
      const readable = await registry.create({ path: readablePath });

      const escapablePath = join(allowed, "escapable");
      await mkdir(escapablePath);
      await writeFile(join(escapablePath, "secret.txt"), "secret", "utf8");
      const escapable = await registry.create({ path: escapablePath });

      const files = new WorkspaceFiles();
      files.initialize(registry, {});

      const read = await files.read(
        readable.workspace.workspaceId,
        "hello.txt"
      );
      report.assertToBe("hello-allowed", read.text, "allowed workspace read works");

      const moved = join(outside, "escapable-moved");
      await rename(escapablePath, moved);
      await symlink(moved, escapablePath, "dir");

      const outOfPolicy = await captureRejection(
        files.read(escapable.workspace.workspaceId, "secret.txt")
      );
      report.assertToBe(
        "WORKSPACE_PATH_NOT_ALLOWED",
        (outOfPolicy as WorkspaceError).reason,
        "out-of-policy workspace read reason"
      );
      report.assertToBe(
        403,
        (outOfPolicy as WorkspaceError).code,
        "out-of-policy workspace read status"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { read, moved },
      });
    }
  );
});
