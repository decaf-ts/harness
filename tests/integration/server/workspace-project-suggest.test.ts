/**
 * @module harness/tests/integration/server/workspace-project-suggest.test
 * @summary The project suggestion over HTTP: the suggestion route of the
 * folder field, creation without a project (server applies the rule), with
 * "No project" (`projectId: null`), with an explicit project, an existing
 * workspace never moved, and the project page and settings flows with no 409.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "workspace-project-suggest-token";
const ALIAS = "workspace-project-suggest";
const workRoot = mkdtempSync(join(tmpdir(), "harness-workspace-project-suggest-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

interface ProjectView {
  id: string;
  name: string;
  key: string;
  workspaceId?: string;
  workspaceIds: string[];
}

interface WorkspaceCreateValue {
  workspace: { workspaceId: string; path: string };
  created: boolean;
}

describe("harness server integration: the project suggested for a folder", () => {
  let server: HarnessServer;
  let baseUrl = "";
  const headers = { "content-type": "application/json", authorization: `Bearer ${TOKEN}` };
  const call = <T = any>(method: string, path: string, body?: unknown) =>
    request<T>(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  function folder(...parts: string[]): string {
    const path = join(workspaceRoot, ...parts);
    mkdirSync(path, { recursive: true });
    return path;
  }

  async function createWorkspace(body: { path: string; title?: string; projectId?: string | null }) {
    const created = await call<WorkspaceCreateValue>("POST", "/workspaces", body);
    expect(created.status, created.text).toBe(201);
    return created.body.workspace.workspaceId;
  }

  async function projectsOf(workspaceId: string): Promise<ProjectView[]> {
    const answer = await call<ProjectView[]>("GET", `/workspaces/${workspaceId}/projects`);
    expect(answer.status, answer.text).toBe(200);
    return answer.body;
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: { adapter: "fs", alias: ALIAS, root: join(workRoot, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workRoot);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  it("[C1] the suggestion route answers the project of a folder and Default when none matches", async () => {
    const decaf = folder("one", "decaf");
    const inside = folder("one", "decaf", "lib");
    const outside = folder("one", "outside");
    const workspaceId = await createWorkspace({ path: decaf, projectId: null });
    const project = await call<ProjectView>("POST", "/projects", {
      name: "Decaf",
      key: "DEC1",
      workspaceId,
    });
    expect(project.status, project.text).toBe(201);

    const suggested = await call<{ projectId: string; reason: string }>("GET", `/host/directory/project-suggest?path=${encodeURIComponent(inside)}`);
    expect(suggested.status, suggested.text).toBe(200);
    expect(suggested.body).toEqual({ projectId: project.body.id, reason: "folder" });

    const fallback = await call<{ projectId: string; reason: string }>(
      "GET",
      `/host/directory/project-suggest?path=${encodeURIComponent(outside)}`
    );
    expect(fallback.status, fallback.text).toBe(200);
    expect(fallback.body).toEqual({ projectId: "default", reason: "default" });
  });

  it("[C4] an archived Default answers null and a new folder stays without a project", async () => {
    const archived = await call<ProjectView>("POST", "/projects/default/archive");
    expect(archived.status, archived.text).toBe(201);
    try {
      const outside = folder("archived", "outside");
      const suggestion = await call("GET", `/host/directory/project-suggest?path=${encodeURIComponent(outside)}`);
      expect(suggestion.status, suggestion.text).toBe(200);
      expect(suggestion.body ?? null).toBeNull();

      const created = await createWorkspace({ path: folder("archived", "folder") });
      expect(await projectsOf(created)).toEqual([]);
    } finally {
      const restored = await call<ProjectView>("POST", "/projects/default/restore");
      expect(restored.status, restored.text).toBe(201);
    }
  });

  it("[C5] creation without a project applies the rule; No project and an explicit project are respected", async () => {
    const decaf = folder("two", "decaf");
    const decafId = await createWorkspace({ path: decaf, projectId: null });
    const project = await call<ProjectView>("POST", "/projects", {
      name: "Decaf",
      key: "DEC2",
      workspaceId: decafId,
    });
    expect(project.status, project.text).toBe(201);

    const byRule = await createWorkspace({ path: folder("two", "decaf", "lib") });
    expect((await projectsOf(byRule)).map((entry) => entry.id)).toEqual([project.body.id]);

    const noProject = await createWorkspace({ path: folder("two", "decaf", "tools"), projectId: null });
    expect(await projectsOf(noProject)).toEqual([]);

    const explicit = await createWorkspace({ path: folder("two", "elsewhere", "app"), projectId: project.body.id });
    expect((await projectsOf(explicit)).map((entry) => entry.id)).toEqual([project.body.id]);
    const detail = await call<ProjectView>("GET", `/projects/${project.body.id}`);
    expect(detail.body.workspaceIds).toEqual([decafId, byRule, explicit]);

    const unmatched = await createWorkspace({ path: folder("two", "free") });
    expect((await projectsOf(unmatched)).map((entry) => entry.id)).toEqual(["default"]);
  });

  it("[C13] creating from onboarding without projectId leaves an unmatched folder in Default", async () => {
    const workspaceId = await createWorkspace({ path: folder("onboarding", "folder") });
    expect((await projectsOf(workspaceId)).map((entry) => entry.id)).toEqual(["default"]);
  });

  it("[C14] the new-project window moves a folder taken from another project with no error", async () => {
    const decaf = folder("four", "decaf");
    const decafId = await createWorkspace({ path: decaf, projectId: null });
    const project = await call<ProjectView>("POST", "/projects", {
      name: "Decaf",
      key: "DEC4",
      workspaceId: decafId,
    });
    expect(project.status, project.text).toBe(201);

    const forNewProject = await createWorkspace({ path: folder("four", "decaf", "fresh"), projectId: null });
    const created = await call<ProjectView>("POST", "/projects", {
      name: "Fresh",
      key: "FRSH",
      workspaceIds: [forNewProject],
    });
    expect(created.status, created.text).toBe(201);
    expect(created.body.workspaceIds).toEqual([forNewProject]);

    const taken = await call<ProjectView>("POST", "/projects", {
      name: "Second",
      key: "SND",
      workspaceIds: [decafId],
    });
    expect(taken.status, taken.text).toBe(201);
    expect(taken.body.workspaceIds).toEqual([decafId]);
    const former = await call<ProjectView>("GET", `/projects/${project.body.id}`);
    expect(former.body.workspaceIds).toEqual([]);
    expect((await projectsOf(decafId)).map((entry) => entry.id)).toEqual([taken.body.id]);

    const forSettings = await createWorkspace({ path: folder("four", "decaf", "settings"), projectId: project.body.id });
    const added = await call<ProjectView>("POST", `/projects/${project.body.id}/workspaces`, {
      workspaceId: forSettings,
    });
    expect(added.status, added.text).toBe(201);
    expect(added.body.workspaceIds).toContain(forSettings);
  });

  it("an existing workspace is never moved by the rule", async () => {
    const decaf = folder("three", "decaf");
    const inside = folder("three", "decaf", "existing");
    const decafId = await createWorkspace({ path: decaf, projectId: null });
    const project = await call<ProjectView>("POST", "/projects", {
      name: "Decaf",
      key: "DEC3",
      workspaceId: decafId,
    });
    expect(project.status, project.text).toBe(201);
    const existing = await createWorkspace({ path: inside, projectId: null });
    expect(await projectsOf(existing)).toEqual([]);

    const again = await call<WorkspaceCreateValue>("POST", "/workspaces", { path: inside });
    expect(again.status, again.text).toBe(201);
    expect(again.body.created).toBe(false);
    expect(await projectsOf(existing)).toEqual([]);
  });
});
