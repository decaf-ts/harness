import "reflect-metadata";
import {
  mkdir,
  readFile,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  FsEditTool,
  FsWriteTool,
  isFileSystemError,
} from "../../../../src/backend/core/tools/builtin/fs.tool";
import {
  sandboxDenialMarker,
  type SandboxExecutionPolicy,
  type SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { HarnessError } from "../../../../src/shared/errors";
import { captureRejection } from "../helpers";
import { removeDir, tempDir } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function policyResolver(
  policy: SandboxExecutionPolicy
): SandboxPolicyResolver {
  return {
    resolve(request) {
      return {
        ...policy,
        ...(request?.sessionId === undefined
          ? {}
          : { sessionId: request.sessionId }),
      };
    },
  };
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

describe("filesystem tools enforce the resolved sandbox policy", () => {
  let workspaceRoot: string;
  let context: ToolExecutionContext;
  const extraDirs: string[] = [];

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-fs-sandbox-");
    context = {
      sessionId: "fs-sandbox-session",
      workspaceRoot,
      workingDirectory: join(
        workspaceRoot,
        ".harness/sessions/fs-sandbox-session"
      ),
    };
  });

  afterEach(async () => {
    while (extraDirs.length) await removeDir(extraDirs.pop()!);
    await removeDir(workspaceRoot);
  });

  it("read-only denies fs_write and fs_edit to an in-workspace path and leaves the file unchanged", async () => {
    const resolver = policyResolver({ mode: "read-only", workspaceRoot });
    const writer = new FsWriteTool({ workspaceRoot, sandbox: resolver });
    const editor = new FsEditTool({ workspaceRoot, sandbox: resolver });

    const writeError = await captureRejection(
      writer.execute(
        { path: "notes/denied.txt", content: "should not land" },
        context
      )
    );

    expect(writeError).toBeInstanceOf(HarnessError);
    expect((writeError as HarnessError).code).toBe(403);
    expect((writeError as Error).message).toContain("SANDBOX_DENIED");
    expect((writeError as Error).message).toContain(
      sandboxDenialMarker("read-only")
    );
    expect(await exists(join(workspaceRoot, "notes/denied.txt"))).toBe(false);

    await mkdir(join(workspaceRoot, "notes"), { recursive: true });
    const target = join(workspaceRoot, "notes/existing.txt");
    await writeFile(target, "alpha", "utf8");

    const editError = await captureRejection(
      editor.execute(
        { path: "notes/existing.txt", old_string: "alpha", new_string: "beta" },
        context
      )
    );

    expect(editError).toBeInstanceOf(HarnessError);
    expect((editError as HarnessError).code).toBe(403);
    expect((editError as Error).message).toContain("SANDBOX_DENIED");
    expect((editError as Error).message).toContain(
      sandboxDenialMarker("read-only")
    );
    expect(await readFile(target, "utf8")).toBe("alpha");
  });

  it("workspace-write allows an in-workspace write but rejects a ../ escape without creating the outside file", async () => {
    const resolver = policyResolver({
      mode: "workspace-write",
      workspaceRoot,
    });
    const writer = new FsWriteTool({ workspaceRoot, sandbox: resolver });

    const allowed = await writer.execute(
      { path: "notes/allowed.txt", content: "in-workspace" },
      context
    );
    expect(allowed.meta?.relativePath).toBe("notes/allowed.txt");
    expect(await readFile(join(workspaceRoot, "notes/allowed.txt"), "utf8")).toBe(
      "in-workspace"
    );

    const escapeName = `harness-fs-sandbox-escape-${Date.now()}.txt`;
    const outside = join(dirname(workspaceRoot), escapeName);
    const escapeError = await captureRejection(
      writer.execute({ path: `../${escapeName}`, content: "escaped" }, context)
    );

    expect(escapeError).toBeInstanceOf(HarnessError);
    expect(isFileSystemError(escapeError)).toBe(true);
    expect((escapeError as { fsCode?: string }).fsCode).toBe("FS_PATH_ESCAPE");
    expect((escapeError as Error).message).toContain(
      "escapes the workspace root"
    );
    expect(await exists(outside)).toBe(false);
  });

  it("workspace-write keeps relative result paths when the workspace root itself is a link", async () => {
    const realRoot = join(workspaceRoot, "real-workspace");
    await mkdir(realRoot, { recursive: true });
    const linkedRoot = join(workspaceRoot, "linked-workspace");
    await symlink(realRoot, linkedRoot);
    const resolver = policyResolver({
      mode: "workspace-write",
      workspaceRoot: linkedRoot,
    });
    const linkedContext: ToolExecutionContext = {
      ...context,
      workspaceRoot: linkedRoot,
      workingDirectory: join(
        linkedRoot,
        ".harness/sessions/fs-sandbox-session"
      ),
    };
    const writer = new FsWriteTool({ workspaceRoot: linkedRoot, sandbox: resolver });
    const editor = new FsEditTool({ workspaceRoot: linkedRoot, sandbox: resolver });

    const written = await writer.execute(
      { path: "notes/linked.txt", content: "alpha" },
      linkedContext
    );
    expect(written.meta?.relativePath).toBe("notes/linked.txt");

    const edited = await editor.execute(
      { path: "notes/linked.txt", old_string: "alpha", new_string: "beta" },
      linkedContext
    );
    expect(edited.meta?.relativePath).toBe("notes/linked.txt");
    expect(await readFile(join(realRoot, "notes/linked.txt"), "utf8")).toBe(
      "beta"
    );
  });

  it("workspace-write enforces the policy workspace root and additional writable roots", async () => {
    const writableA = join(workspaceRoot, "a");
    const writableB = join(workspaceRoot, "b");
    await mkdir(writableA, { recursive: true });
    await mkdir(writableB, { recursive: true });
    const resolver = policyResolver({
      mode: "workspace-write",
      workspaceRoot: writableA,
      additionalWritableRoots: [writableB],
    });
    const writer = new FsWriteTool({ workspaceRoot, sandbox: resolver });

    const denied = await captureRejection(
      writer.execute({ path: "outside-policy.txt", content: "nope" }, context)
    );
    expect(denied).toBeInstanceOf(HarnessError);
    expect((denied as HarnessError).code).toBe(403);
    expect((denied as Error).message).toContain(
      sandboxDenialMarker("workspace-write")
    );
    expect(await exists(join(workspaceRoot, "outside-policy.txt"))).toBe(false);

    await writer.execute({ path: "a/inside.txt", content: "one" }, context);
    await writer.execute({ path: "b/inside.txt", content: "two" }, context);
    expect(await readFile(join(writableA, "inside.txt"), "utf8")).toBe("one");
    expect(await readFile(join(writableB, "inside.txt"), "utf8")).toBe("two");
  });

  it("workspace-write blocks writes and edits that traverse an escaping symlink", async () => {
    const outside = await tempDir("harness-fs-sandbox-outside-");
    extraDirs.push(outside);
    await writeFile(join(outside, "target.txt"), "outside-secret", "utf8");
    await mkdir(join(workspaceRoot, "links"), { recursive: true });
    await symlink(outside, join(workspaceRoot, "links/dir"), "dir");
    await symlink(
      join(outside, "target.txt"),
      join(workspaceRoot, "links/file.txt"),
      "file"
    );

    const resolver = policyResolver({
      mode: "workspace-write",
      workspaceRoot,
    });
    const writer = new FsWriteTool({ workspaceRoot, sandbox: resolver });
    const editor = new FsEditTool({ workspaceRoot, sandbox: resolver });

    const writeThroughDir = await captureRejection(
      writer.execute(
        { path: "links/dir/pwned.txt", content: "pwned" },
        context
      )
    );
    expect(writeThroughDir).toBeInstanceOf(HarnessError);
    expect((writeThroughDir as { fsCode?: string }).fsCode).toBe(
      "FS_PATH_ESCAPE"
    );
    expect(await exists(join(outside, "pwned.txt"))).toBe(false);

    const writeThroughFile = await captureRejection(
      writer.execute(
        { path: "links/file.txt", content: "overwritten" },
        context
      )
    );
    expect(writeThroughFile).toBeInstanceOf(HarnessError);
    expect((writeThroughFile as { fsCode?: string }).fsCode).toBe(
      "FS_PATH_ESCAPE"
    );
    expect(await readFile(join(outside, "target.txt"), "utf8")).toBe(
      "outside-secret"
    );

    const editThroughFile = await captureRejection(
      editor.execute(
        {
          path: "links/file.txt",
          old_string: "outside-secret",
          new_string: "hacked",
        },
        context
      )
    );
    expect(editThroughFile).toBeInstanceOf(HarnessError);
    expect((editThroughFile as { fsCode?: string }).fsCode).toBe(
      "FS_PATH_ESCAPE"
    );
    expect(await readFile(join(outside, "target.txt"), "utf8")).toBe(
      "outside-secret"
    );
  });

  it("danger-full-access allows an in-workspace write", async () => {
    const resolver = policyResolver({
      mode: "danger-full-access",
      workspaceRoot,
    });
    const writer = new FsWriteTool({ workspaceRoot, sandbox: resolver });

    const output = await writer.execute(
      { path: "notes/full-access.txt", content: "written" },
      context
    );

    expect(output.content).toContain("Wrote");
    expect(await readFile(join(workspaceRoot, "notes/full-access.txt"), "utf8")).toBe(
      "written"
    );
    expect(output.meta?.bytes).toBe(7);
  });
});
