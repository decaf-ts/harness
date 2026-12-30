import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOCUMENT } from "@angular/common";
import { provideHttpClient, withFetch, withNoXsrfProtection } from "@angular/common/http";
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
import { TranslateService } from "@ngx-translate/core";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  DcfHarnessNoticesService,
} from "../../../plugins/core/src/ui/services/notices.service";
import { generalSettingsValues } from "../../../plugins/core/src/shared/settings";
import { workspaceSettingsValues } from "../../../plugins/workspaces/src/shared/settings";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { ApprovalBrokerService } from "../../../src/backend/core/tools/ApprovalBrokerService";
import type { WorkspaceRegistry } from "../../../src/backend/core/workspace";
import { HARNESS_UI_API_BASE, HarnessUiApi } from "../../../plugins/core/src/ui/api/harness-api.service";
import { HARNESS_PREFERENCES_API } from "../../../plugins/core/src/ui/preferences/harness-preferences-api";
import { HarnessPreferencesService } from "../../../plugins/core/src/ui/preferences/harness-preferences.service";
import { HARNESS_PROVIDERS_API } from "../../../plugins/core/src/ui/preferences/harness-providers-api";
import { UPDATES_LIMITS } from "../../../src/shared/updates";
import {
  DcfHarnessWorkspacesListComponent,
} from "../../../plugins/workspaces/src/ui/components/list/list.component";
import { HARNESS_WORKSPACE_NOTICES } from "../../../plugins/core/src/ui/workspace/workspace-notices";
import { DcfHarnessWorkspacesListStore } from "../../../plugins/workspaces/src/ui/services/session-list.store";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import { bootHarness, postJson, serverUrl } from "../server/server-support";

/**
 * The marks of the session list over the whole real path: the server and its services, the notice
 * stream, the notice service of the tab and the class of the list. Only the drawing is left out.
 */
const root = mkdtempSync(join(tmpdir(), "harness-list-live-"));
// The workspace is `root`; the harness home is a sibling so the workspace does not hold it.
const harnessHome = mkdtempSync(join(tmpdir(), "harness-list-live-home-"));
const ENV = {
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  HARNESS__HOME: harnessHome,
  HARNESS__TOOLS__WORKSPACE_ROOT: root,
};
const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);
Object.assign(process.env, ENV);
for (const name of ["HARNESS__AUTH__TOKEN", "HARNESS__APPROVAL__TOKEN", "HARNESS__HOST__TOKEN"]) {
  delete process.env[name];
}

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

type Mark = { running: boolean; waiting: boolean };
const IDLE: Mark = { running: false, waiting: false };
const RUNNING: Mark = { running: true, waiting: false };
const WAITING: Mark = { running: false, waiting: true };

