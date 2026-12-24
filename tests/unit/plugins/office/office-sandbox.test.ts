import "reflect-metadata";
import { mkdtemp, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OfficeWorkspace } from "../../../../plugins/office/src/backend/services/OfficeWorkspace";
import {
  OfficeError,
  OfficeInputTooLargeError,
  OfficeSandboxError,
} from "../../../../plugins/office/src/shared/errors";
import { removeDir } from "../../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject");
}

describe("office workspace containment", () => {
  let root = "";
  let outside = "";
  let workspace: OfficeWorkspace;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "office-unit-ws-"));
    outside = await mkdtemp(join(tmpdir(), "office-unit-outside-"));
    await writeFile(join(root, "inside.docx"), Buffer.alloc(32, 1));
    await writeFile(join(outside, "outside.docx"), Buffer.alloc(32, 2));
    workspace = new OfficeWorkspace(root);
  });

  afterEach(async () => {
    await removeDir(root);
    await removeDir(outside);
  });

  it("reads a contained file with its workspace-relative path", async () => {
    const source = await workspace.read("inside.docx", 1024);
    expect(source.relative).toBe("inside.docx");
    expect(source.extension).toBe("docx");
    expect(source.bytes.byteLength).toBe(32);
  });

  it("denies a relative path that escapes the workspace", async () => {
    const error = await rejection(workspace.read("../outside.docx", 1024));
    expect(error).toBeInstanceOf(OfficeSandboxError);
    expect((error as OfficeError).reason).toBe("sandbox-denied");
  });

  it("denies an absolute path outside the workspace", async () => {
    const error = await rejection(
      workspace.read(join(outside, "outside.docx"), 1024)
    );
    expect(error).toBeInstanceOf(OfficeSandboxError);
    expect((error as OfficeError).reason).toBe("sandbox-denied");
  });

  it("denies a symlink whose real path leaves the workspace", async () => {
    await symlink(join(outside, "outside.docx"), join(root, "escape.docx"));
    const error = await rejection(workspace.read("escape.docx", 1024));
    expect(error).toBeInstanceOf(OfficeSandboxError);
    expect((error as OfficeError).reason).toBe("sandbox-denied");
  });

  it("refuses an oversized input as input-too-large", async () => {
    await writeFile(join(root, "big.docx"), Buffer.alloc(200, 1));
    const error = await rejection(workspace.read("big.docx", 50));
    expect(error).toBeInstanceOf(OfficeInputTooLargeError);
    expect((error as OfficeError).reason).toBe("input-too-large");
  });
});
