/**
 * @module harness/tests/integration/server/project-credentials.test
 * @summary A conversation of a folder asks its project's key first, then its folder's, then the general one.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  bootHarness,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const ORG_SECRET = "sk-project-credentials-org-secret";
const FOLDER_SECRET = "sk-project-credentials-folder-secret";
const PROJECT_SECRET = "sk-project-credentials-project-secret";
const ORG_SECRET_ENV = "PROJCRED_LLM_ORG_SECRET";
const FOLDER_SECRET_ENV = "PROJCRED_LLM_FOLDER_SECRET";
const PROJECT_SECRET_ENV = "PROJCRED_LLM_PROJECT_SECRET";
const PROVIDER_BASE_URL = "https://api.deepseek.invalid";

const root = mkdtempSync(join(tmpdir(), "harness-project-credentials-"));
const workspaceRoot = join(root, "ws");
mkdirSync(workspaceRoot, { recursive: true });

process.env.HARNESS__HOME = join(root, "home");
process.env.HARNESS__LLM__PROVIDER = "deepseek";
process.env.HARNESS__LLM__MODEL = "deepseek-chat";
process.env.HARNESS__LLM__API_KEY = "${credential:LLM_KEY}";
process.env.HARNESS__LLM__BASE_URL = PROVIDER_BASE_URL;
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env[ORG_SECRET_ENV] = ORG_SECRET;
process.env[FOLDER_SECRET_ENV] = FOLDER_SECRET;
process.env[PROJECT_SECRET_ENV] = PROJECT_SECRET;
process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = [
  ORG_SECRET_ENV,
  FOLDER_SECRET_ENV,
  PROJECT_SECRET_ENV,
].join(",");

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__MODEL",
  "HARNESS__LLM__API_KEY",
  "HARNESS__LLM__BASE_URL",
  "HARNESS__GUARD",
  "HARNESS__WORKSPACES__ROOTS",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  ORG_SECRET_ENV,
  FOLDER_SECRET_ENV,
  PROJECT_SECRET_ENV,
  "HARNESS__PROVIDERS__ENV_CREDENTIALS",
];

interface RecordedCall {
  url: string;
  authorization?: string;
}

describe("a conversation of a folder uses the key of its project, else of its folder, else the general one", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let realFetch: typeof fetch | undefined;
  const calls: RecordedCall[] = [];

  beforeAll(async () => {
    resetHarnessProcessState();
    realFetch = globalThis.fetch.bind(globalThis);
    globalThis.fetch = (async (
      url: string | URL | Request,
      init: RequestInit = {}
    ) => {
      const target = String(url);
      if (!target.startsWith(PROVIDER_BASE_URL)) {
        return realFetch!(url, init);
      }
      const headers = init.headers as Record<string, string> | undefined;
      calls.push({ url: target, authorization: headers?.authorization });
      return new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    }) as typeof fetch;
    server = await bootHarness({
      persistence: {
        adapter: "fs",
        root: join(root, "data"),
        alias: "project-credentials",
      },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-providers"],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    if (realFetch) globalThis.fetch = realFetch;
    await server?.close();
    for (const key of ENV_KEYS) delete process.env[key];
    await removeDir(root);
  });

  async function post(path: string, body: unknown) {
    return postJson(`${baseUrl}${path}`, body);
  }

  async function turn(sessionId: string, content: string, expected: number) {
    const sent = await post(`/sessions/${sessionId}/messages`, { content });
    expect(sent.status, sent.text).toBe(201);
    await vi.waitFor(
      () => {
        expect(calls.length).toBe(expected);
      },
      { timeout: 20000, interval: 50 }
    );
    return calls[expected - 1].authorization;
  }

  it("walks project, folder and general keys in order", async () => {
    const folderPath = join(workspaceRoot, "folder");
    mkdirSync(folderPath, { recursive: true });
    const createdFolder = await post("/workspaces", {
      path: folderPath,
      title: "Folder",
    });
    expect(createdFolder.status, createdFolder.text).toBe(201);
    const workspaceId: string = createdFolder.body.workspace.workspaceId;

    const createdProject = await post("/projects", {
      name: "Project",
      key: "PCRED",
      workspaceId,
    });
    expect(createdProject.status, createdProject.text).toBe(201);
    const projectId: string = createdProject.body.id;

    const orgBinding = await post("/credentials", {
      key: "LLM_KEY",
      secretRef: `secretRef:${ORG_SECRET_ENV}`,
    });
    expect(orgBinding.status, orgBinding.text).toBe(201);
    const folderBinding = await post(`/workspaces/${workspaceId}/credentials`, {
      key: "LLM_KEY",
      secretRef: `secretRef:${FOLDER_SECRET_ENV}`,
    });
    expect(folderBinding.status, folderBinding.text).toBe(201);
    const projectBinding = await post(`/projects/${projectId}/credentials`, {
      key: "LLM_KEY",
      secretRef: `secretRef:${PROJECT_SECRET_ENV}`,
    });
    expect(projectBinding.status, projectBinding.text).toBe(201);

    const createdSession = await post("/sessions", { workspaceId });
    expect(createdSession.status, createdSession.text).toBeLessThan(300);
    const sessionId: string = createdSession.body.sessionId;
    expect(createdSession.body.workspaceId).toBe(workspaceId);

    expect(await turn(sessionId, "one", 1)).toBe(`Bearer ${PROJECT_SECRET}`);

    const removedProject = await request(
      `${baseUrl}/credentials/${projectBinding.body.id}`,
      { method: "DELETE" }
    );
    expect([200, 204]).toContain(removedProject.status);
    expect(await turn(sessionId, "two", 2)).toBe(`Bearer ${FOLDER_SECRET}`);

    const removedFolder = await request(
      `${baseUrl}/credentials/${folderBinding.body.id}`,
      { method: "DELETE" }
    );
    expect([200, 204]).toContain(removedFolder.status);
    expect(await turn(sessionId, "three", 3)).toBe(`Bearer ${ORG_SECRET}`);
  });
});
