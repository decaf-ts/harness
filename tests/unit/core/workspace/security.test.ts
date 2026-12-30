import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceFiles } from "../../../../src/backend/core/workspace/WorkspaceFiles";
import { WorkspaceError } from "../../../../src/backend/core/workspace/errors";
import { FileSystemError } from "../../../../src/backend/core/tools/FileSystemService";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("WorkspaceFiles path traversal and cross-workspace (BOLA) rejection", () => {
  const reporter = installReporter("unit-workspace-security");
  const dirs: string[] = [];
  let registry: WorkspaceRegistry;
  let files: WorkspaceFiles;
  let workspaceAId: string;
  let workspaceBId: string;
  let rootA: string;
  let rootB: string;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  beforeEach(async () => {
    rootA = await newDir("harness-ws-security-a-");
    rootB = await newDir("harness-ws-security-b-");
    await writeFile(join(rootA, "inside.txt"), "inside-a", "utf8");
    await writeFile(join(rootB, "secret.txt"), "secret-b", "utf8");

    registry = new WorkspaceRegistry();
    await registry.initialize(
      {},
      { adapter: "ram", alias: `harness-ws-security-${randomUUID()}` }
    );
    workspaceAId = (await registry.create({ path: rootA, title: "A" })).workspace
      .workspaceId;
    workspaceBId = (await registry.create({ path: rootB, title: "B" })).workspace
      .workspaceId;
    files = new WorkspaceFiles();
    files.initialize(registry, {});
  });

  afterEach(async () => {
    await registry.dispose();
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - parent, absolute, symlink and cross-workspace escapes are 403 and NUL is 400",
    async () => {
      const report = newReport();

      const parentEscape = await captureRejection(
        files.read(workspaceAId, "../secret.txt")
      );
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (parentEscape as FileSystemError).fsCode,
        "parent escape fsCode"
      );
      report.assertToBe(403, (parentEscape as FileSystemError).code, "parent escape status");

      const absoluteEscape = await captureRejection(
        files.read(workspaceAId, "/etc/passwd")
      );
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (absoluteEscape as FileSystemError).fsCode,
        "absolute escape fsCode"
      );
      report.assertToBe(403, (absoluteEscape as FileSystemError).code, "absolute escape status");

      const outside = await newDir("harness-ws-security-outside-");
      await writeFile(join(outside, "secret.txt"), "outside-secret", "utf8");
      await mkdir(join(rootA, "links"), { recursive: true });
      await symlink(outside, join(rootA, "links", "escape"), "dir");
      const symlinkEscape = await captureRejection(
        files.read(workspaceAId, "links/escape/secret.txt")
      );
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (symlinkEscape as FileSystemError).fsCode,
        "symlink escape fsCode"
      );
      report.assertToBe(403, (symlinkEscape as FileSystemError).code, "symlink escape status");

      const crossWorkspace = await captureRejection(
        files.read(workspaceAId, `../${basename(rootB)}/secret.txt`)
      );
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (crossWorkspace as FileSystemError).fsCode,
        "cross-workspace escape fsCode"
      );
      report.assertToBe(
        403,
        (crossWorkspace as FileSystemError).code,
        "cross-workspace escape status"
      );

      const nul = await captureRejection(
        files.read(workspaceAId, "bad\0name.txt")
      );
      report.assertToBe(
        "FS_INVALID_PATH",
        (nul as FileSystemError).fsCode,
        "NUL path fsCode"
      );
      report.assertToBe(400, (nul as FileSystemError).code, "NUL path status");

      const inside = await files.read(workspaceAId, "inside.txt");
      report.assertToBe("inside-a", inside.text, "in-workspace read still works");

      await submitReport(reporter, report, { status: 200, data: { inside } });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - an unknown workspace id is a 404 WORKSPACE_NOT_FOUND on every file operation",
    async () => {
      const report = newReport();
      const unknown = "workspace-does-not-exist";

      for (const [label, operation] of [
        ["read", () => files.read(unknown, "x.txt")],
        ["list", () => files.list(unknown, ".")],
        ["meta", () => files.meta(unknown, "x.txt")],
      ] as const) {
        const error = await captureRejection(operation());
        report.assertToBe(
          "WORKSPACE_NOT_FOUND",
          (error as WorkspaceError).reason,
          `${label} unknown workspace reason`
        );
        report.assertToBe(404, (error as WorkspaceError).code, `${label} status`);
      }

      const bRoot = await registry.requireRoot(workspaceBId);
      report.assertToBe(true, bRoot.length > 0, "known workspace resolves");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