describe("marks of the session list, over a real server", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let workspaceId = "";
  const open: Array<() => void> = [];

  const sessions = () => Service.get<SessionLogService>("harness-sessions");
  const interactions = () => Service.get<InteractionService>("harness-interactions");
  const broker = () => Service.get<ApprovalBrokerService>("harness-approval-broker");

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "list-live", root: join(root, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    workspaceId = (await registry.create({ path: root, title: "Live" })).workspace.workspaceId;
  });

  afterEach(() => {
    while (open.length) open.pop()!();
    broker().configure({ timeoutMs: 300_000 });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(root);
    await removeDir(harnessHome);
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  async function newSession(title: string): Promise<string> {
    const created = await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, { title, workspaceId });
    expect(created.status).toBe(201);
    return created.body.sessionId;
  }

  /** Opens the list as a browser tab does; `ready` ends once it is loaded with the entry open. */
  async function openTab() {
    const visible = { on: true };
    const tab = new EventTarget();
    Object.defineProperties(tab, {
      visibilityState: { get: () => (visible.on ? "visible" : "hidden") },
      hidden: { get: () => !visible.on },
    });
    const injector: EnvironmentInjector = createEnvironmentInjector(
      [
        { provide: INJECTOR_SCOPE, useValue: "root" },
        { provide: NgZone, useValue: new NgZone({ enableLongStackTrace: false }) },
        { provide: ChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
        provideHttpClient(withFetch(), withNoXsrfProtection()),
        { provide: DOCUMENT, useValue: tab },
        { provide: HARNESS_UI_API_BASE, useValue: baseUrl },
        { provide: HarnessUiApi, useClass: HarnessUiApi },
        {
          provide: HARNESS_PREFERENCES_API,
          useValue: {
            generalDefaults: generalSettingsValues(),
            workspaceDefaults: workspaceSettingsValues(),
            settings: async () => ({ values: {} }),
            workspaceSettings: async () => workspaceSettingsValues(),
            generalSettings: async () => generalSettingsValues(),
          },
        },
        { provide: HARNESS_PROVIDERS_API, useValue: { providerDefault: async () => null } },
        // The connection and the store read preferences; the stub keeps this node injector from booting the router.
        {
          provide: HarnessPreferencesService,
          useValue: {
            loaded: Promise.resolve(),
            general: () => generalSettingsValues(),
            workspace: () => workspaceSettingsValues(),
          },
        },
        { provide: DcfHarnessNoticesService, useClass: DcfHarnessNoticesService },
        { provide: HARNESS_WORKSPACE_NOTICES, useExisting: DcfHarnessNoticesService },
        { provide: DcfHarnessWorkspacesListStore, useClass: DcfHarnessWorkspacesListStore },
        { provide: ElementRef, useValue: new ElementRef(null) },
        { provide: NgxMediaService, useValue: { isDarkModeSignal: signal(false), toggleClass: () => undefined } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
      ],
      null as never,
      "session-list-live"
    );
    open.push(() => injector.destroy());
    const notices = injector.get(DcfHarnessNoticesService);
    let connected = 0;
    notices.onConnected(() => (connected += 1));
    const list = runInInjectionContext(injector, () => new DcfHarnessWorkspacesListComponent());
    notices.start();
    const loaded = (times: number) =>
      waitFor(async () => connected >= times && !list.loading(), (done) => done, 8000, 5);
    await loaded(1);
    const markOf = (sessionId: string): Mark | undefined => {
      const row = list.groups().flatMap((group) => group.rows).find((entry) => entry.sessionId === sessionId);
      return row && { running: row.running, waiting: row.waiting };
    };
    const turn = (visibilityState: string): void => {
      visible.on = visibilityState !== "hidden";
      tab.dispatchEvent(new Event("visibilitychange"));
    };
    return {
      list,
      markOf,
      titleOf: (sessionId: string) => list.sessions().find((row) => row.sessionId === sessionId)?.title,
      /** Waits for the mark, then longer than any notice may be joined, so a late one cannot undo it unseen. */
      async shows(sessionId: string, mark: Mark): Promise<void> {
        await waitFor(async () => JSON.stringify(markOf(sessionId)), (now) => now === JSON.stringify(mark), 4000, 10);
        await sleep(600);
        expect(markOf(sessionId)).toEqual(mark);
      },
      async hide(): Promise<void> {
        turn("hidden");
        await sleep(UPDATES_LIMITS.hiddenMs + 150);
      },
      async show(): Promise<void> {
        const before = connected;
        turn("visible");
        await loaded(before + 1);
      },
    };
  }

  /** Runs a real turn that stays before its first step until `end` is called. */
  async function heldTurn(sessionId: string): Promise<{ end(): Promise<void> }> {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const bus = Service.get<EventBus>("harness-event-bus");
    const dispose = bus.register<{ sessionId?: string }>(
      "agent/pre-step",
      bus.modeOf("agent/pre-step") ?? "serial",
      async (step, next) => {
        if (step?.sessionId === sessionId) await held;
        return next(step);
      }
    );
    const sent = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, { content: "go" });
    expect(sent.status).toBeLessThan(300);
    await waitFor(
      async () => (await sessions().history(sessionId)).some(({ type }) => type === "turn/start"),
      (started) => started
    );
    return {
      async end() {
        release();
        await waitFor(async () => sessions().isTurnRunning(sessionId), (running) => !running);
        dispose();
      },
    };
  }

  const ask = (sessionId: string) =>
    interactions().create({
      sessionId,
      kind: "question",
      payload: { questions: [{ question: "Which?" }] } as never,
      timeoutMs: 0,
    });
  const answer = async (id: string): Promise<void> => {
    const sent = await postJson(`${baseUrl}/interactions/${id}/answer`, {
      answer: { answers: [{ selected: [], custom: "this" }] },
    });
    expect(sent.status).toBe(201);
  };

  /** Leaves on the shared files a question that a server of another computer waits for. */
  async function askElsewhere(sessionId: string): Promise<string> {
    const { id } = await ask(sessionId);
    const inner = interactions() as unknown as {
      repo(): { read(id: string): Promise<Record<string, any>>; update(row: unknown): Promise<unknown> };
      pending: Map<string, unknown>;
    };
    const row = await inner.repo().read(id);
    row["waiter"] = { ...row["waiter"], host: "another-computer", token: "another-server" };
    await inner.repo().update(row);
    inner.pending.delete(id);
    return id;
  }

  /** Asks for a real approval; `outcome` tells how it ended. */
  function approval(sessionId: string): { id: string; outcome: Promise<string> } {
    const known = new Set(broker().pending().map(({ id }) => id));
    const outcome = broker()
      .request({
        tool: { name: "probe", description: "probe", parameters: { type: "object" } },
        call: { id: "call", name: "probe", args: {} },
        sessionId,
      } as never)
      .then(
        ({ approved }) => (approved ? "allowed" : "refused"),
        (error: Error) => error.message
      );
    return { id: broker().pending().find(({ id }) => !known.has(id))!.id, outcome };
  }
  const decide = async (id: string, approved: boolean): Promise<void> => {
    expect((await postJson(`${baseUrl}/approvals/${id}`, { approved })).status).toBe(201);
  };

  it("drops the mark of a turn that was running when the page opened", async () => {
    const sessionId = await newSession("Runs");
    const turn = await heldTurn(sessionId);
    const tab = await openTab();
    expect(tab.markOf(sessionId)).toEqual(RUNNING);
    await turn.end();
    await tab.shows(sessionId, IDLE);
  });

  it("marks a turn that starts after the page opened, asks in the middle, and ends", async () => {
    const sessionId = await newSession("Runs and asks");
    const tab = await openTab();
    expect(tab.markOf(sessionId)).toEqual(IDLE);
    const turn = await heldTurn(sessionId);
    await tab.shows(sessionId, RUNNING);
    const question = await ask(sessionId);
    await tab.shows(sessionId, { running: true, waiting: true });
    await answer(question.id);
    await tab.shows(sessionId, RUNNING);
    await turn.end();
    await tab.shows(sessionId, IDLE);
  });

  it("follows a turn nobody sent, which only its log tells", async () => {
    const sessionId = await newSession("Goal");
    await sessions().append(sessionId, "turn/start", { turnId: "goal-1" });
    const tab = await openTab();
    expect(tab.markOf(sessionId)).toEqual(RUNNING);
    await sessions().append(sessionId, "turn/end", { turnId: "goal-1", status: "done" });
    await tab.shows(sessionId, IDLE);
  });

  it("drops the mark of a question that waited when the page opened, once answered or cancelled", async () => {
    const answered = await newSession("Answered");
    const cancelled = await newSession("Cancelled");
    const first = await ask(answered);
    const second = await ask(cancelled);
    const tab = await openTab();
    expect(tab.markOf(answered)).toEqual(WAITING);
    expect(tab.markOf(cancelled)).toEqual(WAITING);
    await answer(first.id);
    await interactions().cancel(second.id);
    await tab.shows(answered, IDLE);
    await tab.shows(cancelled, IDLE);
  });

  it("drops the mark of an approval that waited when the page opened, once refused", async () => {
    const sessionId = await newSession("Refused");
    const { id, outcome } = approval(sessionId);
    const tab = await openTab();
    expect(tab.markOf(sessionId)).toEqual(WAITING);
    await decide(id, false);
    expect(await outcome).toBe("refused");
    await tab.shows(sessionId, IDLE);
  });

  it("drops the mark of an approval that expires", async () => {
    const sessionId = await newSession("Expired");
    broker().configure({ timeoutMs: 1_500 });
    const { outcome } = approval(sessionId);
    const tab = await openTab();
    expect(tab.markOf(sessionId)).toEqual(WAITING);
    expect(await outcome).toContain("timed out");
    await tab.shows(sessionId, IDLE);
  });

  it("keeps the mark while one of two requests waits, both before the load", async () => {
    const sessionId = await newSession("Two before");
    const question = await ask(sessionId);
    const { id } = approval(sessionId);
    const tab = await openTab();
    expect(tab.markOf(sessionId)).toEqual(WAITING);
    await answer(question.id);
    await tab.shows(sessionId, WAITING);
    await decide(id, true);
    await tab.shows(sessionId, IDLE);
  });

  it("keeps the mark while one of two requests waits, one before and one after the load", async () => {
    const sessionId = await newSession("Two around");
    const question = await ask(sessionId);
    const tab = await openTab();
    const { id } = approval(sessionId);
    await tab.shows(sessionId, WAITING);
    await answer(question.id);
    await tab.shows(sessionId, WAITING);
    await decide(id, true);
    await tab.shows(sessionId, IDLE);
  });

  it("is right when the state changes in the middle of a load", async () => {
    const ended = await newSession("Ends in the load");
    const asked = await newSession("Asks in the load");
    const first = await ask(ended);
    const tab = await openTab();
    const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    const read = registry.list.bind(registry);
    let answered!: () => void;
    const hold = new Promise<void>((resolve) => (answered = resolve));
    const spy = vi.spyOn(registry, "list").mockImplementation(async (...args) => {
      const views = await read(...args);
      await hold;
      return views;
    });
    try {
      tab.list.refresh();
      await waitFor(async () => spy.mock.calls.length, (calls) => calls > 0);
      await sleep(50);
      // The answer on its way is already read: only the notices have these.
      await answer(first.id);
      const second = await ask(asked);
      await sleep(600);
      answered();
      await waitFor(async () => tab.list.loading(), (loading) => !loading);
      expect(tab.markOf(ended)).toEqual(IDLE);
      expect(tab.markOf(asked)).toEqual(WAITING);
      await answer(second.id);
      await tab.shows(asked, IDLE);
    } finally {
      spy.mockRestore();
    }
  });

  it("is right after coming back to the tab, and goes on from there", async () => {
    const ended = await newSession("Ends while hidden");
    const asked = await newSession("Asks while hidden");
    const tab = await openTab();
    const turn = await heldTurn(ended);
    await tab.shows(ended, RUNNING);
    await tab.hide();
    await turn.end();
    const question = await ask(asked);
    await tab.show();
    expect(tab.markOf(ended)).toEqual(IDLE);
    expect(tab.markOf(asked)).toEqual(WAITING);
    await answer(question.id);
    await tab.shows(asked, IDLE);
  });

  it("does not call background work waiting", async () => {
    const sessionId = await newSession("Background");
    const bus = Service.get<EventBus>("harness-event-bus");
    const dispose = bus.register<{ sessionId: string; activity: unknown[] }>(
      "workspace/session-activity",
      "waterfall",
      (payload, next) =>
        next(
          payload.sessionId === sessionId
            ? { ...payload, activity: [...payload.activity, { kind: "job", items: [{ id: "job-1" }] }] }
            : payload
        )
    );
    try {
      const tab = await openTab();
      expect(tab.markOf(sessionId)).toEqual(IDLE);
    } finally {
      dispose();
    }
  });

  it("leaves no mark for a question that waits in another server of the same data root", async () => {
    const sessionId = await newSession("Elsewhere");
    const elsewhere = await askElsewhere(sessionId);
    const tab = await openTab();
    expect(tab.markOf(sessionId)).toEqual(IDLE);
    const own = await ask(sessionId);
    await tab.shows(sessionId, WAITING);
    await answer(own.id);
    await tab.shows(sessionId, IDLE);
    expect((await interactions().read(elsewhere)).status).toBe("pending");
  });

  it("reads a session again after a read that failed", async () => {
    const sessionId = await newSession("Before");
    const tab = await openTab();
    const real = globalThis.fetch;
    let failed = 0;
    const network = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      if (!String(input).endsWith(`/sessions/${sessionId}`)) return real(input, init);
      failed += 1;
      return Promise.reject(new TypeError("no network"));
    });
    try {
      await sessions().append(sessionId, "session/title", { title: "Lost" });
      await waitFor(async () => failed, (reads) => reads > 0);
      await sleep(100);
    } finally {
      network.mockRestore();
    }
    expect(tab.titleOf(sessionId)).toBe("Before");
    await sessions().append(sessionId, "session/title", { title: "After" });
    await waitFor(async () => tab.titleOf(sessionId), (title) => title === "After", 4000, 10);
  });
});
