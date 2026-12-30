import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, symlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceDirectoryPicker } from "../../../../src/backend/core/workspace/WorkspaceDirectoryPicker";
import { WorkspaceError } from "../../../../src/backend/core/workspace/errors";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { removeDir, tempDir } from "../tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected promise to reject, but it resolved");
}

function resetWorkspaceRegistrySingleton(): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for("harness-workspace-registry")];
  if (entry) entry.instance = undefined;
}

describe("WorkspaceDirectoryPicker policy enforcement (B3)", () => {
  const roots: string[] = [];
  let base: string;
  let allowedA: string;
  let allowedB: string;
  let outside: string;
  let picker: WorkspaceDirectoryPicker;
  let registry: WorkspaceRegistry;

  beforeEach(async () => {
    base = await tempDir("harness-picker-policy-");
    roots.push(base);
    allowedA = join(base, "allowed-a");
    allowedB = join(base, "allowed-b");
    outside = join(base, "outside");
    await mkdir(allowedA, { recursive: true });
    await mkdir(allowedB, { recursive: true });
    await mkdir(outside, { recursive: true });

    resetWorkspaceRegistrySingleton();
    registry = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry",
    );
    await registry.initialize(
      {},
      {
        adapter: "ram",
        alias: `harness-picker-policy-${randomUUID()}`,
        watch: false,
        allowedRoots: [allowedA, allowedB],
      },
    );
    picker = new WorkspaceDirectoryPicker();
  });

  afterEach(async () => {
    await registry.dispose();
    resetWorkspaceRegistrySingleton();
    while (roots.length) await removeDir(roots.pop()!);
  });

  it("defaults list() to the first configured allowed root", async () => {
    const listing = await picker.list();

    expect(listing.path).toBe(allowedA);
    expect(listing.path).not.toBe(homedir());
    expect(await registry.allowedRootPaths()).toEqual([allowedA, allowedB]);
  });

  it("rejects protected locations and outside paths with 403 policy errors", async () => {
    const forbiddenPaths = ["/etc", homedir()];
    const sshPath = join(homedir(), ".ssh");
    if (existsSync(sshPath)) forbiddenPaths.push(sshPath);

    for (const candidate of forbiddenPaths) {
      const error = await rejection(picker.list(candidate));
      expect(error).toBeInstanceOf(WorkspaceError);
      expect((error as WorkspaceError).reason).toBe(
        "WORKSPACE_FORBIDDEN_ROOT",
      );
      expect((error as WorkspaceError).code).toBe(403);
    }

    const outsideError = await rejection(picker.list(outside));
    expect(outsideError).toBeInstanceOf(WorkspaceError);
    expect((outsideError as WorkspaceError).reason).toBe(
      "WORKSPACE_PATH_NOT_ALLOWED",
    );
    expect((outsideError as WorkspaceError).code).toBe(403);

    const allowedListing = await picker.list(allowedB);
    expect(allowedListing.path).toBe(allowedB);
  });

  it("rejects createDirectory outside policy and never mkdirs", async () => {
    const forbiddenChild = `harness-picker-forbidden-${randomUUID()}`;
    const homeParentError = await rejection(
      picker.createDirectory(homedir(), forbiddenChild),
    );
    expect((homeParentError as WorkspaceError).reason).toBe(
      "WORKSPACE_FORBIDDEN_ROOT",
    );
    expect((homeParentError as WorkspaceError).code).toBe(403);
    expect(existsSync(join(homedir(), forbiddenChild))).toBe(false);

    const etcChild = `harness-picker-etc-${randomUUID()}`;
    const etcError = await rejection(picker.createDirectory("/etc", etcChild));
    expect((etcError as WorkspaceError).reason).toBe(
      "WORKSPACE_FORBIDDEN_ROOT",
    );
    expect((etcError as WorkspaceError).code).toBe(403);
    expect(existsSync(join("/etc", etcChild))).toBe(false);

    const outsideChild = "should-not-exist";
    const outsideError = await rejection(
      picker.createDirectory(outside, outsideChild),
    );
    expect((outsideError as WorkspaceError).reason).toBe(
      "WORKSPACE_PATH_NOT_ALLOWED",
    );
    expect((outsideError as WorkspaceError).code).toBe(403);
    expect(existsSync(join(outside, outsideChild))).toBe(false);

    const created = await picker.createDirectory(allowedA, "inside-child");
    expect(created).toBe(join(allowedA, "inside-child"));
    expect(existsSync(created)).toBe(true);
  });

  it("does not mark or follow a linked repository outside the allowed roots", async () => {
    await mkdir(join(outside, ".git"), { recursive: true });
    const link = join(allowedA, "escape-repo");
    await symlink(outside, link, "dir");

    const listing = await picker.list(allowedA);
    const linked = listing.entries.find((entry) => entry.name === "escape-repo");
    expect(linked?.type).not.toBe("directory");
    expect(linked?.git).toBeUndefined();

    const outsideRepo = join(outside, ".git");
    const outsideError = await rejection(picker.list(outside));
    expect((outsideError as WorkspaceError).reason).toBe("WORKSPACE_PATH_NOT_ALLOWED");
    expect((outsideError as WorkspaceError).code).toBe(403);

    const linkedError = await rejection(picker.list(link));
    expect((linkedError as WorkspaceError).reason).toBe("WORKSPACE_PATH_NOT_ALLOWED");
    expect((linkedError as WorkspaceError).code).toBe(403);
    expect(existsSync(outsideRepo)).toBe(true);
  });

  it("rejects a symlink inside an allowed root that points outside the policy", async () => {
    const link = join(allowedA, "escape");
    await symlink(outside, link, "dir");

    const listError = await rejection(picker.list(link));
    expect((listError as WorkspaceError).reason).toBe(
      "WORKSPACE_PATH_NOT_ALLOWED",
    );
    expect((listError as WorkspaceError).code).toBe(403);

    const createError = await rejection(
      picker.createDirectory(link, "escape-child"),
    );
    expect((createError as WorkspaceError).reason).toBe(
      "WORKSPACE_PATH_NOT_ALLOWED",
    );
    expect((createError as WorkspaceError).code).toBe(403);
    expect(existsSync(join(outside, "escape-child"))).toBe(false);
  });
});
