/**
 * @module harness/tests/integration/frontend/split-view.test
 * @summary Two whole chats made from `HARNESS_CHAT_PARTS` in one page, against the real server and the real
 * updates entry, by SSE and by WebSocket: stopping, emptying or ending one leaves the other writing, and both
 * share one connection with one `Session` item each.
 */
import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { mkdtempSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import type { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOCUMENT } from "@angular/common";
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  withNoXsrfProtection,
  ɵREQUESTS_CONTRIBUTE_TO_STABILITY as REQUESTS_CONTRIBUTE_TO_STABILITY,
} from "@angular/common/http";
import {
  NgZone,
  PendingTasks,
  createEnvironmentInjector,
  type EnvironmentInjector,
  type Type,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from "@angular/core";
import { Service } from "@decaf-ts/core";
import type { SkillTransport } from "@decaf-ts/harness/shared";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECTION_TYPE } from "../../../src/shared/updates";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../src/ui/harness/api/harness-api.service";
import { HarnessPreferencesService } from "../../../src/ui/harness/settings/harness-preferences.service";
import { WorkspaceService } from "../../../src/ui/harness/workspaces/workspace.service";
import { harnessApiBaseInterceptor } from "../../../src/frontend/src/app/services/harness-api-base.interceptor";
import { HarnessAgentChatTransport } from "../../../src/frontend/src/app/transport/harness-agent-chat.transport";
import { provideHarnessChat } from "../../../plugins/chat/src/ui/provide";
import { AgentChatService } from "../../../plugins/chat/src/ui/services/AgentChatService";
import { HARNESS_CHAT_PARTS, type AgentCommandTransport } from "../../../plugins/chat/src/ui/tokens/agent-chat.tokens";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { bootHarness, resetHarnessProcessState, serverUrl } from "../server/server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const root = mkdtempSync(join(tmpdir(), "harness-split-view-"));
const TOKEN = "split-view-token";
const ENV: Record<string, string> = {
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  HARNESS__HOME: join(root, "home"),
  HARNESS__TOOLS__WORKSPACE_ROOT: join(root, "workspace"),
  HARNESS__AUTH__TOKEN: TOKEN,
};
const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

/** The answers the test holds: one for each sent message, written when `release` is called. */
const answers = new Map<string, { readonly held: Promise<void>; readonly release: () => void }>();

function hold(message: string): () => void {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  answers.set(message, { held, release });
  return release;
}

const frame = (delta: Record<string, unknown>, finishReason?: string): string =>
  JSON.stringify({
    id: "mock",
    model: "mock-model",
    choices: [{ index: 0, delta, ...(finishReason ? { finish_reason: finishReason } : {}) }],
  });

/** The answer to `message`: a first piece, then, when the test says so, the last one. */
async function* answerOf(message: string, held: Promise<void>, signal?: AbortSignal): AsyncIterable<string> {
  yield frame({ content: `first ${message}` });
  await new Promise<void>((resolve, reject) => {
    signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    void held.then(resolve);
  });
  yield frame({ content: ` last ${message}` });
  yield frame({}, "stop");
  yield "[DONE]";
}

const requests: string[] = [];
const openConnections = new Set<unknown>();

let server: HarnessServer;
let baseUrl = "";
let llm: MockLlmService;
let sessions: SessionLogService;
let originalStream: MockLlmService["mockClient"]["stream"];
const injectors: EnvironmentInjector[] = [];

function track(app: { getHttpServer(): { on(event: string, listener: (...args: any[]) => void): void } }): void {
  const http = app.getHttpServer();
  http.on("request", (incoming: IncomingMessage, response: any) => {
    const path = incoming.url ?? "";
    requests.push(`${incoming.method} ${path}`);
    if (incoming.method === "GET" && path.startsWith("/updates")) {
      openConnections.add(response);
      response.on("close", () => openConnections.delete(response));
    }
  });
  http.on("upgrade", (incoming: IncomingMessage, socket: Socket) => {
    if ((incoming.url ?? "").startsWith("/updates")) {
      openConnections.add(socket);
      socket.on("close", () => openConnections.delete(socket));
    }
  });
}

/** Neither is asked by these cases: a chat only lists them among its providers. */
class NoCommands {}
class NoSkills {}

/** The injector of one page of the application, with the chat plugin provided as the application does. */
function openPage(connection: "sse" | "websocket"): EnvironmentInjector {
  const document = Object.assign(new EventTarget(), { visibilityState: "visible", hidden: false });
  const page = createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: "root" },
      { provide: NgZone, useValue: new NgZone({ enableLongStackTrace: false }) },
      { provide: ChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
      { provide: REQUESTS_CONTRIBUTE_TO_STABILITY, useValue: false },
      {
        provide: PendingTasks,
        useValue: { add: () => () => undefined, run: (fn: () => Promise<unknown>) => void fn() },
      },
      provideHttpClient(withFetch(), withNoXsrfProtection(), withInterceptors([harnessApiBaseInterceptor])),
      { provide: DOCUMENT, useValue: document },
      { provide: HARNESS_UI_API_BASE, useValue: baseUrl },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => TOKEN },
      {
        provide: HarnessPreferencesService,
        useValue: {
          loaded: Promise.resolve(),
          general: () => ({
            connection: connection === "websocket" ? CONNECTION_TYPE.WEBSOCKET : CONNECTION_TYPE.SSE,
          }),
        },
      },
      {
        provide: WorkspaceService,
        useValue: {
          workspaceOf: () => undefined,
          activeWorkspaceId: () => undefined,
          recordLiveFrame: () => undefined,
          followedStreamOpens: () => undefined,
          lastSeqOf: () => -1,
        },
      },
      provideHarnessChat({
        transport: HarnessAgentChatTransport,
        commands: NoCommands as unknown as Type<AgentCommandTransport>,
        skills: NoSkills as unknown as Type<SkillTransport>,
        openSkill: () => undefined,
      }),
    ],
    null as never,
    "split-view-page"
  );
  injectors.push(page);
  return page;
}

