/**
 * @module harness/tests/integration/server/conversation-delete.test
 * @summary Integration coverage for deleting a conversation for good: the
 * workspace setting, the run guard, every owner that is cleaned, what survives,
 * delegated conversations, links, late writes, and recovery after a failure.
 */
import "reflect-metadata";
import { spawn, type ChildProcess } from "node:child_process";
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
import { dirname, join, relative } from "node:path";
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
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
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
  "@decaf-ts/harness-workflow",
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
  return callAt<T>(baseUrl, method, path, body, headers);
}

function callAt<T = any>(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = jsonHeaders
): Promise<JsonResponse<T>> {
  return request<T>(`${base}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

interface KillServerHandle {
  child: ChildProcess;
  ready: Promise<{
    port: number;
    sessionId: string;
    workspaceId?: string;
    base: string;
  }>;
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  output: () => string;
}

function startKillServer(env: NodeJS.ProcessEnv): KillServerHandle {
  const child = spawn(
    process.execPath,
    [join(process.cwd(), "tests/integration/server/fixtures/delete-kill-server.mjs")],
    { cwd: process.cwd(), env, stdio: ["ignore", "pipe", "pipe"] }
  );
  let output = "";
  let settled = false;
  let resolveReady!: (value: {
    port: number;
    sessionId: string;
    workspaceId?: string;
    base: string;
  }) => void;
  let rejectReady!: (reason: unknown) => void;
  const ready = new Promise<{
    port: number;
    sessionId: string;
    workspaceId?: string;
    base: string;
  }>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    rejectReady(new Error(`kill server did not start:\n${output}`));
  }, 60_000);
  const scan = (chunk: Buffer | string) => {
    output += String(chunk);
    if (settled) return;
    const line = output.split("\n").find((entry) => entry.startsWith("READY "));
    if (!line) return;
    try {
      const data = JSON.parse(line.slice(6)) as {
        port: number;
        sessionId: string;
        workspaceId?: string;
      };
      settled = true;
      clearTimeout(timer);
      resolveReady({ ...data, base: `http://127.0.0.1:${data.port}` });
    } catch (error) {
      settled = true;
      clearTimeout(timer);
      rejectReady(error);
    }
  };
  child.stdout?.on("data", scan);
  child.stderr?.on("data", scan);
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolve) =>
      child.once("exit", (code, signal) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          rejectReady(new Error(`kill server exited before ready:\n${output}`));
        }
        resolve({ code, signal });
      })
  );
  return { child, ready, exited, output: () => output };
}

async function stopKillServer(handle: KillServerHandle): Promise<void> {
  const { child, exited } = handle;
  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGTERM");
  }
  await Promise.race([exited, sleep(10_000)]);
  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
  }
  await exited;
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  what: string
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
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

