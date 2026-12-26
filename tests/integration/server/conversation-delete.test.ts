/**
 * @module harness/tests/integration/server/conversation-delete.test
 * @summary Integration coverage for deleting a conversation for good: the
 * workspace setting, the run guard, every owner that is cleaned, what survives,
 * delegated conversations, links, late writes, and recovery after a failure.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import {
  bootHarnessFromLib,
  libService,
} from "./terminal-server-support";
import {
  request,
  resetHarnessProcessState,
  serverUrl,
  type JsonResponse,
} from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { assertDeviceRoute } from "../../../src/shared/remote/device-routes";

const TOKEN = "conversation-delete-token";
const workRoot = mkdtempSync(join(tmpdir(), "harness-delete-"));
const workspaceRoot = join(workRoot, "workspace");
const harnessHome = join(workRoot, "home");
const dataRoot = join(workRoot, "data");
const DELETED_PLUGINS = [
  "@decaf-ts/harness-workspaces",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-inbox",
  "@decaf-ts/harness-browser",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-session-auto-resume",
];

mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const bearer = { authorization: `Bearer ${TOKEN}` };
const jsonHeaders = { "content-type": "application/json", ...bearer };

function call<T = any>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = jsonHeaders
): Promise<JsonResponse<T>> {
  return request<T>(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
let baseUrl = "";
let nextWorkspace = 0;

async function boot(nextDataRoot = dataRoot): Promise<void> {
  server = await bootHarnessFromLib({
    persistence: {
      adapter: "fs",
      alias: "conversation-delete",
      root: nextDataRoot,
    } as never,
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    enabledPlugins: DELETED_PLUGINS,
  });
  baseUrl = serverUrl(server);
}

async function setDeletion(allowed: boolean): Promise<void> {
  const response = await call("PUT", "/workspace-settings", {
    deleteConversations: allowed,
  });
  expect(response.status).toBe(200);
}

async function createWorkspace(label: string): Promise<{ workspaceId: string; path: string }> {
  const path = join(workspaceRoot, `ws-${label}-${++nextWorkspace}`);
  mkdirSync(path, { recursive: true });
  const opened = await call<{ workspace: { workspaceId: string } }>(
    "POST",
    "/workspaces",
    { path, title: label }
  );
  expect(opened.status).toBe(201);
  return { workspaceId: opened.body.workspace.workspaceId, path };
}

async function createSession(
  title: string,
  workspaceId?: string,
  extra: Record<string, unknown> = {}
): Promise<string> {
  const created = await call<{ sessionId: string }>("POST", "/sessions", {
    title,
    ...(workspaceId ? { workspaceId } : {}),
    ...extra,
  });
  expect(created.status).toBe(201);
  return created.body.sessionId;
}

function folderName(sessionId: string): string {
  return sessionId.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function writeSessionFolder(workspacePath: string, sessionId: string): string {
  const folder = join(workspacePath, ".harness", "sessions", folderName(sessionId));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "note.txt"), `inside ${sessionId}`, "utf8");
  return folder;
}

function walk(root: string): string[] {
  if (!existsSync(root)) return [];
  const files: string[] = [];
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  visit(root);
  return files.sort();
}

function snapshotTree(root: string): string {
  const hash = createHash("sha256");
  for (const file of walk(root)) {
    hash.update(relative(root, file));
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function filesMentioning(root: string, needle: string): string[] {
  return walk(root).filter((file) => {
    if (relative(root, file).includes(needle)) return true;
    try {
      return readFileSync(file, "utf8").includes(needle);
    } catch {
      return false;
    }
  });
}

function tableFiles(table: string): string[] {
  const dir = join(dataRoot, "fs", table);
  return walk(dir)
    .map((file) => relative(dir, file))
    .filter((file) => !file.startsWith("indexes"));
}

describe("conversation delete", () => {
  beforeAll(async () => {
    await boot();
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workRoot);
    for (const key of [
      "HARNESS__AUTH__TOKEN",
      "HARNESS__WORKSPACES__ROOTS",
      "HARNESS__TOOLS__WORKSPACE_ROOT",
      "HARNESS__HOME",
      "HARNESS__LLM__PROVIDER",
      "HARNESS__GUARD",
    ]) {
      delete process.env[key];
    }
  });

  it("C7 refuses while the setting is off, absent or invalid and changes no file", async () => {
    await setDeletion(false);
    const workspace = await createWorkspace("off");
    const sessionId = await createSession("Keep me", workspace.workspaceId);
    const folder = writeSessionFolder(workspace.path, sessionId);
    const beforeData = snapshotTree(dataRoot);
    const beforeFolder = snapshotTree(folder);
    const beforeWorkspace = snapshotTree(workspace.path);

    expect((await call("DELETE", `/sessions/${sessionId}`)).status).toBe(403);
    expect((await call("DELETE", `/sessions/${sessionId}`, undefined, {})).status).toBe(401);
    expect((await call("PUT", "/workspace-settings", { deleteConversations: "yes" })).status).toBe(400);
    expect(snapshotTree(dataRoot)).toBe(beforeData);
    expect(snapshotTree(folder)).toBe(beforeFolder);
    expect(snapshotTree(workspace.path)).toBe(beforeWorkspace);
    const settings = await libService<any>("harness-workspace-settings");
    const originalAllowed = settings.conversationsDeletable;
    settings.conversationsDeletable = async () => {
      throw new Error("settings failure");
    };
    try {
      expect((await call("DELETE", `/sessions/${sessionId}`)).status).toBe(403);
      expect(snapshotTree(dataRoot)).toBe(beforeData);
      expect(snapshotTree(folder)).toBe(beforeFolder);
      expect(snapshotTree(workspace.path)).toBe(beforeWorkspace);
    } finally {
      settings.conversationsDeletable = originalAllowed;
    }
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(200);
  });

  it("C8 refuses a device with the setting on", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("device");
    const sessionId = await createSession("Device", workspace.workspaceId);
    const route = server
      .routes()
      .find((entry) => entry.method === "DELETE" && entry.path.startsWith("/sessions/"));
    expect(route).toBeTruthy();
    expect(() =>
      assertDeviceRoute(
        { terminal: false } as never,
        "DELETE",
        route!.path
      )
    ).toThrow(/not open to a remote device/);
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(200);
  });

  it("C9 refuses with the activity, then stops and deletes with stopActivity", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("running");
    const sessionId = await createSession("Running", workspace.workspaceId);
    const tools = await libService<any>("harness-tools");
    const llm = await libService<any>("harness-llm");
    const agents = await libService<any>("harness-agents");
    const held = new Set<string>();
    const releaseTool = tools.register({
      name: "hold_delete_probe",
      description: "Holds until stopped",
      parameters: { type: "object", properties: {} },
      aliases: [],
      requiresApproval: false,
      definition() {
        return {
          name: "hold_delete_probe",
          description: "Holds until stopped",
          parameters: { type: "object", properties: {} },
          requiresApproval: false,
        };
      },
      async execute(_args: Record<string, any>, context: { sessionId: string; signal?: AbortSignal }) {
        held.add(context.sessionId);
        await new Promise<void>((resolve) => {
          if (context.signal?.aborted) return resolve();
          context.signal?.addEventListener("abort", () => resolve(), { once: true });
        });
        throw new Error("stopped");
      },
    });
    try {
      llm.providerService.enqueue({
        toolCalls: [
          { id: "call-delete-probe", name: "hold_delete_probe", arguments: "{}" },
        ],
        finishReason: "tool-calls",
      });
      const turn = agents.runTurn(sessionId, "go", {}).catch(() => undefined);
      await waitFor(async () => held.has(sessionId), (yes) => yes, 10_000, 25);

      const refused = await call<{ activity?: unknown[] }>("DELETE", `/sessions/${sessionId}`);
      expect(refused.status).toBe(409);
      expect(Array.isArray(refused.body.activity)).toBe(true);
      expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(200);

      const stopped = await call(
        "DELETE",
        `/sessions/${sessionId}?stopActivity=true`
      );
      expect(stopped.status).toBe(200);
      expect(stopped.body).toMatchObject({ sessionId, removed: [sessionId] });
      await turn;
      expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
    } finally {
      releaseTool();
    }
  });

  it("C10 removes everything of the conversation, core and plugins, and keeps the rest", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("all");
    const keepWorkspace = await createWorkspace("keep");
    const sessionId = await createSession("Delete all", workspace.workspaceId);
    const keptSessionId = await createSession("Keep others", keepWorkspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const registry = await libService<any>("harness-workspace-registry");
    const interactions = await libService<any>("harness-interactions");
    const permissions = await libService<any>("harness-permissions");
    const deliverables = await libService<any>("harness-deliverables");
    const { ScheduleService: LibScheduleService } = await import(
      "../../../lib/esm/backend/core/schedule/ScheduleService"
    );
    const schedules = LibScheduleService.current();
    const attachments = await libService<any>("harness-attachments");
    const browserTabs = await libService<any>("harness-browser-tabs");
    const terminalInteractions = await libService<any>("harness-terminal-interactions");
    const owner = { headers: { "x-harness-owner": "alice" } };

    const upload = await request<{ id: string; sha256: string; storageKey?: string }>(
      `${baseUrl}/attachments`,
      {
        method: "POST",
        headers: { ...jsonHeaders, "x-harness-owner": "alice" },
        body: JSON.stringify({
          filename: "note.txt",
          contentType: "text/plain",
          data: Buffer.from("attachment for one conversation", "utf8").toString("base64"),
        }),
      }
    );
    expect(upload.status).toBe(201);
    const attachmentId = upload.body.id;
    const viewPath = await attachments.readablePath(sessionId, attachmentId, owner);
    expect(viewPath).toBeTruthy();

    await sessions.append(sessionId, "user/message", {
      id: "user-attach",
      role: "user",
      content: "with attachment",
      attachments: [upload.body],
    });
    await call("POST", `/workspaces/sessions/${sessionId}/pin`);
    await call("POST", `/workspaces/sessions/${sessionId}/unread`);
    const interaction = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ id: "q1", question: "Which?" }] },
      timeoutMs: 0,
    });
    expect(interaction.id).toBeTruthy();
    await permissions.select(sessionId, "auto");
    const deliveredFile = join(workspace.path, "deliverable.txt");
    writeFileSync(deliveredFile, "delivered", "utf8");
    const deliverable = await deliverables.present(
      { path: "deliverable.txt", kind: "file" },
      { sessionId, workspaceRoot: workspace.path, owner: "alice" }
    );
    expect(deliverable.id).toBeTruthy();
    const createdSchedule = await schedules.create({
      title: "Reminder",
      prompt: "Ping",
      timing: { kind: "at", at: Date.now() + 3_600_000 },
      target: { kind: "session", sessionId },
      createdBySessionId: sessionId,
    });
    expect(createdSchedule.id).toBeTruthy();
    const core = await import("../../../node_modules/@decaf-ts/core/lib/esm/index");
    const { ScheduleDelivery } = await import(
      "../../../lib/esm/backend/core/schedule/models"
    );
    const deliveriesRepo = core.ModelService.forModel(ScheduleDelivery);
    await deliveriesRepo.create(
      new ScheduleDelivery({
        id: `delivery-${sessionId}`,
        scheduleId: createdSchedule.id,
        occurrenceAt: Date.now(),
        deliveredAt: Date.now(),
        sessionId,
        messageId: "msg-1",
      })
    );
    const folder = writeSessionFolder(workspace.path, sessionId);
    const keptFile = join(workspace.path, "user-work.txt");
    writeFileSync(keptFile, "the user's work stays", "utf8");

    const quotes = [{ id: "q1", kind: "file", path: "a.md", text: "@a.md" }];
    expect(
      (await call("PUT", `/files/sessions/${sessionId}/quotes`, { quotes })).status
    ).toBe(200);
    await browserTabs.save({
      id: `tab-${sessionId}`,
      sessionId,
      url: "https://example.test/",
      title: "Example",
      openedAt: Date.now(),
      usedAt: Date.now(),
      selectedAt: Date.now(),
    });
    const terminalRow = await terminalInteractions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ id: "tq", question: "Terminal?" }] },
      timeoutMs: 0,
    });
    expect(terminalRow.id).toBeTruthy();
    const { CliSession } = await import(
      "../../../plugins/providers/lib/esm/cli/shared/models/CliSession"
    );
    const cliRepo = core.ModelService.forModel(CliSession);
    await cliRepo.create(
      new CliSession({
        id: `claude.${sessionId}`,
        cli: "claude",
        sessionId,
        profile: "default",
        nativeId: "native-1",
        updatedAt: Date.now(),
      })
    );
    await sessions.append(sessionId, "interaction/question", {
      interaction: { id: "inbox-q1", payload: { questions: [{ question: "Inbox?" }] } },
    });
    const { AutoResumeMarker } = await import(
      "../../../plugins/session-auto-resume/lib/esm/models/auto-resume.models"
    );
    const markerRepo = core.ModelService.forModel(AutoResumeMarker);
    await markerRepo.create(
      new AutoResumeMarker({
        sessionId,
        awaitingDecision: false,
        updatedAt: Date.now(),
      })
    );
    const markerFile = join(
      dataRoot,
      "fs",
      "harness_session_auto_resume_markers",
      `${encodeURIComponent(sessionId)}.json`
    );
    await waitFor(async () => existsSync(markerFile), (yes) => yes, 5_000, 25);

    const deleted = await call(
      "DELETE",
      `/sessions/${sessionId}?stopActivity=true`
    );
    expect(deleted.status).toBe(200);
    expect(deleted.body.sessionId).toBe(sessionId);
    expect(deleted.body.removed).toEqual([sessionId]);

    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${keptSessionId}`)).status).toBe(200);
    const baseline = await registry.baseline();
    expect(baseline.archivedSessionIds).not.toContain(sessionId);
    expect(baseline.pinnedSessionIds).not.toContain(sessionId);
    expect(baseline.unreadSessionIds).not.toContain(sessionId);
    expect(existsSync(folder)).toBe(false);
    expect(existsSync(viewPath!)).toBe(false);
    expect(existsSync(keptFile)).toBe(true);
    expect(existsSync(deliveredFile)).toBe(true);
    expect(await interactions.read(interaction.id).catch(() => undefined)).toBeUndefined();
    expect((await permissions.selection(sessionId)).updatedAt).toBe(0);
    expect(
      (await deliverables.list({ headers: { "x-harness-owner": "alice" } })).some(
        (row: any) => row.sessionId === sessionId
      )
    ).toBe(false);
    expect((await schedules.list()).some((row: any) => row.targetSessionId === sessionId)).toBe(false);
    expect(tableFiles("harness_schedule_deliveries")).toEqual([]);
    expect(tableFiles("harness_attachments")).toEqual([]);
    expect(filesMentioning(join(dataRoot, "fs", "harness_attachments"), attachmentId)).toEqual([]);
    expect(tableFiles("harness_files_session_quotes").filter((file) => file.includes(sessionId))).toEqual([]);
    expect(filesMentioning(join(dataRoot, "fs", "harness_browser_tabs"), sessionId)).toEqual([]);
    expect(filesMentioning(join(dataRoot, "fs", "harness_terminal_interactions"), sessionId)).toEqual([]);
    expect(filesMentioning(join(dataRoot, "fs", "harness_cli_sessions"), sessionId)).toEqual([]);
    expect(filesMentioning(join(dataRoot, "fs", "harness_inbox_items"), sessionId)).toEqual([]);
    expect(existsSync(markerFile)).toBe(false);
    expect((await call("GET", `/files/sessions/${keptSessionId}/quotes`)).status).toBe(200);
  });

  it("C11 keeps forks, rewinds and shared attachments whole", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("fork");
    const sessionId = await createSession("Fork source", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const upload = await request<{ id: string; sha256: string }>(
      `${baseUrl}/attachments`,
      {
        method: "POST",
        headers: { ...jsonHeaders, "x-harness-owner": "alice" },
        body: JSON.stringify({
          filename: "shared.txt",
          contentType: "text/plain",
          data: Buffer.from("shared attachment bytes", "utf8").toString("base64"),
        }),
      }
    );
    expect(upload.status).toBe(201);
    const shared = upload.body;
    const upload2 = await request<{ id: string; sha256: string }>(
      `${baseUrl}/attachments`,
      {
        method: "POST",
        headers: { ...jsonHeaders, "x-harness-owner": "alice" },
        body: JSON.stringify({
          filename: "same-bytes.txt",
          contentType: "text/plain",
          data: Buffer.from("shared attachment bytes", "utf8").toString("base64"),
        }),
      }
    );
    expect(upload2.status).toBe(201);
    const upload3 = await request<{ id: string; sha256: string }>(
      `${baseUrl}/attachments`,
      {
        method: "POST",
        headers: { ...jsonHeaders, "x-harness-owner": "alice" },
        body: JSON.stringify({
          filename: "only.txt",
          contentType: "text/plain",
          data: Buffer.from("only this conversation", "utf8").toString("base64"),
        }),
      }
    );
    expect(upload3.status).toBe(201);
    await sessions.append(sessionId, "turn/start", { turnId: "t1" });
    const message = await sessions.append(sessionId, "user/message", {
      id: "user-fork",
      role: "user",
      content: "fork here",
      attachments: [shared],
    });
    await sessions.append(sessionId, "assistant/message", {
      message: { id: "a1", role: "assistant", content: "ok" },
    });
    await sessions.append(sessionId, "turn/end", { turnId: "t1", status: "completed" });
    const forked = await call<{ sessionId: string }>(
      "POST",
      `/sessions/${sessionId}/fork`,
      { messageId: message.id }
    );
    expect(forked.status).toBe(200);
    const forkId = forked.body.sessionId;
    // Cited by the source alone: one shares bytes with the kept attachment, the other is unique.
    await sessions.append(sessionId, "user/message", {
      id: "user-only",
      role: "user",
      content: "only here",
      attachments: [upload2.body, upload3.body],
    });

    const deleted = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    expect(deleted.status).toBe(200);
    expect((await call("GET", `/sessions/${forkId}`)).status).toBe(200);
    const forkEvents = await request<Array<Record<string, any>>>(
      `${baseUrl}/sessions/${forkId}/events`,
      { headers: bearer }
    );
    expect(forkEvents.status).toBe(200);
    expect(forkEvents.body.some((event) => event.type === "user/message")).toBe(true);
    // The shared attachment stays, the same bytes in another record stay, only the
    // attachment cited by no other conversation leaves.
    const attachments = await libService<any>("harness-attachments");
    expect(await attachments.get(shared.id, { headers: { "x-harness-owner": "alice" } })).toBeTruthy();
    expect((await attachments.get(upload3.body.id, { headers: { "x-harness-owner": "alice" } }).catch(() => undefined))).toBeUndefined();
    expect(tableFiles("harness_attachments")).toHaveLength(1);
  });

  it("C12 removes delegated conversations at two levels", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("delegated");
    const parent = await createSession("Parent", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const child = await sessions.createSession({
      title: "Child",
      origin: "subagent",
      parentSessionId: parent,
      workspaceId: workspace.workspaceId,
    });
    const grandchild = await sessions.createSession({
      title: "Grandchild",
      origin: "agentic",
      parentSessionId: child.sessionId,
      workspaceId: workspace.workspaceId,
    });
    const unrelated = await sessions.createSession({
      title: "Unrelated",
      origin: "fork",
      parentSessionId: parent,
      workspaceId: workspace.workspaceId,
    });
    const deleted = await call<{ removed: string[] }>(
      "DELETE",
      `/sessions/${parent}?stopActivity=true`
    );
    expect(deleted.status).toBe(200);
    expect(deleted.body.removed).toEqual(
      expect.arrayContaining([parent, child.sessionId, grandchild.sessionId])
    );
    for (const id of [parent, child.sessionId, grandchild.sessionId]) {
      expect((await call("GET", `/sessions/${id}`)).status).toBe(404);
    }
    expect((await call("GET", `/sessions/${unrelated.sessionId}`)).status).toBe(200);
  });

  it("C13 follows no link when removing the session folder", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("link");
    const sessionId = await createSession("Linked folder", workspace.workspaceId);
    const outside = join(workRoot, "outside-target");
    mkdirSync(outside, { recursive: true });
    const outsideFile = join(outside, "precious.txt");
    writeFileSync(outsideFile, "do not touch", "utf8");
    const sessionsDir = join(workspace.path, ".harness", "sessions");
    mkdirSync(sessionsDir, { recursive: true });
    symlinkSync(outside, join(sessionsDir, folderName(sessionId)));

    const deleted = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    expect(deleted.status).toBe(200);
    expect(existsSync(outsideFile)).toBe(true);
    expect(readFileSync(outsideFile, "utf8")).toBe("do not touch");
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
  });

  it("C14 a late event or message is 404 and the conversation does not come back", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("late");
    const sessionId = await createSession("Late", workspace.workspaceId);
    const deleted = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    expect(deleted.status).toBe(200);

    const sessions = await libService<any>("harness-sessions");
    let appendError: any;
    try {
      await sessions.append(sessionId, "user/message", {
        id: "late-message",
        role: "user",
        content: "late",
      });
    } catch (error: unknown) {
      appendError = error;
    }
    expect(appendError?.code ?? appendError?.status ?? 404).toBe(404);
    expect((await call("POST", `/sessions/${sessionId}/messages`, { content: "late" })).status).toBe(404);
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${sessionId}/events`)).status).toBe(404);
    const sessionsList = await call<Array<{ sessionId: string }>>("GET", "/sessions");
    expect(sessionsList.body.some((row) => row.sessionId === sessionId)).toBe(false);

    const { ScheduleService } = await import(
      "../../../lib/esm/backend/core/schedule/ScheduleService"
    );
    const schedules = ScheduleService.current();
    const late = await schedules.create({
      title: "Late schedule",
      prompt: "Ping a deleted conversation",
      timing: { kind: "at", at: Date.now() - 1_000 },
      target: { kind: "session", sessionId },
    });
    const tick = await schedules.deliverDue(Date.now(), { await: true });
    expect(tick.failed).toBeGreaterThan(0);
    expect(tick.failures.some((failure: any) => failure.scheduleId === late.id)).toBe(true);
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${sessionId}/events`)).status).toBe(404);
    await schedules.delete(late.id).catch(() => undefined);
  });

  it("C15 a failure leaves it archived and a second delete finishes, also after a restart", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("retry");
    const sessionId = await createSession("Retry me", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const registry = await libService<any>("harness-workspace-registry");
    const interactions = await libService<any>("harness-interactions");
    await sessions.append(sessionId, "user/message", {
      id: "retry-1",
      role: "user",
      content: "keep until retry",
    });

    const originalInteractionsDelete = interactions.deleteSession;
    interactions.deleteSession = async () => {
      throw new Error("owner failure");
    };
    try {
      const failed = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
      expect(failed.status).toBeGreaterThanOrEqual(400);
      expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(200);
      expect((await registry.baseline()).archivedSessionIds).toContain(sessionId);
    } finally {
      interactions.deleteSession = originalInteractionsDelete;
    }
    const second = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    expect(second.status).toBe(200);
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);

    // Failure in the middle of removing events; a second delete removes the rest.
    const eventsSession = await createSession("Fail events", workspace.workspaceId);
    for (const id of ["retry-e1", "retry-e2", "retry-e3"]) {
      await sessions.append(eventsSession, "user/message", {
        id,
        role: "user",
        content: id,
      });
    }
    const eventsRepo = (sessions as any).events;
    const originalEventsDelete = eventsRepo.delete;
    let eventDeletes = 0;
    eventsRepo.delete = async (...all: any[]) => {
      eventDeletes += 1;
      if (eventDeletes === 2) throw new Error("events failure");
      return originalEventsDelete.apply(eventsRepo, all);
    };
    try {
      const failed = await call("DELETE", `/sessions/${eventsSession}?stopActivity=true`);
      expect(failed.status).toBeGreaterThanOrEqual(400);
      expect((await call("GET", `/sessions/${eventsSession}`)).status).toBe(200);
      expect((await registry.baseline()).archivedSessionIds).toContain(eventsSession);
    } finally {
      eventsRepo.delete = originalEventsDelete;
    }
    const retriedEvents = await call("DELETE", `/sessions/${eventsSession}?stopActivity=true`);
    expect(retriedEvents.status).toBe(200);
    expect((await call("GET", `/sessions/${eventsSession}`)).status).toBe(404);

    // Failure removing the row after the events are gone; a second delete removes it.
    const rowSession = await createSession("Fail row", workspace.workspaceId);
    await sessions.append(rowSession, "user/message", {
      id: "retry-r1",
      role: "user",
      content: "row retry",
    });
    const sessionsRepo = (sessions as any).sessions;
    const originalRowDelete = sessionsRepo.delete;
    let rowDeletes = 0;
    sessionsRepo.delete = async (...all: any[]) => {
      rowDeletes += 1;
      if (rowDeletes === 1) throw new Error("row failure");
      return originalRowDelete.apply(sessionsRepo, all);
    };
    try {
      const failed = await call("DELETE", `/sessions/${rowSession}?stopActivity=true`);
      expect(failed.status).toBeGreaterThanOrEqual(400);
      expect((await call("GET", `/sessions/${rowSession}`)).status).toBe(200);
      expect((await registry.baseline()).archivedSessionIds).toContain(rowSession);
    } finally {
      sessionsRepo.delete = originalRowDelete;
    }
    const retriedRow = await call("DELETE", `/sessions/${rowSession}?stopActivity=true`);
    expect(retriedRow.status).toBe(200);
    expect((await call("GET", `/sessions/${rowSession}`)).status).toBe(404);

    // Failure at the marks step after events and the row left; a restart finishes it.
    const marksSession = await createSession("Fail marks", workspace.workspaceId);
    writeSessionFolder(workspace.path, marksSession);
    await sessions.append(marksSession, "user/message", {
      id: "retry-2",
      role: "user",
      content: "gone soon",
    });
    const originalForget = registry.forgetSession;
    registry.forgetSession = async () => {
      throw new Error("marks failure");
    };
    try {
      const failed = await call("DELETE", `/sessions/${marksSession}?stopActivity=true`);
      expect(failed.status).toBeGreaterThanOrEqual(400);
      expect((await call("GET", `/sessions/${marksSession}`)).status).toBe(404);
      expect((await registry.baseline()).archivedSessionIds).toContain(marksSession);
    } finally {
      registry.forgetSession = originalForget;
    }

    const updateSources = await libService<any>("harness-update-sources");
    await server.close();
    updateSources.sources?.clear();
    resetHarnessProcessState();
    await boot();
    const afterRestart = await call("DELETE", `/sessions/${marksSession}?stopActivity=true`);
    expect(afterRestart.status).toBe(200);
    const baseline = await (
      await libService<any>("harness-workspace-registry")
    ).baseline();
    expect(baseline.archivedSessionIds).not.toContain(marksSession);
    expect(existsSync(join(workspace.path, ".harness", "sessions", folderName(marksSession)))).toBe(false);
  });
});
