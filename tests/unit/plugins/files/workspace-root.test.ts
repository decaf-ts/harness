import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { resolveSessionWorkspaceRoot } from "../../../../plugins/files/src/backend/workspace-root";
import { filesBundle } from "../../../../plugins/files/src/backend/bundle";
import { HarnessError } from "../../../../src/shared/errors";
import { removeDir, tempDir } from "../../core/tools/support";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

function resetService(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected promise to reject, but it resolved");
}

describe("files plugin session workspace resolution (B2)", () => {
  const roots: string[] = [];
  let allowedRoot: string;
  let outsideRoot: string;
  let registry: WorkspaceRegistry;

  async function makeDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    roots.push(directory);
    return directory;
  }

  beforeEach(async () => {
    allowedRoot = await makeDir("harness-files-wsroot-allowed-");
    outsideRoot = await makeDir("harness-files-wsroot-outside-");
    resetService("harness-workspace-registry");
    registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    await registry.initialize(
      {},
      {
        adapter: "ram",
        alias: `harness-files-wsroot-${randomUUID()}`,
        watch: false,
        allowedRoots: [allowedRoot],
      },
    );
  });

  afterEach(async () => {
    await registry.dispose();
    resetService("harness-workspace-registry");
    while (roots.length) await removeDir(roots.pop()!);
  });

  it("uses the configured root for unscoped sessions and undefined without a fallback", async () => {
    const fallback = join(allowedRoot, "configured");
    await expect(resolveSessionWorkspaceRoot(fallback, {})).resolves.toBe(
      resolve(fallback),
    );
    await expect(resolveSessionWorkspaceRoot(fallback, undefined)).resolves.toBe(
      resolve(fallback),
    );
    await expect(
      resolveSessionWorkspaceRoot(undefined, { sessionId: "unscoped" }),
    ).resolves.toBeUndefined();
  });

  it("resolves a valid session workspace id through the registry", async () => {
    const workspaceDir = join(allowedRoot, "valid-workspace");
    await mkdir(workspaceDir);
    const created = await registry.create({ path: workspaceDir, title: "Valid" });

    await expect(
      resolveSessionWorkspaceRoot(join(allowedRoot, "fallback"), {
        workspaceId: created.workspace.workspaceId,
      }),
    ).resolves.toBe(await realpath(workspaceDir));
  });

  it("fails closed for unknown and deleted workspace ids instead of falling back", async () => {
    const fallback = join(allowedRoot, "fallback-marker");
    await mkdir(fallback);

    const unknown = await rejection(
      resolveSessionWorkspaceRoot(fallback, { workspaceId: "workspace-missing" }),
    );
    expect(unknown.reason).toBe("WORKSPACE_NOT_FOUND");
    expect(unknown.code).toBe(404);

    const workspaceDir = join(allowedRoot, "deleted-workspace");
    await mkdir(workspaceDir);
    const created = await registry.create({ path: workspaceDir, title: "Deleted" });
    await registry.delete(created.workspace.workspaceId);
    const deleted = await rejection(
      resolveSessionWorkspaceRoot(fallback, {
        workspaceId: created.workspace.workspaceId,
      }),
    );
    expect(deleted.reason).toBe("WORKSPACE_NOT_FOUND");
    expect(deleted.code).toBe(404);
  });

  it("fails closed when the registered workspace is deleted from disk or swapped by a symlink", async () => {
    const fallback = join(allowedRoot, "fallback-marker");
    await mkdir(fallback);
    const missingDir = join(allowedRoot, "removed-from-disk");
    await mkdir(missingDir);
    const missing = await registry.create({
      path: missingDir,
      title: "Removed",
    });
    await rm(missingDir, { recursive: true, force: true });
    const missingError = await rejection(
      resolveSessionWorkspaceRoot(fallback, {
        workspaceId: missing.workspace.workspaceId,
      }),
    );
    expect(missingError.reason).toBe("WORKSPACE_NOT_FOUND");
    expect(missingError.code).toBe(404);

    const swapDir = join(allowedRoot, "swapped-workspace");
    await mkdir(swapDir);
    const swapped = await registry.create({ path: swapDir, title: "Swapped" });
    const moved = join(outsideRoot, "moved-workspace");
    await rename(swapDir, moved);
    await symlink(moved, swapDir, "dir");
    const swapError = await rejection(
      resolveSessionWorkspaceRoot(fallback, {
        workspaceId: swapped.workspace.workspaceId,
      }),
    );
    expect(swapError.reason).toBe("WORKSPACE_PATH_NOT_ALLOWED");
    expect(swapError.code).toBe(403);
  });

  it("propagates a session read failure in mention rewrite instead of using the fallback root", async () => {
    const fallbackRoot = join(allowedRoot, "fallback-root");
    await mkdir(fallbackRoot, { recursive: true });
    await writeFile(join(fallbackRoot, "notes.md"), "fallback notes", "utf8");
    const failure = new HarnessError("storage busy", "StorageBusy", 503);

    const handlers: Array<
      (request: any, next: (value?: any) => any) => Promise<unknown> | unknown
    > = [];
    const fakeSettings = {
      get: vi.fn(async () => ({
        enabled: true,
        ignoreFiles: [],
        workspaceIgnoreFiles: [],
        ignorePastedMentions: true,
      })),
    };
    const originalGet = Service.get.bind(Service);
    const spy = vi.spyOn(Service, "get").mockImplementation(((
      name: string,
    ) => {
      if (name === "harness-files-settings") return fakeSettings as any;
      return originalGet(name);
    }) as typeof Service.get);

    try {
      const effects: Array<() => void> = [];
      await filesBundle.register({
        effect: (disposer: () => void) => effects.push(disposer),
        registerModel: () => () => undefined,
        tools: {
          settings: () => ({ workspaceRoot: fallbackRoot }),
        },
        sessions: {
          getSession: vi.fn(async () => {
            throw failure;
          }),
        },
        bus: {
          register: (
            event: string,
            _mode: string,
            handler: (request: any, next: (value?: any) => any) => unknown,
          ) => {
            if (event === "agent/request") handlers.push(handler);
            return () => undefined;
          },
        },
        context: {},
      } as any);
      const request = {
        sessionId: "session-read-failure",
        messages: [{ role: "user", content: "please read @notes.md" }],
      };
      await expect(
        handlers[0](request, (value) => value)
      ).rejects.toBe(failure);
      for (const dispose of effects) dispose();
    } finally {
      spy.mockRestore();
    }
  });

  it("does not fall back to the configured root when mention rewrite has an invalid workspace binding", async () => {
    const fallbackRoot = join(allowedRoot, "fallback-root");
    await mkdir(fallbackRoot, { recursive: true });
    await writeFile(join(fallbackRoot, "notes.md"), "fallback notes", "utf8");

    const handlers: Array<
      (request: any, next: (value?: any) => any) => Promise<unknown> | unknown
    > = [];
    const fakeSettings = {
      get: vi.fn(async () => ({
        enabled: true,
        ignoreFiles: [],
        workspaceIgnoreFiles: [],
        ignorePastedMentions: true,
      })),
    };
    const originalGet = Service.get.bind(Service);
    const spy = vi.spyOn(Service, "get").mockImplementation(((
      name: string,
    ) => {
      if (name === "harness-files-settings") return fakeSettings as any;
      return originalGet(name);
    }) as typeof Service.get);

    try {
      const effects: Array<() => void> = [];
      const ctx = {
        effect: (disposer: () => void) => effects.push(disposer),
        registerModel: () => () => undefined,
        tools: {
          settings: () => ({ workspaceRoot: fallbackRoot }),
        },
        sessions: {
          getSession: vi.fn(async (sessionId: string) => ({
            sessionId,
            workspaceId: "workspace-missing",
          })),
        },
        bus: {
          register: (
            event: string,
            _mode: string,
            handler: (request: any, next: (value?: any) => any) => unknown,
          ) => {
            if (event === "agent/request") handlers.push(handler);
            return () => undefined;
          },
        },
        context: {},
      };

      await filesBundle.register(ctx as any);
      expect(handlers).toHaveLength(1);
      const request = {
        sessionId: "session-invalid-workspace",
        messages: [{ role: "user", content: "please read @notes.md" }],
      };
      const result = (await handlers[0](request, (value) => value)) as any;
      expect(result).toEqual(request);
      expect(JSON.stringify(result)).not.toContain("workspace-reference");
      for (const dispose of effects) dispose();
    } finally {
      spy.mockRestore();
    }
  });

  it("resolves mentions from the bound workspace rather than the configured fallback root", async () => {
    const fallbackRoot = join(allowedRoot, "fallback-root");
    const workspaceDir = join(allowedRoot, "bound-workspace");
    await mkdir(fallbackRoot, { recursive: true });
    await mkdir(workspaceDir, { recursive: true });
    await writeFile(join(fallbackRoot, "notes.md"), "fallback notes", "utf8");
    await writeFile(join(workspaceDir, "bound.md"), "bound notes", "utf8");
    const created = await registry.create({
      path: workspaceDir,
      title: "Bound",
    });

    const handlers: Array<
      (request: any, next: (value?: any) => any) => Promise<unknown> | unknown
    > = [];
    const fakeSettings = {
      get: vi.fn(async () => ({
        enabled: true,
        ignoreFiles: [],
        workspaceIgnoreFiles: [],
        ignorePastedMentions: true,
      })),
    };
    const originalGet = Service.get.bind(Service);
    const spy = vi.spyOn(Service, "get").mockImplementation(((
      name: string,
    ) => {
      if (name === "harness-files-settings") return fakeSettings as any;
      return originalGet(name);
    }) as typeof Service.get);

    try {
      const effects: Array<() => void> = [];
      await filesBundle.register({
        effect: (disposer: () => void) => effects.push(disposer),
        registerModel: () => () => undefined,
        tools: {
          settings: () => ({ workspaceRoot: fallbackRoot }),
        },
        sessions: {
          getSession: vi.fn(async (sessionId: string) => ({
            sessionId,
            workspaceId: created.workspace.workspaceId,
          })),
        },
        bus: {
          register: (
            event: string,
            _mode: string,
            handler: (request: any, next: (value?: any) => any) => unknown,
          ) => {
            if (event === "agent/request") handlers.push(handler);
            return () => undefined;
          },
        },
        context: {},
      } as any);
      const request = {
        sessionId: "session-bound-workspace",
        messages: [
          {
            role: "user",
            content: "read @bound.md and @notes.md",
          },
        ],
      };
      const result = (await handlers[0](request, (value) => value)) as any;
      const content = JSON.stringify(result.messages);
      expect(content).toContain(
        '<workspace-reference path=\\"bound.md\\" kind=\\"file\\" />',
      );
      expect(content).not.toContain(
        '<workspace-reference path=\\"notes.md\\"',
      );
      for (const dispose of effects) dispose();
    } finally {
      spy.mockRestore();
    }
  });
});