async function restartServer(): Promise<void> {
  const updateSources = await libService<any>("harness-update-sources");
  await server.close();
  updateSources.sources?.clear();
  resetHarnessProcessState();
  await boot();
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

  it("C9 refuses with the activity, then stops, waits for the turn and deletes", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("running");
    const sessionId = await createSession("Running", workspace.workspaceId);
    const tools = await libService<any>("harness-tools");
    const llm = await libService<any>("harness-llm");
    const agents = await libService<any>("harness-agents");
    const held = new Set<string>();
    const aborted = new Set<string>();
    let releaseStopped!: () => void;
    const stopGate = new Promise<void>((resolve) => {
      releaseStopped = resolve;
    });
    const releaseTool = tools.register({
      name: "hold_delete_probe",
      description: "Holds until stopped and released",
      parameters: { type: "object", properties: {} },
      aliases: [],
      requiresApproval: false,
      definition() {
        return {
          name: "hold_delete_probe",
          description: "Holds until stopped and released",
          parameters: { type: "object", properties: {} },
          requiresApproval: false,
        };
      },
      async execute(_args: Record<string, any>, context: { sessionId: string; signal?: AbortSignal }) {
        held.add(context.sessionId);
        await new Promise<void>((resolve) => {
          const onStop = () => {
            aborted.add(context.sessionId);
            void stopGate.then(() => resolve());
          };
          if (context.signal?.aborted) return onStop();
          context.signal?.addEventListener("abort", onStop, { once: true });
        });
        throw new Error("stopped");
      },
    });
    let settlement = false;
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

      const pendingDelete = call(
        "DELETE",
        `/sessions/${sessionId}?stopActivity=true`
      );
      void pendingDelete.then(
        () => {
          settlement = true;
        },
        () => {
          settlement = true;
        }
      );
      await waitFor(async () => aborted.has(sessionId), (yes) => yes, 10_000, 25);
      await sleep(200);
      // The delete waits for the stopped turn to finish its final writes.
      expect(settlement).toBe(false);
      releaseStopped();

      const stopped = await pendingDelete;
      expect(stopped.status).toBe(200);
      expect(stopped.body).toMatchObject({ sessionId, removed: [sessionId] });
      await turn;
      expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
    } finally {
      releaseStopped();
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
    const spill = await libService<any>("harness-spill-store");
    const spilled = await spill.save({
      owner: { sessionId },
      suggestedName: "big.txt",
      content: "SPILLMARK only the deleted conversation has this text",
    });
    const keptSpill = await spill.save({
      owner: { sessionId: keptSessionId },
      suggestedName: "keep.txt",
      content: "KEEP_SPILL other conversation",
    });
    expect(existsSync(spilled.locator)).toBe(true);
    const poteto = await call("POST", `/workflow/sessions/${sessionId}/poteto`, {
      enabled: true,
    });
    expect(poteto.status).toBe(201);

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
    const { AutoResumeMarker, AutoResumeRun } = await import(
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
    const runRepo = core.ModelService.forModel(AutoResumeRun);
    await runRepo.create(
      new AutoResumeRun({
        runId: "run-delete",
        startedAt: Date.now(),
        items: [
          { sessionId, title: "SECRET_RUN_TITLE", status: "resumed" },
          { sessionId: keptSessionId, title: "Kept run title", status: "resumed" },
        ],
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
    const lateInteraction = await interactions
      .create({
        sessionId,
        kind: "question",
        payload: { questions: [{ id: "late-q", question: "Still there?" }] },
        timeoutMs: 0,
      })
      .then(
        () => undefined,
        (error) => error
      );
    expect((lateInteraction as any)?.code ?? (lateInteraction as any)?.status).toBe(404);
    const latePermission = await permissions.select(sessionId, "auto").then(
      () => undefined,
      (error) => error
    );
    expect((latePermission as any)?.code ?? (latePermission as any)?.status).toBe(404);
    expect(filesMentioning(join(dataRoot, "fs", "harness_interactions"), sessionId)).toEqual([]);
    expect(
      filesMentioning(join(dataRoot, "fs", "harness_permission_selections"), sessionId)
    ).toEqual([]);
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
    expect(filesMentioning(join(dataRoot, "fs", "harness_workflow_poteto_modes"), sessionId)).toEqual([]);
    expect(filesMentioning(join(dataRoot, "fs", "harness_session_auto_resume_runs"), sessionId)).toEqual([]);
    expect(filesMentioning(join(dataRoot, "fs", "harness_session_auto_resume_runs"), "SECRET_RUN_TITLE")).toEqual([]);
    const keptRun = await runRepo.read("run-delete");
    expect(keptRun.items.some((item: any) => item.sessionId === sessionId)).toBe(false);
    expect(keptRun.items.some((item: any) => item.sessionId === keptSessionId)).toBe(true);
    expect(existsSync(spilled.locator)).toBe(false);
    expect(existsSync(dirname(spilled.locator))).toBe(false);
    expect(existsSync(keptSpill.locator)).toBe(true);
    expect(filesMentioning(join(workspaceRoot, ".harness", "spill"), "SPILLMARK")).toEqual([]);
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

  it("C11b stops the delete on a doubt about who else cites an attachment", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("doubt");
    const sessionId = await createSession("Doubt source", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const upload = await request<{ id: string; sha256: string }>(`${baseUrl}/attachments`, {
      method: "POST",
      headers: { ...jsonHeaders, "x-harness-owner": "alice" },
      body: JSON.stringify({
        filename: "doubt.txt",
        contentType: "text/plain",
        data: Buffer.from("doubt attachment bytes", "utf8").toString("base64"),
      }),
    });
    expect(upload.status).toBe(201);
    const shared = upload.body;
    await sessions.append(sessionId, "turn/start", { turnId: "d1" });
    const message = await sessions.append(sessionId, "user/message", {
      id: "user-doubt",
      role: "user",
      content: "fork with attachment",
      attachments: [shared],
    });
    await sessions.append(sessionId, "assistant/message", {
      message: { id: "d-answer", role: "assistant", content: "ok" },
    });
    await sessions.append(sessionId, "turn/end", { turnId: "d1", status: "completed" });
    const forked = await call<{ sessionId: string }>("POST", `/sessions/${sessionId}/fork`, {
      messageId: message.id,
    });
    expect(forked.status).toBe(200);
    const forkId = forked.body.sessionId;
    const attachments = await libService<any>("harness-attachments");
    const owner = { headers: { "x-harness-owner": "alice" } };
    const attachmentStillThere = async (): Promise<void> => {
      expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(200);
      expect((await call("GET", `/sessions/${forkId}`)).status).toBe(200);
      const attachment = await attachments.get(shared.id, owner);
      expect(attachment).toBeTruthy();
      const content = await attachments.content(shared.id, owner);
      expect(Buffer.from(content.data).toString("utf8")).toBe("doubt attachment bytes");
    };

    const originalHistory = sessions.history;
    let failHistory = true;
    sessions.history = async (id: string, ...all: any[]) => {
      if (id === forkId && failHistory) {
        failHistory = false;
        throw Object.assign(new Error("EMFILE"), { code: "EMFILE" });
      }
      return originalHistory.apply(sessions, [id, ...all]);
    };
    let failed: JsonResponse;
    try {
      failed = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    } finally {
      sessions.history = originalHistory;
    }
    expect(failed.status).toBe(500);
    expect(JSON.stringify(failed.body)).toContain(forkId);
    await attachmentStillThere();

    const originalList = sessions.listSessions;
    let listCalls = 0;
    sessions.listSessions = async (...all: any[]) => {
      listCalls += 1;
      if (listCalls === 2) throw Object.assign(new Error("EMFILE"), { code: "EMFILE" });
      return originalList.apply(sessions, all);
    };
    let listFailed: JsonResponse;
    try {
      listFailed = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    } finally {
      sessions.listSessions = originalList;
    }
    expect(listFailed.status).toBe(500);
    await attachmentStillThere();

    const deleted = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    expect(deleted.status).toBe(200);
    expect((await call("GET", `/sessions/${forkId}`)).status).toBe(200);
    expect(await attachments.get(shared.id, owner)).toBeTruthy();
  });

  it("C11c removes attachment bytes before the record and finishes after a failure", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("bytes");
    const sessionId = await createSession("Bytes source", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const upload = await request<{ id: string; sha256: string }>(`${baseUrl}/attachments`, {
      method: "POST",
      headers: { ...jsonHeaders, "x-harness-owner": "alice" },
      body: JSON.stringify({
        filename: "unique.txt",
        contentType: "text/plain",
        data: Buffer.from("unique attachment bytes for the bytes-first check", "utf8").toString("base64"),
      }),
    });
    expect(upload.status).toBe(201);
    const attachment = upload.body;
    await sessions.append(sessionId, "user/message", {
      id: "user-bytes",
      role: "user",
      content: "only here",
      attachments: [attachment],
    });
    const attachments = await libService<any>("harness-attachments");
    const owner = { headers: { "x-harness-owner": "alice" } };
    const blobRoot = String((attachments as any).localBlobRoot);
    expect(walk(blobRoot).filter((file) => file.includes(attachment.sha256)).length).toBeGreaterThan(0);

    const store = (attachments as any).store;
    const originalStoreDelete = store.delete;
    let failBytes = true;
    store.delete = async (...all: any[]) => {
      if (failBytes) {
        failBytes = false;
        throw Object.assign(new Error("EIO"), { code: "EIO" });
      }
      return originalStoreDelete.apply(store, all);
    };
    let first: JsonResponse;
    try {
      first = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    } finally {
      store.delete = originalStoreDelete;
    }
    expect(first.status).toBe(500);
    expect(await attachments.get(attachment.id, owner)).toBeTruthy();
    expect(walk(blobRoot).filter((file) => file.includes(attachment.sha256)).length).toBeGreaterThan(0);

    const second = await call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
    expect(second.status).toBe(200);
    expect(
      await attachments.get(attachment.id, owner).catch(() => undefined)
    ).toBeUndefined();
    expect(walk(blobRoot).filter((file) => file.includes(attachment.sha256))).toEqual([]);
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

    // A link in the place of the sessions parent folder is not followed either.
    const parentWorkspace = await createWorkspace("parentlink");
    const parentSession = await createSession("Parent link", parentWorkspace.workspaceId);
    const outsideSessions = join(workRoot, "outside-sessions");
    const outsideChild = join(outsideSessions, folderName(parentSession));
    mkdirSync(outsideChild, { recursive: true });
    const parentPrecious = join(outsideChild, "precious.txt");
    writeFileSync(parentPrecious, "do not touch parent", "utf8");
    mkdirSync(join(parentWorkspace.path, ".harness"), { recursive: true });
    symlinkSync(outsideSessions, join(parentWorkspace.path, ".harness", "sessions"));
    expect((await call("DELETE", `/sessions/${parentSession}?stopActivity=true`)).status).toBe(200);
    expect(existsSync(parentPrecious)).toBe(true);
    expect(readFileSync(parentPrecious, "utf8")).toBe("do not touch parent");
    expect((await call("GET", `/sessions/${parentSession}`)).status).toBe(404);

    // A link in the place of `.harness` is not followed either.
    const harnessWorkspace = await createWorkspace("harnesslink");
    const harnessSession = await createSession("Harness link", harnessWorkspace.workspaceId);
    const outsideHarness = join(workRoot, "outside-harness");
    const harnessPrecious = join(outsideHarness, "sessions", folderName(harnessSession), "precious.txt");
    mkdirSync(dirname(harnessPrecious), { recursive: true });
    writeFileSync(harnessPrecious, "do not touch harness", "utf8");
    symlinkSync(outsideHarness, join(harnessWorkspace.path, ".harness"));
    expect((await call("DELETE", `/sessions/${harnessSession}?stopActivity=true`)).status).toBe(200);
    expect(existsSync(harnessPrecious)).toBe(true);
    expect(readFileSync(harnessPrecious, "utf8")).toBe("do not touch harness");
    expect((await call("GET", `/sessions/${harnessSession}`)).status).toBe(404);
  });

  it("C13b refuses a fork from the first step of a delete", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("forkbusy");
    const sessionId = await createSession("Fork busy", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const agents = await libService<any>("harness-agents");
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({ text: "done", finishReason: "stop" });
    await agents.runTurn(sessionId, "one", {});
    const events = await sessions.history(sessionId);
    const message = events.find((event: any) => event.type === "assistant/message");
    expect(message).toBeTruthy();

    const registry = await libService<any>("harness-workspace-registry");
    const originalArchive = registry.archiveSession;
    let entered!: () => void;
    const reached = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let releaseArchive!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseArchive = resolve;
    });
    registry.archiveSession = async (...all: any[]) => {
      entered();
      await gate;
      return originalArchive.apply(registry, all);
    };
    let deleting: Promise<JsonResponse> | undefined;
    try {
      deleting = call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
      await reached;
      const fork = await call("POST", `/sessions/${sessionId}/fork`, {
        messageId: message.id,
      });
      expect([404, 409]).toContain(fork.status);
    } finally {
      releaseArchive();
      registry.archiveSession = originalArchive;
    }
    const deleted = await deleting!;
    expect(deleted.status).toBe(200);
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
  });

  it("C13c two conversations that share a folder never delete each other's folder", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("sharedfolder");
    const sessions = await libService<any>("harness-sessions");
    const first = await sessions.createSession({
      sessionId: "team:1",
      title: "Team colon",
      workspaceId: workspace.workspaceId,
    });
    const second = await sessions.createSession({
      sessionId: "team_1",
      title: "Team underscore",
      workspaceId: workspace.workspaceId,
    });
    expect(first.sessionId).toBe("team:1");
    expect(second.sessionId).toBe("team_1");
    const folder = writeSessionFolder(workspace.path, "team:1");
    const sentinel = join(folder, "note.txt");
    expect(existsSync(sentinel)).toBe(true);

    const removedFirst = await call(
      "DELETE",
      `/sessions/${encodeURIComponent("team:1")}?stopActivity=true`
    );
    expect(removedFirst.status).toBe(200);
    expect(existsSync(sentinel)).toBe(true);
    expect((await call("GET", `/sessions/team_1`)).status).toBe(200);

    const removedSecond = await call("DELETE", `/sessions/team_1?stopActivity=true`);
    expect(removedSecond.status).toBe(200);
    expect(existsSync(folder)).toBe(false);
  });

  it("C14 a late event, message, schedule or workflow is 404 after a restart", async () => {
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
    expect(appendError).toBeDefined();
    expect(appendError?.code).toBe(404);
    expect((await call("POST", `/sessions/${sessionId}/messages`, { content: "late" })).status).toBe(404);
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${sessionId}/events`)).status).toBe(404);
    const sessionsList = await call<Array<{ sessionId: string }>>("GET", "/sessions");
    expect(sessionsList.body.some((row) => row.sessionId === sessionId)).toBe(false);

    const { ScheduleService } = await import(
      "../../../lib/esm/backend/core/schedule/ScheduleService"
    );
    const { Schedule } = await import("../../../lib/esm/backend/core/schedule/models");
    const schedules = ScheduleService.current();
    let scheduleError: any;
    try {
      await schedules.create({
        title: "Late schedule",
        prompt: "Ping a deleted conversation",
        timing: { kind: "at", at: Date.now() - 1_000 },
        target: { kind: "session", sessionId },
      });
    } catch (error: unknown) {
      scheduleError = error;
    }
    expect(scheduleError).toBeDefined();
    expect(scheduleError?.code).toBe(404);

    // A schedule row left by an older version is still refused by the
    // restarted scheduler and does not bring the conversation back.
    await schedules.list();
    const now = Date.now() - 1_000;
    await (schedules as any).schedules.create(
      new Schedule({
        id: "late-rogue",
        revision: 1,
        title: "Late rogue",
        prompt: "Ping a deleted conversation after restart",
        kind: "at",
        status: "active",
        targetKind: "session",
        targetSessionId: sessionId,
        at: now,
        scheduledAt: now,
        weekdays: [],
        deliveredCount: 0,
        createdAt: now,
        updatedAt: now,
      })
    );

    await restartServer();

    const sessionsAfter = await libService<any>("harness-sessions");
    let afterAppendError: any;
    try {
      await sessionsAfter.append(sessionId, "user/message", {
        id: "late-after-restart",
        role: "user",
        content: "still late",
      });
    } catch (error: unknown) {
      afterAppendError = error;
    }
    expect(afterAppendError).toBeDefined();
    expect(afterAppendError?.code).toBe(404);

    const agents = await libService<any>("harness-agents");
    let runError: any;
    try {
      await agents.runTurn(sessionId, "late turn", {});
    } catch (error: unknown) {
      runError = error;
    }
    if (runError !== undefined) {
      expect(runError?.code).toBe(404);
    }

    const { ScheduleService: RestartedScheduleService } = await import(
      "../../../lib/esm/backend/core/schedule/ScheduleService"
    );
    const restartedSchedules = RestartedScheduleService.current();
    const tick = await restartedSchedules.deliverDue(Date.now(), { await: true });
    expect(tick.failed).toBeGreaterThan(0);
    expect(tick.failures.some((failure: any) => failure.scheduleId === "late-rogue")).toBe(true);

    const poteto = await call("POST", `/workflow/sessions/${sessionId}/poteto`, {
      enabled: true,
    });
    expect(poteto.status).toBe(404);
    expect((await call("POST", `/sessions/${sessionId}/messages`, { content: "late" })).status).toBe(404);
    expect((await call("GET", `/sessions/${sessionId}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${sessionId}/events`)).status).toBe(404);
    const listAfter = await call<Array<{ sessionId: string }>>("GET", "/sessions");
    expect(listAfter.body.some((row) => row.sessionId === sessionId)).toBe(false);
    expect(filesMentioning(join(dataRoot, "fs", "harness_workflow_poteto_modes"), sessionId)).toEqual([]);
    await restartedSchedules.delete("late-rogue").catch(() => undefined);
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

    // Only its marks were left: the start finishes it.
    await restartServer();
    const afterRestart = await call("DELETE", `/sessions/${marksSession}?stopActivity=true`);
    expect(afterRestart.status).toBe(404);
    expect((await call("GET", `/sessions/${marksSession}`)).status).toBe(404);
    const baseline = await (
      await libService<any>("harness-workspace-registry")
    ).baseline();
    expect(baseline.archivedSessionIds).not.toContain(marksSession);
    expect(existsSync(join(workspace.path, ".harness", "sessions", folderName(marksSession)))).toBe(false);
  });

  const PARENT_KILL_STEPS = [
    "archive",
    "record",
    "closed",
    "bytes",
    "spill",
    "plugins",
    "folder",
    "members",
    "marks",
    "events",
    "beforerow",
    "row",
  ];
  const CHILD_KILL_STEPS = [
    "archive",
    "closed",
    "bytes",
    "spill",
    "plugins",
    "folder",
    "events",
    "beforerow",
    "row",
  ];

  it.each([
    ["conversation", PARENT_KILL_STEPS],
    ["delegated child", CHILD_KILL_STEPS],
  ])("C15 with a real SIGKILL at each deletion step of the %s leaves it archived and finishes on retry", async (label, steps) => {
    const ofChild = label === "delegated child";
    const { NODE_OPTIONS: _nodeOptions, ...baseEnv } = process.env;
    for (const step of steps) {
      const stepRoot = join(workRoot, `stop-${ofChild ? "child-" : ""}${step}`);
      const wsRoot = join(stepRoot, "workspace-root");
      const wsPath = join(wsRoot, "ws");
      const home = join(stepRoot, "home");
      const data = join(stepRoot, "data");
      mkdirSync(wsPath, { recursive: true });
      mkdirSync(home, { recursive: true });
      mkdirSync(data, { recursive: true });
      const sessionId = `kill-${step}`;
      const childId = `born-${step}`;
      const bystanderId = `bystander-${step}`;
      const target = ofChild ? childId : sessionId;
      const commonEnv: NodeJS.ProcessEnv = {
        ...baseEnv,
        NODE_OPTIONS: "",
        DELETE_KILL_DATA_ROOT: data,
        DELETE_KILL_WORKSPACE_PATH: wsPath,
        DELETE_KILL_SESSION: sessionId,
        DELETE_KILL_CHILD: childId,
        DELETE_KILL_BYSTANDER: bystanderId,
        DELETE_KILL_TARGET: target,
        DELETE_KILL_PLUGINS: JSON.stringify(DELETED_PLUGINS),
        HARNESS__WORKSPACES__ROOTS: wsRoot,
        HARNESS__TOOLS__WORKSPACE_ROOT: wsRoot,
        HARNESS__HOME: home,
        HARNESS__AUTH__TOKEN: TOKEN,
        HARNESS__LLM__PROVIDER: "mock",
        HARNESS__GUARD: "auto",
      };
      for (const key of Object.keys(commonEnv)) {
        if (key.startsWith("VITEST")) delete commonEnv[key];
      }
      const first = startKillServer({
        ...commonEnv,
        DELETE_KILL_STEP: step,
        DELETE_KILL_SEED: "1",
      });
      let second: KillServerHandle | undefined;
      try {
        const info = await first.ready.catch((error: unknown) => {
          throw new Error(`${String(error)}\n${first.output()}`);
        });
        const enabled = await callAt(info.base, "PUT", "/workspace-settings", {
          deleteConversations: true,
        });
        expect(enabled.status).toBe(200);
        const deletion = callAt(
          info.base,
          "DELETE",
          `/sessions/${sessionId}?stopActivity=true`
        ).then(
          (response) => ({ response }),
          (error) => ({ error })
        );
        const firstOutcome = await Promise.race([
          first.exited.then((exit) => ({ exit })),
          deletion,
        ]);
        if ("response" in firstOutcome) {
          throw new Error(
            `DELETE finished (${firstOutcome.response.status}) before ${step} SIGKILL:\n${first.output()}`
          );
        }
        const exit = await withTimeout(
          first.exited,
          60_000,
          `SIGKILL wait at ${step}`
        );
        expect(exit.signal).toBe("SIGKILL");
        await withTimeout(deletion, 10_000, "delete request settle");

        second = startKillServer({
          ...commonEnv,
          DELETE_KILL_STEP: "",
          DELETE_KILL_SEED: "0",
        });
        const restarted = await second.ready.catch((error: unknown) => {
          throw new Error(`${String(error)}\n${second!.output()}`);
        });
        const read = await callAt(
          restarted.base,
          "GET",
          `/sessions/${sessionId}`
        );
        const activity = await callAt<any>(
          restarted.base,
          "GET",
          `/workspaces/${info.workspaceId}/activity`
        );
        expect(activity.status).toBe(200);
        const archived: string[] = activity.body?.archivedSessionIds ?? [];
        if (read.status === 200) {
          expect(archived).toContain(sessionId);
        } else {
          expect(read.status).toBe(404);
        }
        if (step === "row" && ofChild) {
          expect((await callAt(restarted.base, "GET", `/sessions/${childId}`)).status).toBe(404);
        } else if (step === "row") {
          expect(read.status).toBe(404);
        }
        if (step === "marks") {
          expect(read.status).toBe(404);
        }
        // The activity counts the members of the workspace; the marks outlive that place.
        const marked = await callAt<any>(restarted.base, "GET", "/workspaces/baseline");
        const needsWork =
          read.status === 200 || marked.body.archivedSessionIds.includes(sessionId);
        // Without a row only marks were left, and the start took them.
        const rowLeft = !["row", "members", "marks"].includes(step);
        expect(needsWork).toBe(ofChild || rowLeft);
        if (!rowLeft) expect(marked.body.archivedSessionIds).not.toContain(target);
        const registryFile = join(
          data,
          "fs",
          "harness_workspace_registry",
          "workspace-registry.json"
        );
        if (needsWork) {
          // The child is archived too while a row of it or a mark is left.
          const childRow = await callAt(restarted.base, "GET", `/sessions/${childId}`);
          const marks = readFileSync(registryFile, "utf8");
          if (childRow.status === 200 && (ofChild || step !== "archive")) {
            expect(marks).toContain(childId);
          }
          if (step !== "archive" && rowLeft) {
            // What is half gone is never given back.
            const back = await callAt(
              restarted.base,
              "POST",
              `/workspaces/sessions/${target}/unarchive`
            );
            expect(back.status).toBe(409);
          }
        }
        const retried = await callAt(
          restarted.base,
          "DELETE",
          `/sessions/${sessionId}?stopActivity=true`
        );
        if (needsWork) {
          expect(retried.status).toBe(200);
        } else {
          expect(retried.status).toBe(404);
        }
        expect(
          (
            await callAt(
              restarted.base,
              "GET",
              `/sessions/${sessionId}`
            )
          ).status
        ).toBe(404);
        const afterActivity = await callAt<any>(
          restarted.base,
          "GET",
          `/workspaces/${info.workspaceId}/activity`
        );
        expect(afterActivity.body?.archivedSessionIds ?? []).not.toContain(
          sessionId
        );
        const view = await callAt<any>(
          restarted.base,
          "GET",
          `/workspaces/${info.workspaceId}`
        );
        expect(view.status).toBe(200);
        expect(view.body?.sessionIds ?? []).not.toContain(sessionId);
        expect(
          existsSync(join(wsPath, ".harness", "sessions", folderName(sessionId)))
        ).toBe(false);
        for (const place of [data, wsRoot]) {
          expect(filesMentioning(place, sessionId)).toEqual([]);
          expect(filesMentioning(place, childId)).toEqual([]);
        }

        const kept = await callAt<any>(restarted.base, "GET", "/workspaces/baseline");
        expect(kept.body.pinnedSessionIds).toEqual([bystanderId]);
        expect(
          kept.body.items.some((item: any) => item.sessionIds.includes(bystanderId))
        ).toBe(true);
        const keptEvents = await callAt<any[]>(
          restarted.base,
          "GET",
          `/sessions/${bystanderId}/events`
        );
        expect(
          keptEvents.body.filter((event) => event.type === "user/message")
        ).toHaveLength(61);
        expect(
          readFileSync(
            join(`${wsPath}-other`, ".harness", "sessions", bystanderId, "note.txt"),
            "utf8"
          )
        ).toBe(`inside ${bystanderId}`);
      } finally {
        await stopKillServer(first);
        if (second) await stopKillServer(second);
      }
    }
  }, 400_000);

  it("C15b finishes a delegated child after a failed folder or mark step", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("child-retry");
    const sessions = await libService<any>("harness-sessions");
    const registry = await libService<any>("harness-workspace-registry");
    const deletion = await libService<any>("harness-session-deletion");

    const makeChild = async (label: string) => {
      const parent = await createSession(`Parent ${label}`, workspace.workspaceId);
      const child = await sessions.createSession({
        title: `Child ${label}`,
        origin: "subagent",
        parentSessionId: parent,
        workspaceId: workspace.workspaceId,
      });
      const parentFolder = writeSessionFolder(workspace.path, parent);
      const childFolder = writeSessionFolder(workspace.path, child.sessionId);
      return { parent, childId: child.sessionId as string, parentFolder, childFolder };
    };

    // The folder removal of the child fails once: the child row stays, so the
    // next delete of the parent finds it and finishes the child.
    const one = await makeChild("folder");
    const originalRemove = deletion.removeSessionFolder;
    let removedOnce = false;
    deletion.removeSessionFolder = async (session: any, ...all: any[]) => {
      const id = typeof session === "string" ? session : session?.sessionId;
      if (id === one.childId && !removedOnce) {
        removedOnce = true;
        throw new Error("folder failure");
      }
      return originalRemove.call(deletion, session, ...all);
    };
    try {
      const failed = await call("DELETE", `/sessions/${one.parent}?stopActivity=true`);
      expect(failed.status).toBeGreaterThanOrEqual(400);
      expect((await call("GET", `/sessions/${one.parent}`)).status).toBe(200);
      expect((await call("GET", `/sessions/${one.childId}`)).status).toBe(200);
      expect((await registry.baseline()).archivedSessionIds).toContain(one.childId);
      expect(existsSync(one.childFolder)).toBe(true);
    } finally {
      deletion.removeSessionFolder = originalRemove;
    }
    const retried = await call<{ removed: string[] }>(
      "DELETE",
      `/sessions/${one.parent}?stopActivity=true`
    );
    expect(retried.status).toBe(200);
    expect(retried.body.removed).toEqual(expect.arrayContaining([one.parent, one.childId]));
    expect((await call("GET", `/sessions/${one.parent}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${one.childId}`)).status).toBe(404);
    expect(existsSync(one.parentFolder)).toBe(false);
    expect(existsSync(one.childFolder)).toBe(false);
    expect((await registry.baseline()).archivedSessionIds).not.toContain(one.childId);

    // The mark removal of the child fails once after its row is gone: the
    // parent delete itself finishes the child, removes its folder and clears
    // its archived mark.
    const two = await makeChild("marks");
    const originalForget = registry.forgetSession;
    let forgotOnce = false;
    registry.forgetSession = async (id: string, ...all: any[]) => {
      if (id === two.childId && !forgotOnce) {
        forgotOnce = true;
        throw new Error("marks failure");
      }
      return originalForget.apply(registry, [id, ...all]);
    };
    let finished: { status: number; body: { removed: string[] } };
    try {
      finished = await call<{ removed: string[] }>(
        "DELETE",
        `/sessions/${two.parent}?stopActivity=true`
      );
    } finally {
      registry.forgetSession = originalForget;
    }
    expect(finished.status).toBe(200);
    expect(finished.body.removed).toEqual(expect.arrayContaining([two.parent, two.childId]));
    expect((await call("GET", `/sessions/${two.parent}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${two.childId}`)).status).toBe(404);
    expect(existsSync(two.childFolder)).toBe(false);
    expect((await registry.baseline()).archivedSessionIds).not.toContain(two.childId);

    // A child row is already gone while the registry still names it (a stop
    // between the row removal and the mark removal): deleting the parent
    // finishes the child folder and mark.
    const three = await makeChild("orphan");
    const originalDelete = sessions.deleteSession;
    sessions.deleteSession = async (id: string, ...all: any[]) => {
      if (id === three.parent) throw new Error("stopped before the parent row");
      return originalDelete.apply(sessions, [id, ...all]);
    };
    try {
      expect(
        (await call("DELETE", `/sessions/${three.parent}?stopActivity=true`)).status
      ).toBeGreaterThanOrEqual(400);
    } finally {
      sessions.deleteSession = originalDelete;
    }
    expect((await call("GET", `/sessions/${three.childId}`)).status).toBe(404);
    expect((await registry.baseline()).archivedSessionIds).toContain(three.childId);
    const cleaned = await call<{ removed: string[] }>(
      "DELETE",
      `/sessions/${three.parent}?stopActivity=true`
    );
    expect(cleaned.status).toBe(200);
    expect(cleaned.body.removed).toEqual(expect.arrayContaining([three.parent, three.childId]));
    expect((await call("GET", `/sessions/${three.parent}`)).status).toBe(404);
    expect((await call("GET", `/sessions/${three.childId}`)).status).toBe(404);
    expect(existsSync(three.childFolder)).toBe(false);
    expect((await registry.baseline()).archivedSessionIds).not.toContain(three.childId);

    // The own delete of a child was cut after its row left: the delete of its
    // parent finishes that one too, and the record is empty on disk.
    const four = await makeChild("own");
    let cut = false;
    registry.forgetSession = async (id: string, ...all: any[]) => {
      if (id === four.childId && !cut) {
        cut = true;
        throw new Error("marks failure");
      }
      return originalForget.apply(registry, [id, ...all]);
    };
    try {
      expect(
        (await call("DELETE", `/sessions/${four.childId}?stopActivity=true`)).status
      ).toBeGreaterThanOrEqual(400);
      const parentGone = await call("DELETE", `/sessions/${four.parent}?stopActivity=true`);
      expect(parentGone.status).toBe(200);
      expect(parentGone.body.removed).toEqual([four.parent, four.childId]);
    } finally {
      registry.forgetSession = originalForget;
    }
    const stored = JSON.parse(
      readFileSync(
        join(dataRoot, "fs", "harness_workspace_registry", "workspace-registry.json"),
        "utf8"
      )
    );
    expect(JSON.stringify(stored)).not.toContain(four.childId);
    expect(JSON.stringify(stored)).not.toContain(four.parent);
  });

  const uploadText = async (name: string, text: string) => {
    const upload = await request<{ id: string; sha256: string }>(`${baseUrl}/attachments`, {
      method: "POST",
      headers: { ...jsonHeaders, "x-harness-owner": "alice" },
      body: JSON.stringify({
        filename: name,
        contentType: "text/plain",
        data: Buffer.from(text, "utf8").toString("base64"),
      }),
    });
    expect(upload.status).toBe(201);
    return upload.body;
  };
  const statusOf = (work: Promise<unknown>): Promise<unknown> =>
    work.then(
      () => "accepted",
      (error: any) => error?.code ?? error?.status
    );

  it("C18 touches nothing of a conversation created, moved or pinned while it runs, nor of an orphan mark", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("busy");
    const elsewhere = await createWorkspace("elsewhere");
    const sessions = await libService<any>("harness-sessions");
    const registry = await libService<any>("harness-workspace-registry");
    const attachments = await libService<any>("harness-attachments");
    const bus = await libService<any>("harness-event-bus");
    const parent = await createSession("Busy parent", workspace.workspaceId);
    const child = await sessions.createSession({
      title: "Busy child",
      origin: "subagent",
      parentSessionId: parent,
      workspaceId: workspace.workspaceId,
    });
    const moved = await createSession("Moved meanwhile", workspace.workspaceId);
    // A mark whose row is missing is of nobody this delete knows.
    const orphan = await createSession("Orphan mark", elsewhere.workspaceId);
    const orphanFolder = writeSessionFolder(elsewhere.path, orphan);
    await registry.archiveSession(orphan, { stopActivity: true });
    await sessions.deleteSession(orphan);
    // Nor is a fork of the parent whose own delete was cut.
    const { sessionId: fork } = await sessions.createSession({
      title: "Fork cut",
      origin: "fork",
      parentSessionId: parent,
    });
    const originalForget = registry.forgetSession;
    registry.forgetSession = async () => {
      throw new Error("marks failure");
    };
    try {
      expect(
        (await call("DELETE", `/sessions/${fork}?stopActivity=true`)).status
      ).toBeGreaterThanOrEqual(400);
    } finally {
      registry.forgetSession = originalForget;
    }

    const told: string[] = [];
    const release = bus.register("session/change", "parallel", (change: any) => {
      if (change?.type === "deleted") told.push(change.sessionId);
    });
    let created = "";
    let createdFolder = "";
    let attachmentId = "";
    const originalDelete = sessions.deleteSession;
    sessions.deleteSession = async (id: string, ...all: any[]) => {
      const answer = await originalDelete.apply(sessions, [id, ...all]);
      if (id !== child.sessionId) return answer;
      created = await createSession("Created meanwhile", elsewhere.workspaceId);
      createdFolder = writeSessionFolder(elsewhere.path, created);
      const attachment = await uploadText("meanwhile.txt", "created while a delete runs");
      attachmentId = attachment.id;
      await sessions.append(created, "user/message", {
        id: "meanwhile",
        role: "user",
        content: "mine",
        attachments: [attachment],
      });
      expect((await call("POST", `/workspaces/sessions/${created}/pin`)).status).toBeLessThan(300);
      const moving = await call("POST", `/sessions/${moved}/context`, {
        workspaceId: elsewhere.workspaceId,
      });
      expect(moving.status).toBeLessThan(300);
      return answer;
    };
    let deleted: JsonResponse;
    try {
      deleted = await call("DELETE", `/sessions/${parent}?stopActivity=true`);
    } finally {
      sessions.deleteSession = originalDelete;
      release();
    }
    expect(deleted.status).toBe(200);
    expect((deleted.body as any).removed).toEqual([parent, child.sessionId]);
    expect(told.sort()).toEqual([parent, child.sessionId].sort());
    expect(readFileSync(join(createdFolder, "note.txt"), "utf8")).toBe(`inside ${created}`);
    expect(await sessions.history(created)).toHaveLength(1);
    expect(
      await attachments.get(attachmentId, { headers: { "x-harness-owner": "alice" } })
    ).toBeTruthy();
    const baseline = await registry.baseline();
    expect(baseline.pinnedSessionIds).toContain(created);
    const place = baseline.items.find(
      (item: any) => item.workspaceId === elsewhere.workspaceId
    );
    expect(place.sessionIds).toEqual(expect.arrayContaining([created, moved, orphan]));
    expect(baseline.archivedSessionIds).toContain(orphan);
    expect(existsSync(orphanFolder)).toBe(true);
    expect(baseline.archivedSessionIds).toContain(fork);
    expect((await call("DELETE", `/sessions/${fork}?stopActivity=true`)).status).toBe(200);
    expect((await registry.baseline()).archivedSessionIds).not.toContain(fork);
  });

  it("C18b keeps the folder of an id that looks alike, asked for while the folder leaves", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("alike");
    const sessions = await libService<any>("harness-sessions");
    const deletion = await libService<any>("harness-session-deletion");
    await sessions.createSession({
      sessionId: "alike:1",
      title: "Alike",
      workspaceId: workspace.workspaceId,
    });
    const folder = writeSessionFolder(workspace.path, "alike:1");
    const originalRemove = deletion.removeSessionFolder;
    const originalList = sessions.listSessions;
    let asked: unknown;
    deletion.removeSessionFolder = async (...all: any[]) => {
      sessions.listSessions = async (...listArgs: any[]) => {
        const rows = await originalList.apply(sessions, listArgs);
        asked ??= await statusOf(
          sessions.createSession({
            sessionId: "alike_1",
            title: "Alike too",
            workspaceId: workspace.workspaceId,
          })
        );
        return rows;
      };
      try {
        return await originalRemove.apply(deletion, all);
      } finally {
        sessions.listSessions = originalList;
      }
    };
    try {
      expect(
        (await call("DELETE", `/sessions/${encodeURIComponent("alike:1")}?stopActivity=true`)).status
      ).toBe(200);
    } finally {
      deletion.removeSessionFolder = originalRemove;
    }
    // Refused while the folder leaves, and free to be made after.
    expect(asked).toBe(409);
    expect(existsSync(folder)).toBe(false);
    expect(
      await statusOf(sessions.createSession({ sessionId: "alike_1", title: "Alike too" }))
    ).toBe("accepted");
  });

  it("C18c waits for a fork that already runs and keeps every attachment the fork cites", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("forkrun");
    const sessionId = await createSession("Fork running", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const attachments = await libService<any>("harness-attachments");
    const inMessage = await uploadText("message.txt", "cited by a message of the fork");
    const inResult = await uploadText("result.txt", "cited by a tool result of the fork");
    await sessions.append(sessionId, "turn/start", { turnId: "r1" });
    await sessions.append(sessionId, "user/message", {
      id: "user-run",
      role: "user",
      content: "with attachment",
      attachments: [inMessage],
    });
    await sessions.append(sessionId, "tool/result", {
      message: { id: "tool-run", role: "tool", content: "made a file" },
      attachments: [inResult],
    });
    await sessions.append(sessionId, "turn/end", { turnId: "r1", status: "completed" });

    const eventsRepo = (sessions as any).events;
    const originalCreate = eventsRepo.create;
    let copying!: () => void;
    const started = new Promise<void>((resolve) => {
      copying = resolve;
    });
    let goOn!: () => void;
    const gate = new Promise<void>((resolve) => {
      goOn = resolve;
    });
    eventsRepo.create = async (event: any, ...all: any[]) => {
      if (event.sessionId === "fork-running") {
        copying();
        await gate;
      }
      return originalCreate.apply(eventsRepo, [event, ...all]);
    };
    let deleted: JsonResponse;
    try {
      const fork = sessions.forkSession({
        sourceSessionId: sessionId,
        boundarySeq: 3,
        childSessionId: "fork-running",
      });
      await started;
      const deleting = call("DELETE", `/sessions/${sessionId}?stopActivity=true`);
      await Promise.race([deleting, sleep(1_500)]);
      goOn();
      await fork;
      deleted = await deleting;
    } finally {
      goOn();
      eventsRepo.create = originalCreate;
    }
    expect(deleted.status).toBe(200);
    expect(await sessions.history("fork-running")).toHaveLength(5);
    const owner = { headers: { "x-harness-owner": "alice" } };
    const content = await attachments.content(inMessage.id, owner);
    expect(Buffer.from(content.data).toString("utf8")).toBe("cited by a message of the fork");
    expect(await attachments.get(inResult.id, owner)).toBeTruthy();
  });

  it("C18d keeps the bytes another conversation uploads while the same bytes leave", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("samebytes");
    const sessionId = await createSession("Same bytes", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const attachments = await libService<any>("harness-attachments");
    const text = "bytes that two conversations have";
    await sessions.append(sessionId, "user/message", {
      id: "same",
      role: "user",
      content: "mine",
      attachments: [await uploadText("mine.txt", text)],
    });
    const store = (attachments as any).store;
    const originalStoreDelete = store.delete;
    let uploading: Promise<{ id: string }> | undefined;
    store.delete = async (...all: any[]) => {
      uploading = uploadText("theirs.txt", text);
      await Promise.race([uploading, sleep(500)]);
      return originalStoreDelete.apply(store, all);
    };
    try {
      expect((await call("DELETE", `/sessions/${sessionId}?stopActivity=true`)).status).toBe(200);
    } finally {
      store.delete = originalStoreDelete;
    }
    const theirs = await uploading!;
    const content = await attachments.content(theirs.id, {
      headers: { "x-harness-owner": "alice" },
    });
    expect(Buffer.from(content.data).toString("utf8")).toBe(text);
  });

  it("C19 takes no row, child or schedule for a conversation while its events leave", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("window");
    const sessionId = await createSession("Window", workspace.workspaceId);
    const sessions = await libService<any>("harness-sessions");
    const interactions = await libService<any>("harness-interactions");
    const permissions = await libService<any>("harness-permissions");
    const terminal = await libService<any>("harness-terminal-interactions");
    const { ScheduleService } = await import(
      "../../../lib/esm/backend/core/schedule/ScheduleService"
    );
    const schedules = ScheduleService.current();
    await sessions.append(sessionId, "user/message", {
      id: "window",
      role: "user",
      content: "leaving",
    });
    const question = { questions: [{ id: "w", question: "WINDOW_TEXT?" }] };
    // Closed between the check and the event: the row does not stay.
    const originalAppend = sessions.append;
    sessions.append = async () => {
      throw new Error("closed meanwhile");
    };
    try {
      expect(
        await statusOf(
          terminal.create({ sessionId, kind: "question", payload: question, timeoutMs: 0 })
        )
      ).not.toBe("accepted");
    } finally {
      sessions.append = originalAppend;
    }
    expect(filesMentioning(dataRoot, "WINDOW_TEXT")).toEqual([]);
    const answers: Record<string, unknown> = {};
    const originalDelete = sessions.deleteSession;
    sessions.deleteSession = async (id: string, ...all: any[]) => {
      if (id === sessionId) {
        // The owners are done and the row still answers.
        answers.interaction = await statusOf(
          interactions.create({ sessionId, kind: "question", payload: question, timeoutMs: 0 })
        );
        answers.terminal = await statusOf(
          terminal.create({ sessionId, kind: "question", payload: question, timeoutMs: 0 })
        );
        answers.permission = await statusOf(permissions.select(sessionId, "auto"));
        answers.schedule = await statusOf(
          schedules.create({
            title: "Window",
            prompt: "WINDOW_TEXT",
            timing: { kind: "at", at: Date.now() + 3_600_000 },
            target: { kind: "session", sessionId },
          })
        );
        answers.quotes = (
          await call("PUT", `/files/sessions/${sessionId}/quotes`, {
            quotes: [{ id: "q", kind: "file", path: "a.md", text: "@a.md" }],
          })
        ).status;
        answers.child = await statusOf(
          sessions.createSession({ title: "Late child", origin: "subagent", parentSessionId: sessionId })
        );
      }
      return originalDelete.apply(sessions, [id, ...all]);
    };
    try {
      expect((await call("DELETE", `/sessions/${sessionId}?stopActivity=true`)).status).toBe(200);
    } finally {
      sessions.deleteSession = originalDelete;
    }
    expect(answers).toEqual({
      interaction: 404,
      terminal: 404,
      permission: 404,
      // An archived conversation takes no schedule.
      schedule: 409,
      quotes: 404,
      child: 404,
    });
    expect(filesMentioning(dataRoot, sessionId)).toEqual([]);
    expect(filesMentioning(dataRoot, "WINDOW_TEXT")).toEqual([]);
  });

  it("C19b keeps a deleted id closed after a restart and leaves no row for it", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("closed");
    const sessionId = await createSession("Closed", workspace.workspaceId);
    expect((await call("DELETE", `/sessions/${sessionId}?stopActivity=true`)).status).toBe(200);
    for (const restarted of [false, true]) {
      if (restarted) await restartServer();
      const sessions = await libService<any>("harness-sessions");
      const permissions = await libService<any>("harness-permissions");
      const terminal = await libService<any>("harness-terminal-interactions");
      expect(await statusOf(permissions.select(sessionId, "auto"))).toBe(404);
      expect(
        (await call("POST", `/sessions/${sessionId}/permission`, { mode: "agent" })).status
      ).toBe(404);
      expect(await statusOf(sessions.createSession({ sessionId, title: "Back" }))).toBe(404);
      for (const id of [sessionId, "never-created"]) {
        expect(
          await statusOf(
            terminal.create({
              sessionId: id,
              kind: "question",
              payload: { questions: [{ id: "l", question: "LATE_TEXT?" }] },
              timeoutMs: 0,
            })
          )
        ).toBe(404);
      }
      expect(filesMentioning(dataRoot, sessionId)).toEqual([]);
      expect(filesMentioning(dataRoot, "LATE_TEXT")).toEqual([]);
    }
    // A mode chosen before the conversation exists is still kept for it.
    const permissions = await libService<any>("harness-permissions");
    await permissions.select("not-created-yet", "ask");
    expect(await permissions.current("not-created-yet")).toBe("ask");
  });

  it("C19c lets nobody take the conversation back while its children are being stopped", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("takeback");
    const sessions = await libService<any>("harness-sessions");
    const registry = await libService<any>("harness-workspace-registry");
    const agents = await libService<any>("harness-agents");
    const parent = await createSession("Taken back", workspace.workspaceId);
    const { sessionId: child } = await sessions.createSession({
      title: "Child",
      origin: "subagent",
      parentSessionId: parent,
      workspaceId: workspace.workspaceId,
    });
    const originalArchive = registry.archiveSession;
    const originalRecord = registry.recordDeletion;
    let turn: unknown;
    registry.archiveSession = async (id: string, ...all: any[]) => {
      if (id === child) {
        // The parent is archived and waited for; it is not recorded yet.
        await registry.unarchiveSession(parent);
        await registry.pinSession(parent);
        await registry.markUnread(parent);
        turn = await statusOf(agents.runTurn(parent, "go on", {}));
      }
      return originalArchive.apply(registry, [id, ...all]);
    };
    registry.recordDeletion = async (...all: any[]) => {
      await originalRecord.apply(registry, all);
      throw new Error("stopped after the record");
    };
    try {
      expect(
        (await call("DELETE", `/sessions/${parent}?stopActivity=true`)).status
      ).toBeGreaterThanOrEqual(400);
    } finally {
      registry.archiveSession = originalArchive;
      registry.recordDeletion = originalRecord;
    }
    expect(turn).toBe(409);
    expect(await sessions.history(parent)).toEqual([]);
    const baseline = await registry.baseline();
    expect(baseline.archivedSessionIds).toEqual(expect.arrayContaining([parent, child]));
    expect(baseline.pinnedSessionIds).not.toContain(parent);
    expect(baseline.unreadSessionIds).not.toContain(parent);
    expect(await statusOf(registry.unarchiveSession(parent))).toBe(409);
    expect((await call("DELETE", `/sessions/${parent}?stopActivity=true`)).status).toBe(200);
    expect(filesMentioning(dataRoot, parent)).toEqual([]);
  });

  it("C21 finishes at the start only a recorded delete whose row is confirmed gone", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("start");
    const sessions = await libService<any>("harness-sessions");
    const registry = await libService<any>("harness-workspace-registry");
    const gone = await createSession("Gone", workspace.workspaceId);
    const unreadable = await createSession("Unreadable", workspace.workspaceId);
    const waiting = await createSession("Waiting", workspace.workspaceId);
    const bystander = await createSession("Bystander", workspace.workspaceId);
    await registry.pinSession(bystander);
    await registry.recordDeletion(
      [gone, unreadable, waiting].map((sessionId) => ({ sessionId }))
    );
    await sessions.deleteSession(gone);
    await sessions.deleteSession(unreadable);

    const { SessionLogService: LibSessionLog } = await import(
      "../../../lib/esm/backend/core/session/SessionLogService"
    );
    const originalGet = LibSessionLog.prototype.getSession;
    LibSessionLog.prototype.getSession = async function (id: string, ...all: any[]) {
      if (id === unreadable) throw Object.assign(new Error("EMFILE"), { code: "EMFILE" });
      return originalGet.apply(this, [id, ...all]);
    } as any;
    try {
      await restartServer();
    } finally {
      LibSessionLog.prototype.getSession = originalGet;
    }
    const restarted = await libService<any>("harness-workspace-registry");
    const left = (await restarted.deletingSessions()).map((entry: any) => entry.sessionId);
    expect(left.sort()).toEqual([unreadable, waiting].sort());
    const baseline = await restarted.baseline();
    expect(baseline.archivedSessionIds).not.toContain(gone);
    expect(baseline.archivedSessionIds).toEqual(expect.arrayContaining([unreadable, waiting]));
    expect(baseline.pinnedSessionIds).toContain(bystander);
    expect((await call("GET", `/sessions/${waiting}`)).status).toBe(200);
    expect(filesMentioning(dataRoot, gone)).toEqual([]);
    for (const id of [unreadable, waiting]) {
      expect((await call("DELETE", `/sessions/${id}`)).status).toBe(200);
    }
  });

  it("C20 deletes a parent and its child asked for at once, and leaves nothing", async () => {
    await setDeletion(true);
    const workspace = await createWorkspace("atonce");
    const sessions = await libService<any>("harness-sessions");
    for (let round = 0; round < 6; round += 1) {
      const parent = await createSession(`Parent ${round}`, workspace.workspaceId);
      const { sessionId: child } = await sessions.createSession({
        title: `Child ${round}`,
        origin: "subagent",
        parentSessionId: parent,
        workspaceId: workspace.workspaceId,
      });
      writeSessionFolder(workspace.path, parent);
      writeSessionFolder(workspace.path, child);
      const order = round % 2 === 0 ? [parent, child] : [child, parent];
      const answers = await Promise.all(
        [...order, parent].map((id) => call("DELETE", `/sessions/${id}?stopActivity=true`))
      );
      expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
      for (const id of [parent, child]) {
        expect((await call("GET", `/sessions/${id}`)).status).toBe(404);
        expect(filesMentioning(dataRoot, id)).toEqual([]);
        expect(filesMentioning(workspace.path, id)).toEqual([]);
      }
    }
  });
});