interface Pane {
  readonly injector: EnvironmentInjector;
  readonly chat: AgentChatService;
  readonly sessionId: string;
  readonly release: () => void;
}

/** One whole chat of the page, with a running turn whose answer the test holds. */
async function openChat(page: EnvironmentInjector, name: string): Promise<Pane> {
  const injector = createEnvironmentInjector([...page.get(HARNESS_CHAT_PARTS)], page);
  injectors.unshift(injector);
  const sessionId = `split-${name}-${Math.random().toString(36).slice(2)}`;
  const chat = injector.get(AgentChatService);
  chat.configure({ sessionId });
  chat.reset();
  const release = hold(name);
  await chat.send(name);
  const pane = { injector, chat, sessionId, release };
  await until(() => said(pane).includes(`first ${name}`), `${name} shows its first piece`);
  return pane;
}

const until = (what: () => boolean, label: string) =>
  waitFor(async () => what(), (done) => done, 15_000, 20).catch(() => {
    throw new Error(`timed out: ${label}`);
  });

/** What the assistant says in one chat. */
const said = (pane: Pane): string =>
  pane.chat
    .messages()
    .filter((message) => message.role === "assistant")
    .map((message) => message.content)
    .join("|");

const endOfTurn = async (sessionId: string) =>
  (await sessions.history(sessionId)).find((event) => event.type === "turn/end");

beforeAll(async () => {
  Object.assign(process.env, ENV);
  server = await bootHarness({
    persistence: { adapter: "fs", alias: "split-view", root: join(root, "data") } as never,
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [],
    pluginDirs: [],
    enabledPlugins: [],
  });
  baseUrl = serverUrl(server);
  track(server.app);
  sessions = Service.get<SessionLogService>("harness-sessions");
  llm = Service.get<MockLlmService>("harness-llm-mock");
  originalStream = llm.mockClient.stream;
  llm.mockClient.stream = (body, options) => {
    const last = [...((body["messages"] ?? []) as Array<{ role: string; content: unknown }>)]
      .reverse()
      .find((message) => message.role === "user");
    const text = JSON.stringify(last?.content ?? "");
    const name = [...answers.keys()].find((key) => text.includes(`"${key}"`));
    return name
      ? answerOf(name, answers.get(name)!.held, options?.signal)
      : originalStream.call(llm.mockClient, body, options);
  };
  (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = baseUrl;
  (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"] = TOKEN;
});

beforeEach(() => {
  requests.length = 0;
  answers.clear();
});

afterEach(async () => {
  for (const { release } of answers.values()) release();
  // The chats before their page.
  for (const injector of injectors.splice(0)) injector.destroy();
  await waitFor(async () => openConnections.size, (size) => size === 0, 10_000, 20);
});

afterAll(async () => {
  if (llm && originalStream) llm.mockClient.stream = originalStream;
  await server?.close();
  resetHarnessProcessState();
  delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
  delete (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"];
  await removeDir(root);
  for (const [name, value] of previous) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe.each(["sse", "websocket"] as const)("%s", (connection) => {
  it("Stop in one leaves the other writing", async () => {
    const page = openPage(connection);
    // The survivor starts first: a shared transport would stop the first run it finds.
    const b = await openChat(page, "beta");
    const a = await openChat(page, "alpha");

    await a.chat.cancel();
    await until(() => !a.chat.running(), "alpha stopped");
    expect((await endOfTurn(a.sessionId))?.payload).toMatchObject({ status: "cancelled" });
    expect(b.chat.running()).toBe(true);

    b.release();
    await until(() => !b.chat.running(), "beta ended");
    expect(said(b)).toBe("first beta last beta");
    expect((await endOfTurn(b.sessionId))?.payload).toMatchObject({ status: "done", finishReason: "stop" });
  });

  it("leaving one leaves the other writing", async () => {
    const page = openPage(connection);
    const b = await openChat(page, "beta");
    const a = await openChat(page, "alpha");

    a.chat.reset();
    a.chat.detach();
    a.injector.destroy();
    injectors.splice(injectors.indexOf(a.injector), 1);
    expect(b.chat.running()).toBe(true);

    b.release();
    await until(() => !b.chat.running(), "beta ended");
    expect(said(b)).toBe("first beta last beta");
    a.release();
    await waitFor(() => endOfTurn(a.sessionId), (end) => !!end, 15_000, 20);
    expect((await endOfTurn(a.sessionId))?.payload).toMatchObject({ status: "done", finishReason: "stop" });
    expect(requests.filter((request) => request.includes("/cancel"))).toEqual([]);
  });

  it("two conversations on one connection", async () => {
    const page = openPage(connection);
    const a = await openChat(page, "alpha");
    const b = await openChat(page, "beta");

    expect(openConnections.size).toBe(1);
    const items = [...(Service.get("harness-update-sources") as unknown as { items: Map<string, unknown> }).items.keys()];
    expect(items.filter((key) => key.includes(a.sessionId) || key.includes(b.sessionId))).toHaveLength(2);

    a.release();
    b.release();
    await until(() => !a.chat.running() && !b.chat.running(), "both ended");
    for (const [pane, name] of [
      [a, "alpha"],
      [b, "beta"],
    ] as const) {
      expect(pane.chat.messages().map((message) => [message.role, message.content])).toEqual([
        ["user", name],
        ["assistant", `first ${name} last ${name}`],
      ]);
    }
  });
});
