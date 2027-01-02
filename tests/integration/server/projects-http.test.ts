/**
 * @module harness/tests/integration/server/projects-http.test
 * @summary The folder routes of a project over HTTP: `POST /projects/:id/workspaces`
 * and `DELETE /projects/:id/workspaces/:workspaceId` answer 201, 200, 400, 404, 409 and 401.
 */
import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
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

const TOKEN = "projects-http-token";
const ALIAS = "projects-http";
const workRoot = mkdtempSync(join(tmpdir(), "harness-projects-http-"));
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
  defaults?: { provider?: string; model?: string; approvalMode?: string };
}

describe("harness server integration: the routes of the folders of a project", () => {
  let server: HarnessServer;
  let baseUrl = "";
  const headers = { "content-type": "application/json", authorization: `Bearer ${TOKEN}` };
  const call = <T = any>(method: string, path: string, body?: unknown, token = TOKEN) =>
    request<T>(`${baseUrl}${path}`, {
      method,
      headers: token
        ? { ...headers, authorization: `Bearer ${token}` }
        : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const workspacePaths: Record<string, string> = {};

  async function newWorkspace(title: string): Promise<string> {
    const path = join(workspaceRoot, title.toLowerCase());
    mkdirSync(path, { recursive: true });
    const created = await call<{ workspace: { workspaceId: string } }>(
      "POST",
      "/workspaces",
      { path, title }
    );
    expect(created.status, created.text).toBe(201);
    workspacePaths[created.body.workspace.workspaceId] = path;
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

  it("the routes of the folders answer 201, 200, 400, 404, 409 and 401", async () => {
    const main = await newWorkspace("Main");
    const second = await newWorkspace("Second");
    const foreign = await newWorkspace("Foreign");

    const created = await call<ProjectView>("POST", "/projects", {
      name: "Folders",
      key: "FLD",
      workspaceId: main,
    });
    expect(created.status, created.text).toBe(201);
    const project = created.body;

    const added = await call<ProjectView>(
      "POST",
      `/projects/${project.id}/workspaces`,
      { workspaceId: second }
    );
    expect(added.status, added.text).toBe(201);
    expect(added.body.workspaceId).toBe(main);
    expect(added.body.workspaceIds).toEqual([main, second]);

    const removed = await call<ProjectView>(
      "DELETE",
      `/projects/${project.id}/workspaces/${second}`
    );
    expect(removed.status, removed.text).toBe(200);
    expect(removed.body.workspaceIds).toEqual([main]);

    const missingFolder = await call(
      "POST",
      `/projects/${project.id}/workspaces`,
      {}
    );
    expect(missingFolder.status, missingFolder.text).toBe(400);

    const unknownProject = await call(
      "POST",
      "/projects/project-missing/workspaces",
      { workspaceId: second }
    );
    expect(unknownProject.status, unknownProject.text).toBe(404);

    const unknownWorkspace = await call(
      "POST",
      `/projects/${project.id}/workspaces`,
      { workspaceId: "workspace-missing" }
    );
    expect(unknownWorkspace.status, unknownWorkspace.text).toBe(404);

    const other = await call<ProjectView>("POST", "/projects", {
      name: "Owner",
      key: "OWN",
      workspaceId: foreign,
    });
    expect(other.status, other.text).toBe(201);
    const moved = await call<ProjectView>(
      "POST",
      `/projects/${project.id}/workspaces`,
      { workspaceId: foreign }
    );
    expect(moved.status, moved.text).toBe(201);
    expect(moved.body.workspaceIds).toContain(foreign);
    const keyInUse = await call("POST", "/projects", { name: "Again", key: "FLD" });
    expect(keyInUse.status, keyInUse.text).toBe(409);

    const unauthPost = await call(
      "POST",
      `/projects/${project.id}/workspaces`,
      { workspaceId: second },
      ""
    );
    expect(unauthPost.status).toBe(401);
    const unauthDelete = await call(
      "DELETE",
      `/projects/${project.id}/workspaces/${second}`,
      undefined,
      ""
    );
    expect(unauthDelete.status).toBe(401);
  });

  it("[C6] every route that puts a folder in another project moves it with no 409 and no move field", async () => {
    const main = await newWorkspace("RouteMain");
    const extra = await newWorkspace("RouteExtra");
    const foreign = await newWorkspace("RouteForeign");
    const w = await newWorkspace("RouteW");

    const owner = await call<ProjectView>("POST", "/projects", {
      name: "OwnerR",
      key: "OWNR",
      workspaceIds: [main, extra],
    });
    expect(owner.status, owner.text).toBe(201);
    const created = await call<ProjectView>("POST", "/projects", {
      name: "CreatedR",
      key: "CRTR",
      workspaceIds: [main],
    });
    expect(created.status, created.text).toBe(201);
    expect(created.body.workspaceIds).toEqual([main]);
    const ownerAfter = await call<ProjectView>("GET", `/projects/${owner.body.id}`);
    expect(ownerAfter.body.workspaceId).toBe(extra);
    expect(ownerAfter.body.workspaceIds).toEqual([extra]);
    expect((await projectsOf(main)).map((entry) => entry.id)).toEqual([created.body.id]);

    const patched = await call<ProjectView>("PATCH", `/projects/${created.body.id}`, {
      workspaceId: extra,
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.workspaceId).toBe(extra);
    const ownerAgain = await call<ProjectView>("GET", `/projects/${owner.body.id}`);
    expect(ownerAgain.body.workspaceId).toBeUndefined();
    expect(ownerAgain.body.workspaceIds).toEqual([]);

    const other = await call<ProjectView>("POST", "/projects", {
      name: "OtherR",
      key: "OTHR",
      workspaceId: foreign,
    });
    expect(other.status, other.text).toBe(201);
    const conflict = await call("PUT", `/projects/${created.body.id}/workspaces`, {
      workspaceId: foreign,
    });
    expect(conflict.status, conflict.text).toBe(409);
    const empty = await call<ProjectView>("POST", "/projects", {
      name: "EmptyR",
      key: "EMPR",
    });
    expect(empty.status, empty.text).toBe(201);
    const assigned = await call<ProjectView>("PUT", `/projects/${empty.body.id}/workspaces`, {
      workspaceId: foreign,
    });
    expect(assigned.status, assigned.text).toBe(200);
    expect(assigned.body.workspaceId).toBe(foreign);
    const otherAfter = await call<ProjectView>("GET", `/projects/${other.body.id}`);
    expect(otherAfter.body.workspaceIds).toEqual([]);
    expect((await projectsOf(foreign)).map((entry) => entry.id)).toEqual([empty.body.id]);

    const home = await call<ProjectView>("POST", "/projects", {
      name: "HomeR",
      key: "HOMR",
      workspaceId: w,
    });
    expect(home.status, home.text).toBe(201);
    const viaWorkspace = await call<ProjectView>("POST", `/workspaces/${w}/projects`, {
      projectId: empty.body.id,
      reassign: true,
    });
    expect(viaWorkspace.status, viaWorkspace.text).toBe(201);
    expect(viaWorkspace.body.workspaceId).toBe(w);
    const homeAfter = await call<ProjectView>("GET", `/projects/${home.body.id}`);
    expect(homeAfter.body.workspaceIds).toEqual([]);
    expect((await projectsOf(w)).map((entry) => entry.id)).toEqual([empty.body.id]);

    const target = await call<ProjectView>("POST", "/projects", {
      name: "TargetR",
      key: "TGTR",
    });
    expect(target.status, target.text).toBe(201);
    const added = await call<ProjectView>(
      "POST",
      `/projects/${target.body.id}/workspaces`,
      { workspaceId: w, move: false }
    );
    expect(added.status, added.text).toBe(201);
    expect(added.body.workspaceIds).toEqual([w]);
    expect((await projectsOf(w)).map((entry) => entry.id)).toEqual([target.body.id]);

    const moved = await call<{ workspace: { workspaceId: string }; created: boolean }>(
      "POST",
      "/workspaces",
      { path: workspacePaths[w], projectId: created.body.id }
    );
    expect(moved.status, moved.text).toBe(201);
    expect(moved.body.created).toBe(false);
    expect((await projectsOf(w)).map((entry) => entry.id)).toEqual([created.body.id]);
    expect(existsSync(workspacePaths[w])).toBe(true);
  });

  it("stores the defaults of a project, refuses a bad pair with 400 and clears with null", async () => {
    const main = await newWorkspace("Defaults");
    const created = await call<ProjectView>("POST", "/projects", {
      name: "Defaults",
      key: "DEF",
      workspaceId: main,
    });
    expect(created.status, created.text).toBe(201);
    const project = created.body;

    const saved = await call<ProjectView>("PATCH", `/projects/${project.id}`, {
      defaults: { provider: "deepseek", model: "deepseek-chat", approvalMode: "auto" },
    });
    expect(saved.status, saved.text).toBe(200);
    expect(saved.body.defaults).toEqual({
      provider: "deepseek",
      model: "deepseek-chat",
      approvalMode: "auto",
    });
    const read = await call<ProjectView>("GET", `/projects/${project.id}`);
    expect(read.status, read.text).toBe(200);
    expect(read.body.defaults).toEqual(saved.body.defaults);

    const whole = await call<ProjectView>("PATCH", `/projects/${project.id}`, {
      defaults: { approvalMode: "edits" },
    });
    expect(whole.status, whole.text).toBe(200);
    expect(whole.body.defaults).toEqual({ approvalMode: "edits" });

    const noProvider = await call("PATCH", `/projects/${project.id}`, {
      defaults: { model: "deepseek-chat" },
    });
    expect(noProvider.status, noProvider.text).toBe(400);
    const badMode = await call("PATCH", `/projects/${project.id}`, {
      defaults: { approvalMode: "yolo" },
    });
    expect(badMode.status, badMode.text).toBe(400);
    const emptyMode = await call("PATCH", `/projects/${project.id}`, {
      defaults: { approvalMode: "" },
    });
    expect(emptyMode.status, emptyMode.text).toBe(400);

    const cleared = await call<ProjectView>(
      "PATCH",
      `/projects/${project.id}`,
      { defaults: null }
    );
    expect(cleared.status, cleared.text).toBe(200);
    expect(cleared.body.defaults).toBeUndefined();
  });
});
