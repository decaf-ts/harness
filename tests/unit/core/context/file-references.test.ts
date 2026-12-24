import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  FileReferenceLoader,
  extractFileReferences,
} from "../../../../src/backend/core/context/index";
import { isPathInside } from "../../../../src/backend/core/tools/FileSystemService";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, it, expect, afterEach } from "vitest";

describe("FileReferenceLoader", () => {
  const reporter = installReporter("unit-context-file-references");
  const roots: string[] = [];

  const workspace = async (prefix: string): Promise<string> => {
    const root = await tempDir(prefix);
    roots.push(root);
    return root;
  };

  afterEach(async () => {
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  it("extracts @references once and strips trailing punctuation", () => {
    const references = extractFileReferences(
      "see @alpha.txt and @beta.md, then @alpha.txt again and (@gamma.md)."
    );

    expect(references).toEqual(["alpha.txt", "beta.md", "gamma.md"]);
  });

  void itReportsOnFailure(
    "rejects traversal, absolute out-of-workspace, and symlink escapes",
    async () => {
      const report = newReport();
      const ws = await workspace("harness-ctx-ref-escape-");
      await mkdir(join(ws, "nested"), { recursive: true });
      await writeFile(join(ws, "inside.txt"), "inside body\n", "utf8");

      const outside = join(tmpdir(), `harness-ctx-outside-${randomUUID()}.txt`);
      await writeFile(outside, "outside body\n", "utf8");
      await symlink(outside, join(ws, "link.txt"));

      try {
        const loader = new FileReferenceLoader({ workspaceRoot: ws });
        const result = await loader.load([
          "inside.txt",
          "../escape.txt",
          outside,
          "link.txt",
        ]);

        report.assertToBe(1, result.references.length, "loaded count");
        report.assertToBe("inside.txt", result.references[0].path, "loaded path");

        const reasons = result.rejected.map((entry) => entry.reason);
        report.assertToEqual(
          ["escape", "escape", "escape"],
          reasons,
          "traversal, absolute and symlink escapes are all rejected as escape"
        );
        report.assertToEqual(
          ["../escape.txt", outside, "link.txt"],
          result.rejected.map((entry) => entry.reference),
          "rejected references"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { rejected: result.rejected },
        });
      } finally {
        await removeDir(outside);
      }
    }
  );

  void itReportsOnFailure(
    "rejects oversize files and enforces maxFiles and maxTotalBytes",
    async () => {
      const report = newReport();
      const ws = await workspace("harness-ctx-ref-bounds-");
      await writeFile(join(ws, "big.txt"), "x".repeat(32), "utf8");
      await writeFile(join(ws, "a.txt"), "aaaaaa", "utf8");
      await writeFile(join(ws, "b.txt"), "bbbbbb", "utf8");

      const oversize = await new FileReferenceLoader({
        workspaceRoot: ws,
        maxFileBytes: 8,
      }).load(["big.txt"]);
      report.assertToBe(0, oversize.references.length, "oversize not loaded");
      report.assertToEqual(
        ["oversize"],
        oversize.rejected.map((entry) => entry.reason),
        "oversize rejection reason"
      );

      const limitedFiles = await new FileReferenceLoader({
        workspaceRoot: ws,
        maxFiles: 1,
      }).load(["a.txt", "b.txt"]);
      report.assertToEqual(
        ["a.txt"],
        limitedFiles.references.map((entry) => entry.path),
        "maxFiles keeps the first file"
      );
      report.assertToEqual(
        ["b.txt"],
        limitedFiles.rejected.map((entry) => entry.reference),
        "maxFiles rejects the excess reference"
      );
      report.assertToBe(
        "limit",
        limitedFiles.rejected[0].reason,
        "maxFiles rejection reason"
      );

      const limitedBytes = await new FileReferenceLoader({
        workspaceRoot: ws,
        maxTotalBytes: 10,
      }).load(["a.txt", "b.txt"]);
      report.assertToEqual(
        ["a.txt"],
        limitedBytes.references.map((entry) => entry.path),
        "maxTotalBytes keeps the first file"
      );
      report.assertToBe(
        "limit",
        limitedBytes.rejected[0].reason,
        "maxTotalBytes rejection reason"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          oversize: oversize.rejected,
          limitedFiles: limitedFiles.rejected,
          limitedBytes: limitedBytes.rejected,
        },
      });
    }
  );

  void itReportsOnFailure(
    "deduplicates identical resolved paths and trimmed content and keeps loaded paths inside the workspace",
    async () => {
      const report = newReport();
      const ws = await workspace("harness-ctx-ref-dedup-");
      const dupContent = "dup content\n";
      const identicalContent = "  identical body  \n";
      await writeFile(join(ws, "dup.txt"), dupContent, "utf8");
      await writeFile(join(ws, "same-a.txt"), identicalContent, "utf8");
      await writeFile(join(ws, "same-b.txt"), "identical body", "utf8");

      const loader = new FileReferenceLoader({ workspaceRoot: ws });
      const result = await loader.load([
        "dup.txt",
        "./dup.txt",
        "same-a.txt",
        "same-b.txt",
      ]);

      report.assertToEqual(
        ["dup.txt", "same-a.txt"],
        result.references.map((entry) => entry.path),
        "duplicate path and duplicate trimmed content load once"
      );
      report.assertToBe(2, result.references.length, "loaded count");
      report.assertToEqual([], result.rejected, "no rejections");

      const expectedBytes =
        Buffer.byteLength(dupContent) +
        Buffer.byteLength(identicalContent);
      report.assertToBe(expectedBytes, result.bytes, "byte total");

      const root = resolve(ws);
      const inside = result.references.every((entry) => {
        const rel = relative(root, entry.absolutePath);
        return (
          isPathInside(root, entry.absolutePath) &&
          !rel.startsWith("..") &&
          !rel.startsWith("/")
        );
      });
      report.assertToBe(true, inside, "every loaded path stays inside the workspace");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          paths: result.references.map((entry) => entry.path),
          bytes: result.bytes,
        },
      });
    }
  );
});
