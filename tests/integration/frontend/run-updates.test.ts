/**
 * @module harness/tests/integration/frontend/run-updates.test
 * @summary The workflow and agentic screens follow their runs through the updates entry: the real
 * server, the real entry (SSE and WebSocket), the real canvas and agentic page, with a configured
 * token. A page opened before the first piece, a cut in the middle, a failed read while an event
 * arrives, and a run that ends while the link is down.
 */
import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOCUMENT } from "@angular/common";
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  withNoXsrfProtection,
} from "@angular/common/http";
import {
  ElementRef,
  NgZone,
  createEnvironmentInjector,
  runInInjectionContext,
  signal,
  type EnvironmentInjector,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from "@angular/core";
import { Service } from "@decaf-ts/core";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import WebSocketClient from "ws";
import type { AgenticRunView } from "../../../src/backend/core/agentic/types";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { LlmOfflineResponse, LlmRequest } from "../../../src/backend/core/llm/interfaces";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { AgentProfileView } from "../../../src/backend/core/studio/types";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { harnessApiBaseInterceptor } from "../../../src/frontend/src/app/services/harness-api-base.interceptor";
import { CONNECTION_TYPE } from "../../../src/shared/updates";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../plugins/core/src/ui/api/harness-api.service";
import { HARNESS_PAGE_UPDATES } from "../../../plugins/core/src/ui/api/page-updates";
import { HarnessWorkflowCanvas } from "../../../plugins/studio-workflows/src/ui/components/harness-workflow-canvas/harness-workflow-canvas.component";
import { DcfHarnessAgentsRunComponent } from "../../../plugins/agents/src/ui/components/run/run.component";
import { entryFromSessionEvent } from "../../../plugins/agents/src/ui/helpers/run";
import type { WorkflowView } from "../../../plugins/core/src/ui/api/types/workflows";
import { HarnessPreferencesService } from "../../../plugins/core/src/ui/preferences/harness-preferences.service";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, postJson, request, serverUrl } from "../server/server-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const root = mkdtempSync(join(tmpdir(), "harness-run-updates-"));
const TOKEN = "run-updates-token";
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

type Transport = "sse" | "websocket";

const originalFetch = globalThis.fetch.bind(globalThis);
const originalWebSocket = globalThis.WebSocket;
const sockets: TrackedWebSocket[] = [];
const sseConnections: Array<() => void> = [];

/** The updates link is treated as down: no new `/updates` connection opens. */
let linkDown = false;
/** One read of a run or conversation events answers 502, then disarms. */
let failNextRead: RegExp | undefined;

/** WebSocket of the browser, tracked so a test can cut the connection like a lost link. */
class TrackedWebSocket extends originalWebSocket {
  private handler: ((event: MessageEvent) => void) | null = null;
  private closing = false;

  constructor(url: string | URL) {
    super(linkDown ? "ws://127.0.0.1:9/updates" : url);
    sockets.push(this as unknown as TrackedWebSocket);
    this.addEventListener("message", (event) => {
      if (!this.closing) this.handler?.(event as MessageEvent);
    });
    Object.defineProperty(this, "onmessage", {
      configurable: true,
      get: () => this.handler,
      set: (value: ((event: MessageEvent) => void) | null) => {
        this.handler = value;
      },
    });
  }

  /** Drops this socket: nothing more of it reaches the page, and it closes. */
  cut(): void {
    this.closing = true;
    this.handler = null;
    this.close();
  }
}

