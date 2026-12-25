import "reflect-metadata";
import { chmodSync, existsSync } from "node:fs";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  SandboxPolicyService,
  type SandboxMode,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import { FsWriteTool } from "../../../../src/backend/core/tools/builtin/fs.tool";
import { JobCreateTool } from "../../../../src/backend/core/tools/builtin/job.tool";
import { PatchTool } from "../../../../src/backend/core/tools/builtin/patch.tool";
import { StrReplaceTool } from "../../../../src/backend/core/tools/builtin/str-replace.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "./support";
import { describe, expect, beforeEach, afterEach } from "vitest";

describe("one sandbox decision for every writing tool", () => {
  const reporter = installReporter("unit-sandbox-write");
  let workspaceRoot: string;
  let outside: string;
  let context: ToolExecutionContext;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-sandbox-write-");
    outside = await tempDir("harness-sandbox-outside-");
    context = {
      sessionId: "sandbox-write-session",
      workspaceRoot,
      workingDirectory: join(workspaceRoot, ".harness/sessions/s"),
    };
    await writeFile(join(workspaceRoot, "kept.txt"), "before\n", "utf8");
  });

  afterEach(async () => {
    await removeDir(workspaceRoot);
    await removeDir(outside);
  });

  function policy(mode: SandboxMode): SandboxPolicyService {
    const sandbox = new SandboxPolicyService();
    sandbox.configure({ defaultMode: mode, workspaceRoot });
    return sandbox;
  }

  const addAndUpdate = [
    "*** Begin Patch",
    "*** Add File: added.txt",
    "+new",
    "*** Update File: kept.txt",
    "@@",
    "-before",
    "+after",
    "*** End Patch",
  ].join("\n");

  async function assertUntouched(): Promise<void> {
    expect(existsSync(join(workspaceRoot, "added.txt"))).toBe(false);
    expect(await readFile(join(workspaceRoot, "kept.txt"), "utf8")).toBe(
      "before\n"
    );
  }

  void itReportsOnFailure(
    "STEP 1 - read-only refuses a multi-file patch whole",
    async () => {
      const report = newReport();
      const sandbox = policy("read-only");
      const patch = new PatchTool({ workspaceRoot, sandbox });
      const error = await captureRejection(
        patch.execute({ input: addAndUpdate }, context)
      );
      expect(error.message).toContain("read-only mode");
      await assertUntouched();

      // a header the parser accepts although it is indented
      const indented = await captureRejection(
        patch.execute(
          {
            input: "*** Begin Patch\n  *** Add File: added.txt\n+new\n*** End Patch",
          },
          context
        )
      );
      expect(indented.message).toContain("read-only mode");
      await assertUntouched();
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 2 - read-only refuses str_replace and fs_write",
    async () => {
      const report = newReport();
      const sandbox = policy("read-only");
      const replace = await captureRejection(
        new StrReplaceTool({ workspaceRoot, sandbox }).execute(
          { path: "kept.txt", old_str: "before", new_str: "after" },
          context
        )
      );
      expect(replace.message).toContain("read-only mode");
      const write = await captureRejection(
        new FsWriteTool({ workspaceRoot, sandbox }).execute(
          { path: "added.txt", content: "new" },
          context
        )
      );
      expect(write.message).toContain("read-only mode");
      await assertUntouched();
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 3 - workspace-write applies a patch but not through a link leaving the workspace",
    async () => {
      const report = newReport();
      const sandbox = policy("workspace-write");
      const patch = new PatchTool({ workspaceRoot, sandbox });
      await mkdir(join(workspaceRoot, "inner"), { recursive: true });
      await symlink(outside, join(workspaceRoot, "inner/link"));
      const error = await captureRejection(
        patch.execute(
          {
            input: [
              "*** Begin Patch",
              "*** Add File: added.txt",
              "+new",
              "*** Add File: inner/link/escaped.txt",
              "+new",
              "*** End Patch",
            ].join("\n"),
          },
          context
        )
      );
      expect(error.message).toContain("outside the writable workspace");
      expect(existsSync(join(outside, "escaped.txt"))).toBe(false);
      await assertUntouched();
      await patch.execute({ input: addAndUpdate }, context);
      expect(await readFile(join(workspaceRoot, "kept.txt"), "utf8")).toBe(
        "after\n"
      );
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 4 - job_create runs the argv the sandbox confined",
    async () => {
      const report = newReport();
      const started: any[] = [];
      const jobs = {
        createCommandJob: async (input: any) => {
          started.push(input);
          return { id: "j1", kind: "command", label: input.label, status: "running" };
        },
      };
      const sandbox = {
        resolve: () => ({ mode: "read-only" as const, workspaceRoot }),
        confine: async (argv: ReadonlyArray<string>) => ({
          argv: ["confined", ...argv],
          enforcement: "full" as const,
        }),
      };
      const tool = new JobCreateTool(jobs as any, {
        workspaceRoot,
        allowedCommands: ["ls"],
        sandbox,
      });
      await tool.execute({ argv: ["ls", "-a"] }, context);
      expect(started[0].argv).toEqual(["confined", "ls", "-a"]);
      expect(started[0].label).toBe("ls -a");

      const folder = await captureRejection(
        tool.execute({ argv: ["ls"], cwd: join(workspaceRoot, "made") }, context)
      );
      expect(folder.message).toContain("read-only mode");
      expect(existsSync(join(workspaceRoot, "made"))).toBe(false);
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 5 - workspace-write keeps writing when a protected root sits under an unreadable folder",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-sandbox-protected-locked-");
      const locked = join(root, "locked");
      await mkdir(locked, { recursive: true });
      chmodSync(locked, 0o000);
      try {
        const sandbox = new SandboxPolicyService();
        sandbox.configure({
          defaultMode: "workspace-write",
          workspaceRoot,
          protectedRoots: [join(locked, "home")],
        });
        await new FsWriteTool({ workspaceRoot, sandbox }).execute(
          { path: "added.txt", content: "new" },
          context
        );
        expect(await readFile(join(workspaceRoot, "added.txt"), "utf8")).toBe("new");
      } finally {
        chmodSync(locked, 0o755);
        await removeDir(root);
      }
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 6 - a protected place reached by a link stays refused",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-sandbox-protected-link-");
      const home = join(root, "home");
      await mkdir(home, { recursive: true });
      await writeFile(join(home, "secret.txt"), "before\n", "utf8");
      await symlink(join(home, "secret.txt"), join(workspaceRoot, "escape.txt"));
      try {
        const sandbox = new SandboxPolicyService();
        sandbox.configure({
          defaultMode: "workspace-write",
          workspaceRoot,
          protectedRoots: [home],
        });
        const error = await captureRejection(
          new FsWriteTool({ workspaceRoot, sandbox }).execute(
            { path: "escape.txt", content: "after" },
            context
          )
        );
        expect(error.message).toContain("outside the writable workspace");
        expect(await readFile(join(home, "secret.txt"), "utf8")).toBe("before\n");
      } finally {
        await removeDir(root);
      }
      await submitReport(reporter, report);
    }
  );
});
