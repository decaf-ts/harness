/**
 * @module harness/tests/integration/core/project/default-project.test
 * @summary The Default project: created once at the start with no folder, and
 * treated as any other project; folders with no project stay without one.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { ProjectService } from "../../../../src/backend/core/project/ProjectService";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  bootHarness,
  resetHarnessProcessState,
  serverUrl,
} from "../../server/server-support";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("Default project over RAM", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-default-project");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("[C32] creates one empty Default project once", async () => {
    const first = await unit.projects.ensureDefault();
    expect(first).toMatchObject({
      id: "default",
      name: "Default",
      key: "DEFAULT",
      workspaceIds: [],
    });
    expect(first.workspaceId).toBeUndefined();

    const second = await unit.projects.ensureDefault();
    expect(second.id).toBe("default");
    const rows = await unit.projects.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "default",
      name: "Default",
      key: "DEFAULT",
      workspaceIds: [],
    });
  });

  it("[C32] creates one row when two creations run at once", async () => {
    const other = new ProjectService();
    const [first, second] = await Promise.all([
      unit.projects.ensureDefault(),
      other.ensureDefault(),
    ]);
    expect(first.id).toBe("default");
    expect(second.id).toBe("default");
    const rows = await unit.projects.list();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("default");
  });

  it("[C32] keeps a renamed Default project and creates no second one", async () => {
    await unit.projects.ensureDefault();
    const renamed = await unit.projects.update("default", { name: "Home" });
    expect(renamed.name).toBe("Home");

    const ensured = await unit.projects.ensureDefault();
    expect(ensured.id).toBe("default");
    expect(ensured.name).toBe("Home");
    const rows = await unit.projects.list();
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Home");
  });

  it("[C32] keeps an archived Default project and creates no second one", async () => {
    await unit.projects.ensureDefault();
    const archived = await unit.projects.archive("default");
    expect(archived.archivedAt).toBeDefined();

    const ensured = await unit.projects.ensureDefault();
    expect(ensured.id).toBe("default");
    expect(ensured.archivedAt).toBeDefined();
    const rows = await unit.projects.list();
    expect(rows).toHaveLength(1);
    expect(rows[0].archivedAt).toBeDefined();
  });

  it("[C32] takes DEFAULT-2 as its key when DEFAULT is taken", async () => {
    await unit.projects.create({ name: "Mine", key: "DEFAULT" });
    const ensured = await unit.projects.ensureDefault();
    expect(ensured.id).toBe("default");
    expect(ensured.key).toBe("DEFAULT-2");
    const rows = await unit.projects.list();
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === "default")?.key).toBe("DEFAULT-2");
  });
});

describe("Default project at server start", () => {
  let root = "";
  let server: HarnessServer | undefined;

  function setEnv(): void {
    mkdirSync(join(root, "ws"), { recursive: true });
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__HOME = join(root, "home");
    process.env.HARNESS__WORKSPACES__ROOTS = join(root, "ws");
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = join(root, "ws");
  }

  function clearEnv(): void {
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-default-project-"));
    setEnv();
    resetHarnessProcessState();
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    resetHarnessProcessState();
    clearEnv();
    rmSync(root, { recursive: true, force: true });
  });

  it("[C33] creates Default at the start and leaves folders with no project without one", async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: "default-project-start",
      } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    expect(serverUrl(server)).toContain("127.0.0.1");

    const projects = Service.get<ProjectService>("harness-projects");
    const rows = await projects.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "default",
      name: "Default",
      key: "DEFAULT",
      workspaceIds: [],
    });
    expect(rows[0].workspaceId).toBeUndefined();

    const registry = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    const folder = join(root, "ws", "free");
    mkdirSync(folder, { recursive: true });
    const created = await registry.create({ path: folder, title: "Free folder" });
    const workspaceId = created.workspace.workspaceId;
    expect(await projects.projectOf({ workspaceId })).toBeUndefined();
  });

  it("[C33] takes a folder, a new name, a pause and an archive as any project does", async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: "default-project-actions",
      } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    const projects = Service.get<ProjectService>("harness-projects");
    const registry = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    const folder = join(root, "ws", "taken");
    mkdirSync(folder, { recursive: true });
    const created = await registry.create({ path: folder, title: "Taken folder" });
    const workspaceId = created.workspace.workspaceId;

    const withFolder = await projects.addWorkspace("default", workspaceId);
    expect(withFolder.workspaceIds).toEqual([workspaceId]);
    expect(await projects.projectOf({ workspaceId })).toBe("default");

    const renamed = await projects.update("default", { name: "House" });
    expect(renamed.name).toBe("House");

    const paused = await projects.pause("default", []);
    expect(paused.pausedAt).toBeDefined();

    const archived = await projects.archive("default");
    expect(archived.archivedAt).toBeDefined();
    expect(archived.pausedAt).toBeDefined();
    const stored = await projects.get("default");
    expect(stored.name).toBe("House");
    expect(stored.workspaceIds).toEqual([workspaceId]);
    expect(stored.archivedAt).toBeDefined();
  });
});