/** Wraps the browser fetch: cuts the `/updates` SSE stream, fails one armed read, drops `/updates` while down. */
async function fetchWithCuts(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let pathname: string;
  try {
    pathname = new URL(url, "http://harness.local").pathname;
  } catch {
    pathname = "";
  }
  if (linkDown && pathname === "/updates") throw new TypeError("network");
  if (failNextRead && pathname.match(failNextRead) && (!init?.method || init.method === "GET")) {
    failNextRead = undefined;
    return new Response("busy", { status: 502 });
  }
  const response = await originalFetch(input as never, init);
  if (!pathname.endsWith("/updates") || !response.ok || !response.body) return response;
  const reader = response.body.getReader();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(created) {
      controller = created;
      void (async () => {
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) {
              try {
                created.close();
              } catch {
                // already closed by a cut
              }
              break;
            }
            created.enqueue(value);
          }
        } catch (error) {
          try {
            created.error(error);
          } catch {
            // already closed
          }
        }
      })();
    },
    cancel(reason) {
      return reader.cancel(reason).catch(() => undefined);
    },
  });
  let cut: () => void = () => undefined;
  cut = (): void => {
    const index = sseConnections.indexOf(cut);
    if (index >= 0) sseConnections.splice(index, 1);
    try {
      controller.error(new Error("connection cut"));
    } catch {
      // already closed
    }
    void reader.cancel().catch(() => undefined);
  };
  sseConnections.push(cut);
  init?.signal?.addEventListener(
    "abort",
    () => {
      const index = sseConnections.indexOf(cut);
      if (index >= 0) sseConnections.splice(index, 1);
      try {
        controller.close();
      } catch {
        // already closed
      }
      void reader.cancel().catch(() => undefined);
    },
    { once: true }
  );
  return new Response(stream, { status: response.status, headers: response.headers });
}

interface TabDocument extends EventTarget {
  visibilityState: string;
  readonly hidden: boolean;
}

const tabs: EnvironmentInjector[] = [];

function pageDocument(): TabDocument {
  const target = new EventTarget() as TabDocument;
  let state = "visible";
  Object.defineProperties(target, {
    visibilityState: { get: () => state, set: (value: string) => (state = value) },
    hidden: { get: () => state === "hidden" },
  });
  return target;
}

