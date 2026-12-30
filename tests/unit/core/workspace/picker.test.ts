import "reflect-metadata";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { WorkspaceDirectoryPicker } from "../../../../src/backend/core/workspace/WorkspaceDirectoryPicker";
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

describe("WorkspaceDirectoryPicker (real directories)", () => {
  const reporter = installReporter("unit-workspace-picker");
  const dirs: string[] = [];
  let picker: WorkspaceDirectoryPicker;
  let parent: string;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  beforeEach(async () => {
    parent = await newDir("harness-workspace-picker-");
    await writeFile(join(parent, "a.txt"), "a", "utf8");
    await mkdir(join(parent, "bdir"), { recursive: true });
    picker = new WorkspaceDirectoryPicker();
  });

  afterEach(async () => {
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - list returns typed entries sorted by name and rejects relative or non-directory paths",
    async () => {
      const report = newReport();
      const listing = await picker.list(parent);
      report.assertToBeDefined(listing.path, "canonical path");
      report.assertToEqual(
        ["a.txt", "bdir"],
        listing.entries.map((entry) => entry.name),
        "entries sorted by name"
      );
      report.assertToBe(
        "file",
        listing.entries.find((entry) => entry.name === "a.txt")?.type,
        "file entry type"
      );
      report.assertToBe(
        "directory",
        listing.entries.find((entry) => entry.name === "bdir")?.type,
        "directory entry type"
      );
      report.assertToBe(false, listing.truncated, "small listing is not truncated");

      const relative = await captureRejection(picker.list("relative/path"));
      report.assertToBe(
        "PICKER_INVALID_PATH",
        (relative as WorkspaceError).reason,
        "relative listing reason"
      );
      report.assertToBe(400, (relative as WorkspaceError).code, "relative listing status");

      const file = await captureRejection(picker.list(join(parent, "a.txt")));
      report.assertToBe(
        "PICKER_NOT_DIRECTORY",
        (file as WorkspaceError).reason,
        "file listing reason"
      );
      report.assertToBe(400, (file as WorkspaceError).code, "file listing status");

      const missing = await captureRejection(
        picker.list(join(parent, "missing"))
      );
      report.assertToBe(
        "PICKER_UNREADABLE",
        (missing as WorkspaceError).reason,
        "missing listing reason"
      );
      report.assertToBe(403, (missing as WorkspaceError).code, "missing listing status");

      await submitReport(reporter, report, { status: 200, data: { listing } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - list marks directories that hold a .git entry and reports the canonical home",
    async () => {
      const report = newReport();
      const root = await newDir("harness-workspace-picker-git-");
      await mkdir(join(root, "repo", ".git"), { recursive: true });
      await mkdir(join(root, "plain"), { recursive: true });
      await writeFile(join(root, "notes.txt"), "n", "utf8");

      const listing = await picker.list(root);
      const byName = new Map(listing.entries.map((entry) => [entry.name, entry]));
      report.assertToBe(true, byName.get("repo")?.git, "repo has git");
      report.assertToBe(undefined, byName.get("plain")?.git, "plain folder has no git");
      report.assertToBe(undefined, byName.get("notes.txt")?.git, "file has no git");
      report.assertToBe(
        true,
        typeof listing.home === "string" && listing.home.length > 0,
        "canonical home is reported"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { listing },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - createDirectory creates one child and rejects invalid names, duplicates and relative parents",
    async () => {
      const report = newReport();
      const created = await picker.createDirectory(parent, "child");
      report.assertToBe(join(parent, "child"), created, "created path");
      report.assertToBe(
        true,
        (await stat(created)).isDirectory(),
        "created entry is a directory"
      );

      const duplicate = await captureRejection(
        picker.createDirectory(parent, "child")
      );
      report.assertToBe(
        "PICKER_EXISTS",
        (duplicate as WorkspaceError).reason,
        "duplicate reason"
      );
      report.assertToBe(409, (duplicate as WorkspaceError).code, "duplicate status");

      for (const name of [".", "..", "a/b", "a\\b", "   "]) {
        const invalid = await captureRejection(
          picker.createDirectory(parent, name)
        );
        report.assertToBe(
          "PICKER_INVALID_NAME",
          (invalid as WorkspaceError).reason,
          `invalid name ${JSON.stringify(name)} reason`
        );
        report.assertToBe(
          400,
          (invalid as WorkspaceError).code,
          `invalid name ${JSON.stringify(name)} status`
        );
      }

      const relativeParent = await captureRejection(
        picker.createDirectory("relative/parent", "child")
      );
      report.assertToBe(
        "PICKER_INVALID_PATH",
        (relativeParent as WorkspaceError).reason,
        "relative parent reason"
      );
      report.assertToBe(400, (relativeParent as WorkspaceError).code, "relative parent status");

      const fileParent = await captureRejection(
        picker.createDirectory(join(parent, "a.txt"), "child")
      );
      report.assertToBe(
        "PICKER_NOT_DIRECTORY",
        (fileParent as WorkspaceError).reason,
        "file parent reason"
      );
      report.assertToBe(400, (fileParent as WorkspaceError).code, "file parent status");

      await submitReport(reporter, report, {
        status: 200,
        data: { created },
      });
    }
  );
});