function baseProviders(baseUrl: string, transport: Transport, document: TabDocument): unknown[] {
  return [
    { provide: INJECTOR_SCOPE, useValue: "root" },
    { provide: NgZone, useValue: new NgZone({ enableLongStackTrace: false }) },
    { provide: ChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
    provideHttpClient(withFetch(), withNoXsrfProtection(), withInterceptors([harnessApiBaseInterceptor])),
    { provide: DOCUMENT, useValue: document },
    { provide: HARNESS_UI_API_BASE, useValue: baseUrl },
    { provide: HARNESS_UI_API_TOKEN, useValue: () => TOKEN },
    { provide: HARNESS_PAGE_UPDATES, useExisting: HARNESS_UPDATES },
    { provide: ElementRef, useValue: new ElementRef(null) },
    {
      provide: NgxMediaService,
      useValue: {
        isDarkModeSignal: signal(false),
        toggleClass: () => undefined,
      },
    },
    {
      provide: HarnessPreferencesService,
      useValue: {
        loaded: Promise.resolve(),
        general: () => ({
          connection: transport === "websocket" ? CONNECTION_TYPE.WEBSOCKET : CONNECTION_TYPE.SSE,
        }),
      },
    },
  ];
}

function tabInjector(baseUrl: string, transport: Transport): EnvironmentInjector {
  const injector = createEnvironmentInjector(
    baseProviders(baseUrl, transport, pageDocument()) as never,
    null as never,
    `run-updates-${transport}`
  );
  tabs.push(injector);
  return injector;
}

function openCanvas(baseUrl: string, transport: Transport): HarnessWorkflowCanvas {
  const injector = tabInjector(baseUrl, transport);
  return runInInjectionContext(injector, () => new HarnessWorkflowCanvas());
}

function openAgenticPage(baseUrl: string, transport: Transport): DcfHarnessAgentsRunComponent {
  const injector = tabInjector(baseUrl, transport);
  return runInInjectionContext(injector, () => new DcfHarnessAgentsRunComponent());
}

const until = (what: () => boolean, ms = 25_000) => waitFor(async () => what(), (done) => done, ms, 20);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const auth = () => ({ authorization: `Bearer ${TOKEN}` });

/** Cuts the updates link of the open page and keeps it from reopening until {@link bringLinkUp}. */
async function takeLinkDown(transport: Transport): Promise<void> {
  if (transport === "websocket") {
    await until(() => sockets.some((socket) => socket.readyState === WebSocketClient.OPEN), 10_000);
    linkDown = true;
    for (const socket of sockets) socket.cut();
  } else {
    await until(() => sseConnections.length > 0, 10_000);
    linkDown = true;
    for (const cut of [...sseConnections]) cut();
  }
}

function bringLinkUp(): void {
  linkDown = false;
}

describe("runs through the updates entry, both carriers, with a configured token", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let rootAgent: AgentProfileView;
  let childAgent: AgentProfileView;
  let workflowId = "";
  const disposers: Array<() => void> = [];

  async function createProfile(body: Record<string, unknown>): Promise<AgentProfileView> {
    const response = await postJson<AgentProfileView>(`${baseUrl}/agents`, body, auth());
    expect(response.status).toBe(201);
    return response.body;
  }

  async function createWorkflow(): Promise<WorkflowView> {
    const created = await postJson<WorkflowView>(
      `${baseUrl}/workflows`,
      {
        name: "Run updates gate",
        document: {
          nodes: [
            { id: "trigger", kind: "trigger", label: "Start" },
            { id: "human", kind: "human", label: "Approve", options: ["approve", "reject"] },
            { id: "notify", kind: "notify", label: "Notify", message: "done" },
          ],
          edges: [
            { from: "trigger", to: "human" },
            { from: "human", to: "notify" },
          ],
          entry: "trigger",
        },
      },
      auth()
    );
    expect(created.status).toBe(201);
    return created.body;
  }

  async function startWorkflowRun(id: string): Promise<string> {
    const run = await postJson<Record<string, any>>(
      `${baseUrl}/workflows/${id}/run`,
      { wait: false },
      auth()
    );
    expect(run.status).toBe(201);
    return (run.body.id ?? run.body.runId) as string;
  }

  async function waitWorkflowStatus(runId: string, status: string): Promise<Record<string, any>> {
    for (let attempt = 0; attempt < 300; attempt += 1) {
      const read = await request<Record<string, any>>(`${baseUrl}/workflows/runs/${runId}`, {
        headers: auth(),
      });
      if (read.body.status === status) return read.body;
      await pause(25);
    }
    throw new Error(`The workflow run did not reach ${status}`);
  }

  async function workflowSequences(runId: string): Promise<number[]> {
    const read = await request<Array<{ seq: number }>>(
      `${baseUrl}/workflows/runs/${runId}/events`,
      { headers: auth() }
    );
    expect(read.status).toBe(200);
    return read.body.map((event) => event.seq);
  }

  /** Queues the scripted responses once the delegate tool name shows up in the first request. */
  function scriptDelegate(enqueue: boolean) {
    let enqueued = false;
    const dispose = bus.register("agent/request", "waterfall", (llmRequest: LlmRequest) => {
      if (enqueued || !enqueue) return undefined;
      const tool = (llmRequest?.tools ?? []).find(
        (entry: any) => typeof entry?.name === "string" && entry.name.startsWith("agent_delegate_")
      );
      if (!tool) return undefined;
      enqueued = true;
      const responses: LlmOfflineResponse[] = [
        {
          toolCalls: [
            {
              id: "call-child",
              name: tool.name,
              arguments: JSON.stringify({
                agent: childAgent.id,
                prompt: "Produce the child answer.",
                label: "child-work",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 20, outputTokens: 10 },
        },
        {
          text: "CHILD_REPLY: child answer delivered.",
          finishReason: "stop",
          usage: { inputTokens: 12, outputTokens: 8 },
        },
        {
          text: "ROOT_FINAL: combined the child answer.",
          finishReason: "stop",
          usage: { inputTokens: 18, outputTokens: 9 },
        },
      ];
      for (const response of responses) mock.enqueue(response);
      return undefined;
    });
    return { dispose, enqueued: () => enqueued };
  }

  /** Holds the first agent step until released, so a page opens before the first piece. */
  function holdFirstStep() {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldFor: string | undefined;
    const dispose = bus.register(
      "agent/pre-step",
      bus.modeOf("agent/pre-step") ?? "serial",
      async (step: any, next: (value: any) => Promise<any>) => {
        if (!heldFor && step?.sessionId) {
          heldFor = step.sessionId;
          await gate;
        }
        return next(step);
      }
    );
    return { release: () => release(), dispose };
  }

  async function waitAgenticRun(runId: string, status: string): Promise<AgenticRunView> {
    for (let attempt = 0; attempt < 600; attempt += 1) {
      const read = await request<AgenticRunView>(
        `${baseUrl}/agents/runs/${encodeURIComponent(runId)}`,
        { headers: auth() }
      );
      if (read.body.status === status) return read.body;
      await pause(25);
    }
    throw new Error(`The agentic run did not reach ${status}`);
  }

  /** Every transcript entry id the server log of a run produces, by conversation. */
  async function expectedEntries(view: AgenticRunView): Promise<Map<string, string[]>> {
    const expected = new Map<string, string[]>();
    for (const session of view.sessions) {
      const read = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${encodeURIComponent(session.sessionId)}/events`,
        { headers: auth() }
      );
      const ids: string[] = [];
      for (const event of read.body) {
        const entry = entryFromSessionEvent(event as never);
        if (entry) ids.push(entry.id);
      }
      expected.set(session.sessionId, ids.sort());
    }
    return expected;
  }

  function assertAgenticEntries(page: DcfHarnessAgentsRunComponent, expected: Map<string, string[]>): void {
    const conversations = page.conversations();
    const seen = new Set<string>();
    for (const [sessionId, entries] of Object.entries(conversations)) {
      for (const entry of entries) {
        const pair = `${sessionId}:${entry.id}`;
        expect(seen.has(pair), `entry once ${pair}`).toBe(false);
        seen.add(pair);
      }
    }
    for (const [sessionId, ids] of expected) {
      const shown = (conversations[sessionId] ?? []).map((entry) => entry.id).sort();
      for (const id of ids) {
        expect(shown, `${sessionId} has ${id}`).toContain(id);
      }
    }
  }

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    vi.stubGlobal("WebSocket", TrackedWebSocket);
    vi.stubGlobal("fetch", fetchWithCuts);
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "run-updates", root: join(root, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = baseUrl;
    (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"] = TOKEN;
    bus = Service.get<EventBus>("harness-event-bus");
    mock = Service.get<MockLlmService>("harness-llm-mock");
    childAgent = await createProfile({
      name: "Child worker",
      persona: "CHILD_PERSONA: reply with the child answer.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    rootAgent = await createProfile({
      name: "Root orchestrator",
      persona: "ROOT_PERSONA: delegate and summarize.",
      provider: "mock",
      model: "mock-model",
      tools: [],
      settings: { delegates: [childAgent.id] },
    });
    workflowId = (await createWorkflow()).id;
  });

  beforeEach(() => {
    linkDown = false;
    failNextRead = undefined;
  });

  afterEach(async () => {
    while (disposers.length) disposers.pop()!();
    for (const injector of tabs.splice(0)) injector.destroy();
    await pause(30);
    for (const socket of sockets.splice(0)) {
      try {
        socket.close();
      } catch {
        // already closed
      }
    }
    sseConnections.length = 0;
    failNextRead = undefined;
    linkDown = false;
  });

  afterAll(async () => {
    linkDown = false;
    await server?.close();
    vi.unstubAllGlobals();
    delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
    delete (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"];
    await removeDir(root);
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  describe.each(["sse", "websocket"] as const)("on %s", (transport) => {
    it("workflow: follows a run through its gate and end across a cut, each seq once", async () => {
      const view = await createWorkflow();
      const canvas = openCanvas(baseUrl, transport);
      canvas.selected.set(view);
      canvas.runWorkflow();
      await until(() => canvas.live()?.status === "awaiting_human");
      const runId = canvas.live()!.runId;
      await waitWorkflowStatus(runId, "awaiting_human");
      expect(canvas.streaming()).toBe(true);

      // The link falls while the run is at its gate and the run finishes during the cut.
      await takeLinkDown(transport);
      const resumed = await postJson(
        `${baseUrl}/workflows/runs/${runId}/resume`,
        { decision: "approve" },
        auth()
      );
      expect(resumed.status).toBe(201);
      await waitWorkflowStatus(runId, "succeeded");
      expect(canvas.live()?.status).toBe("awaiting_human");
      expect(canvas.error()).toBeUndefined();

      bringLinkUp();
      await until(() => canvas.live()?.status === "succeeded");
      expect(canvas.error()).toBeUndefined();
      expect(canvas.streaming()).toBe(false);
      const seqs = canvas.live()!.logs.map((entry) => entry.seq);
      expect(new Set(seqs).size).toBe(seqs.length);
      expect(seqs).toEqual([...seqs].sort((left, right) => left - right));
      expect(seqs).toEqual(await workflowSequences(runId));
    });

    it("workflow: a failed read does not let a live event pass the ones it missed", async () => {
      const runId = await startWorkflowRun(workflowId);
      await waitWorkflowStatus(runId, "awaiting_human");
      const canvas = openCanvas(baseUrl, transport);
      canvas.openRun(runId);
      await until(() => canvas.live()?.status === "awaiting_human" && canvas.live()!.logs.length > 0);

      failNextRead = /^\/workflows\/runs\/[^/]+\/events$/;
      await takeLinkDown(transport);
      bringLinkUp();
      await until(() => canvas.error() !== undefined);

      const resumed = await postJson(
        `${baseUrl}/workflows/runs/${runId}/resume`,
        { decision: "approve" },
        auth()
      );
      expect(resumed.status).toBe(201);
      await until(() => canvas.live()?.status === "succeeded");
      expect(canvas.error()).toBeUndefined();
      const seqs = canvas.live()!.logs.map((entry) => entry.seq);
      expect(new Set(seqs).size).toBe(seqs.length);
      expect(seqs).toEqual([...seqs].sort((left, right) => left - right));
      expect(seqs).toEqual(await workflowSequences(runId));
    });

    it("agentic: follows a run and its child across a cut, each pair once", async () => {
      const script = scriptDelegate(true);
      disposers.push(script.dispose);
      const hold = holdFirstStep();
      disposers.push(hold.dispose);
      const page = openAgenticPage(baseUrl, transport);
      page.orchestratorId.set(rootAgent.id);
      page.request.set("Delegate to the child, then summarize.");
      page.start();
      await until(() => page.run()?.runId !== undefined);
      const runId = page.run()!.runId;
      await until(() => page.streamState() === "live" && page.run()?.status === "running");

      // The link falls while the run is held before its first step; the run runs to its end during the cut.
      await takeLinkDown(transport);
      hold.release();
      await pause(100);
      const finished = await waitAgenticRun(runId, "done");
      expect(page.run()?.status).toBe("running");
      expect(page.error()).toBeUndefined();

      bringLinkUp();
      await until(() => page.run()?.status === "done");
      expect(page.error()).toBeUndefined();
      expect(page.streamState()).toBe("closed");
      expect(script.enqueued()).toBe(true);
      const child = finished.sessions.find((session) => session.depth === 1);
      expect(child).toBeDefined();
      expect(child!.parentSessionId).toBe(finished.rootSessionId);
      assertAgenticEntries(page, await expectedEntries(finished));
      const entries = page.conversations()[child!.sessionId] ?? [];
      expect(entries.some((entry) => entry.text.includes("CHILD_REPLY"))).toBe(true);
      const rootEntries = page.conversations()[finished.rootSessionId] ?? [];
      expect(rootEntries.some((entry) => entry.text.includes("ROOT_FINAL"))).toBe(true);
    });

    it("agentic: a failed read does not let a live event pass the ones it missed", async () => {
      const script = scriptDelegate(true);
      disposers.push(script.dispose);
      const hold = holdFirstStep();
      disposers.push(hold.dispose);
      const page = openAgenticPage(baseUrl, transport);
      page.orchestratorId.set(rootAgent.id);
      page.request.set("Delegate to the child, then summarize.");
      page.start();
      await until(() => page.run()?.runId !== undefined);
      const runId = page.run()!.runId;
      await until(() => page.streamState() === "live" && page.run()?.status === "running");

      failNextRead = /^\/sessions\/[^/]+\/events$/;
      await takeLinkDown(transport);
      bringLinkUp();
      await until(() => page.error() !== undefined);

      hold.release();
      await until(() => page.run()?.status === "done");
      expect(page.error()).toBeUndefined();
      expect(page.streamState()).toBe("closed");
      assertAgenticEntries(page, await expectedEntries(await waitAgenticRun(runId, "done")));
    });
  });
});
