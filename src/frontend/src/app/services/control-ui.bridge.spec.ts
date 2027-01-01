/**
 * @module app/services/control-ui.bridge.spec
 * @summary The control UI bridge client observes the `ControlUi` updates item with a trimmed client id,
 * refreshes `/control-ui/status` on start and on an undefined piece, dispatches request pieces to the
 * UI handlers, runtime and storyboard adapter, answers through `POST /control-ui/result`, fails closed
 * on errors, and stops observing on stop/destroy without opening any direct stream.
 */
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  registerControlAction,
  registerControlForm,
} from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES, type HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import { WorkspaceService } from "@decaf-ts/harness-workspaces/ui/shell";
import { ControlUiBridgeClient } from "./control-ui.bridge";

interface FetchCall {
  url: string;
  path: string;
  method: string;
  headers: Record<string, string>;
  body?: Record<string, unknown>;
}

interface ObserveCall {
  name: string;
  id: string;
  changed: (piece?: unknown) => void;
  stop: ReturnType<typeof vi.fn>;
  active: boolean;
}

const disposers: Array<() => void> = [];

function setup(options: { token?: string | null } = {}) {
  const token = options.token === undefined ? "test-token" : options.token;
  const base = "http://bridge.test/api/";
  const fetchCalls: FetchCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const rawHeaders = (init?.headers ?? {}) as Record<string, string>;
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawHeaders)) {
      headers[key.toLowerCase()] = String(value);
    }
    const path = new URL(url).pathname;
    fetchCalls.push({
      url,
      path,
      method: init?.method ?? "GET",
      headers,
      ...(typeof init?.body === "string"
        ? { body: JSON.parse(init.body) as Record<string, unknown> }
        : {}),
    });
    const payload = path.endsWith("/control/v1/execute")
      ? { ok: true, result: { executed: true } }
      : { ok: true };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);

  const observeCalls: ObserveCall[] = [];
  const observe = vi.fn(
    (name: string, id: string, changed: (piece?: unknown) => void) => {
      const call: ObserveCall = {
        name,
        id,
        changed,
        active: true,
        stop: vi.fn(() => {
          call.active = false;
        }),
      };
      observeCalls.push(call);
      return call.stop;
    }
  );
  const updates = { observe } as unknown as HarnessUpdates;

  const navigateByUrl = vi.fn(async (url: string) => {
    router.url = url;
    return true;
  });
  const router = { url: "/home", config: [], navigateByUrl };
  const openSession = vi.fn(
    async (_sessionId: string, _title?: string, _workspaceId?: string | null) => undefined
  );
  const workspace = {
    activeWorkspaceId: () => "ws-active",
    sessions: () => [{ sessionId: "s-2", workspaceId: "ws-two" }],
    openSession,
  };

  TestBed.configureTestingModule({
    providers: [
      { provide: HARNESS_UI_API_BASE, useValue: base },
      ...(token === null
        ? []
        : [{ provide: HARNESS_UI_API_TOKEN, useValue: () => token ?? undefined }]),
      { provide: Router, useValue: router },
      { provide: WorkspaceService, useValue: workspace },
      { provide: HARNESS_UPDATES, useValue: updates },
    ],
  });
  const client = TestBed.inject(ControlUiBridgeClient);

  const statusCalls = () =>
    fetchCalls.filter((call) => call.path.endsWith("/control-ui/status"));
  const resultCalls = () =>
    fetchCalls.filter((call) => call.path.endsWith("/control-ui/result"));
  const resultBodies = () => resultCalls().map((call) => call.body ?? {});
  const executeCalls = () =>
    fetchCalls.filter((call) => call.path.endsWith("/control/v1/execute"));
  const activeObserve = (): ObserveCall => {
    const call = observeCalls.find((entry) => entry.active);
    if (!call) throw new Error("no active observation");
    return call;
  };
  const deliver = (piece?: unknown): void => activeObserve().changed(piece);

  return {
    base,
    fetchMock,
    fetchCalls,
    statusCalls,
    resultCalls,
    resultBodies,
    executeCalls,
    observeCalls,
    observe,
    deliver,
    navigateByUrl,
    openSession,
    client,
  };
}

type Harness = ReturnType<typeof setup>;

async function waitForStatus(harness: Harness, count: number): Promise<void> {
  await vi.waitFor(() => expect(harness.statusCalls().length).toBe(count));
}

async function answerFor(
  harness: Harness,
  piece: unknown
): Promise<Record<string, unknown>> {
  const before = harness.resultBodies().length;
  harness.deliver(piece);
  await vi.waitFor(() => expect(harness.resultBodies().length).toBe(before + 1));
  return harness.resultBodies()[before];
}

beforeEach(() => {
  disposers.length = 0;
});

afterEach(() => {
  while (disposers.length) disposers.pop()!();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ControlUiBridgeClient observation", () => {
  it("observes ControlUi with a trimmed, non-empty client id through HARNESS_UPDATES", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "padded-client-id   " });
    const harness = setup();
    harness.client.start();

    expect(harness.observeCalls).toHaveLength(1);
    const observed = harness.observeCalls[0];
    expect(observed.name).toBe("ControlUi");
    expect(observed.id).toBe("ui-padded-client-id");
    expect(observed.id.length).toBeGreaterThan(0);
    expect(observed.id).toBe(observed.id.trim());
  });

  it("refreshes GET /control-ui/status on start with JSON accept and bearer auth", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const call = harness.statusCalls()[0];
    expect(call.url).toBe("http://bridge.test/api/control-ui/status");
    expect(call.method).toBe("GET");
    expect(call.headers["accept"]).toBe("application/json");
    expect(call.headers["authorization"]).toBe("Bearer test-token");
  });

  it("omits the Authorization header when no UI token is provided", async () => {
    const harness = setup({ token: null });
    harness.client.start();
    await waitForStatus(harness, 1);

    expect(harness.statusCalls()[0].headers).not.toHaveProperty("authorization");
  });

  it("refreshes status again on an undefined observe piece without posting a result", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    harness.deliver(undefined);
    await waitForStatus(harness, 2);
    expect(harness.resultCalls()).toHaveLength(0);
  });

  it("does not double-observe on repeated start() and re-observes after stop()", async () => {
    const harness = setup();
    harness.client.start();
    harness.client.start();
    harness.client.start();
    await waitForStatus(harness, 1);
    expect(harness.observeCalls).toHaveLength(1);
    expect(harness.observe).toHaveBeenCalledTimes(1);

    const firstStop = harness.observeCalls[0].stop;
    harness.client.stop();
    expect(firstStop).toHaveBeenCalledOnce();
    harness.client.stop();
    expect(firstStop).toHaveBeenCalledOnce();

    harness.client.start();
    await waitForStatus(harness, 2);
    expect(harness.observeCalls).toHaveLength(2);
    expect(harness.observeCalls[1].name).toBe("ControlUi");
    expect(harness.observeCalls[1].id).toBe(harness.observeCalls[0].id);
    harness.client.start();
    expect(harness.observeCalls).toHaveLength(2);
  });

  it("stops observing when destroyed", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const stop = harness.observeCalls[0].stop;
    harness.client.ngOnDestroy();
    expect(stop).toHaveBeenCalledOnce();
  });
});

describe("ControlUiBridgeClient request dispatch", () => {
  it("dispatches a request piece to the handlers and posts ok:true with clientId, id and result", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);
    const clientId = harness.observeCalls[0].id;

    const body = await answerFor(harness, {
      id: "req-focus",
      op: "session.focus",
      args: { session: "s:session:s-2" },
      context: {},
    });

    expect(harness.openSession).toHaveBeenCalledWith("s-2", undefined, "ws-two");
    expect(body).toEqual({
      clientId,
      id: "req-focus",
      ok: true,
      result: { session: "s-2", workspaceId: "ws-two", route: "/home" },
    });
    const call = harness.resultCalls()[0];
    expect(call.url).toBe("http://bridge.test/api/control-ui/result");
    expect(call.method).toBe("POST");
    expect(call.headers["content-type"]).toBe("application/json");
    expect(call.headers["authorization"]).toBe("Bearer test-token");
  });

  it("parses serialized JSON request pieces", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const body = await answerFor(
      harness,
      JSON.stringify({
        id: "req-route",
        op: "route.goto",
        args: { route: "workspace/ws-1", queryParams: { session: "s-1" } },
        context: {},
      })
    );

    expect(harness.navigateByUrl).toHaveBeenCalledWith("/workspace/ws-1?session=s-1");
    expect(body).toMatchObject({
      id: "req-route",
      ok: true,
      result: {
        route: "/workspace/ws-1?session=s-1",
        requested: "/workspace/ws-1?session=s-1",
      },
    });
  });

  it("routes form fill, form submit and action trigger through the runtime unchanged", async () => {
    const fill = vi.fn((values: Record<string, unknown>) => ({
      filled: Object.keys(values),
      values: { ...values },
    }));
    const submit = vi.fn(async (values?: Record<string, unknown>) => ({
      saved: true,
      received: values,
    }));
    const run = vi.fn((args?: Record<string, unknown>) => ({ editing: true, args }));
    disposers.push(
      registerControlForm({
        id: "bridge.form",
        fields: () => [
          { name: "name", type: "text", required: true },
          { name: "age", type: "number" },
        ],
        values: () => ({ name: "Old", age: 1 }),
        fill,
        validate: () => undefined,
        submit,
      })
    );
    disposers.push(
      registerControlAction({
        id: "bridge.action",
        disabled: () => false,
        run,
      })
    );

    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);
    const clientId = harness.observeCalls[0].id;

    const filled = await answerFor(harness, {
      id: "req-fill",
      op: "ui.form.fill",
      args: { form: "bridge.form", values: { name: "Ada", age: 36 } },
      context: {},
    });
    expect(fill).toHaveBeenCalledWith({ name: "Ada", age: 36 });
    expect(filled).toEqual({
      clientId,
      id: "req-fill",
      ok: true,
      result: {
        form: "bridge.form",
        filled: ["name", "age"],
        valid: true,
        values: { name: "Ada", age: 36 },
      },
    });

    const submitted = await answerFor(harness, {
      id: "req-submit",
      op: "ui.form.submit",
      args: { form: "bridge.form", values: { name: "Ada" } },
      context: {},
    });
    expect(submit).toHaveBeenCalledWith({ name: "Ada" });
    expect(submitted).toEqual({
      clientId,
      id: "req-submit",
      ok: true,
      result: {
        form: "bridge.form",
        submitted: true,
        valid: true,
        values: { name: "Old", age: 1 },
        result: { saved: true, received: { name: "Ada" } },
      },
    });

    const triggered = await answerFor(harness, {
      id: "req-action",
      op: "ui.action.trigger",
      args: { action: "bridge.action", args: { id: "p1" } },
      context: {},
    });
    expect(run).toHaveBeenCalledWith({ id: "p1" });
    expect(triggered).toEqual({
      clientId,
      id: "req-action",
      ok: true,
      result: {
        action: "bridge.action",
        triggered: true,
        result: { editing: true, args: { id: "p1" } },
      },
    });
  });

  it("fails closed with PROTECTED_SETTING for protected UI form and action payloads", async () => {
    const fill = vi.fn();
    const submit = vi.fn();
    const run = vi.fn();
    disposers.push(
      registerControlForm({
        id: "bridge.protected.form",
        fields: () => [{ name: "title", type: "text" }],
        values: () => ({ title: "safe", sessionPermission: "server" }),
        fill,
        validate: () => undefined,
        submit,
      })
    );
    disposers.push(
      registerControlAction({
        id: "bridge.protected.action",
        disabled: () => false,
        run,
      })
    );

    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);
    const clientId = harness.observeCalls[0].id;

    const cases: Array<{
      id: string;
      op: string;
      args: Record<string, unknown>;
      handler: ReturnType<typeof vi.fn>;
    }> = [
      {
        id: "req-protected-fill-permission",
        op: "ui.form.fill",
        args: {
          form: "bridge.protected.form",
          values: { title: "x", sessionPermission: "full" },
        },
        handler: fill,
      },
      {
        id: "req-protected-submit-env",
        op: "ui.form.submit",
        args: {
          form: "bridge.protected.form",
          values: { commandEnvFilter: [] },
        },
        handler: submit,
      },
      {
        id: "req-protected-form-target",
        op: "ui.form.submit",
        args: { form: "sessionPermission", values: { title: "x" } },
        handler: submit,
      },
      {
        id: "req-protected-action-args",
        op: "ui.action.trigger",
        args: {
          action: "bridge.protected.action",
          args: { hostControl: true, startWithComputer: true },
        },
        handler: run,
      },
    ];

    for (const entry of cases) {
      const answer = await answerFor(harness, {
        id: entry.id,
        op: entry.op,
        args: entry.args,
        context: {},
      });
      expect(answer, entry.id).toMatchObject({
        clientId,
        id: entry.id,
        ok: false,
        error: {
          code: "POLICY_DENIED",
          details: { reasonCode: "PROTECTED_SETTING" },
        },
      });
      expect(entry.handler, entry.id).not.toHaveBeenCalled();
    }
  });

  it("routes storyboard.* pieces to the storyboard adapter", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const started = await answerFor(harness, {
      id: "req-sb-start",
      op: "storyboard.start",
      args: {
        input: {
          title: "Tour",
          steps: [
            { id: "one", title: "One", description: "First" },
            { id: "two", title: "Two" },
          ],
        },
        context: { controlSession: "cs-1" },
      },
      context: {},
    });
    expect(started).toMatchObject({
      id: "req-sb-start",
      ok: true,
      result: {
        run: {
          status: "running",
          title: "Tour",
          controlSession: "cs-1",
          currentStep: "one",
          rev: 1,
        },
        events: [{ name: "step.shown" }],
      },
    });
    const runId = ((started["result"] as Record<string, unknown>)["run"] as Record<string, unknown>)[
      "run"
    ];

    const got = await answerFor(harness, {
      id: "req-sb-get",
      op: "storyboard.get",
      args: { input: { run: runId }, context: { controlSession: "cs-1" } },
      context: {},
    });
    expect(got).toMatchObject({
      id: "req-sb-get",
      ok: true,
      result: { run: { run: runId, currentStep: "one" } },
    });

    const listed = await answerFor(harness, {
      id: "req-sb-list",
      op: "storyboard.list",
      args: { input: {}, context: { controlSession: "cs-1" } },
      context: {},
    });
    expect((listed["result"] as { runs?: unknown[] }).runs).toHaveLength(1);
  });

  it("executes storyboard control actions through POST /control/v1/execute", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const started = await answerFor(harness, {
      id: "req-sb-action-start",
      op: "storyboard.start",
      args: {
        input: {
          steps: [
            {
              id: "focus",
              title: "Focus",
              action: {
                type: "control",
                surface: "session",
                op: "session.focus",
                target: "s:session:one",
              },
              completion: { requireAction: true },
            },
            { id: "next", title: "Next" },
          ],
        },
        context: { controlSession: "cs" },
      },
      context: {},
    });
    const runId = ((started["result"] as Record<string, unknown>)["run"] as Record<string, unknown>)[
      "run"
    ];

    const completed = await answerFor(harness, {
      id: "req-sb-complete",
      op: "storyboard.complete",
      args: { input: { run: runId }, context: { controlSession: "cs" } },
      context: {},
    });

    expect(completed).toMatchObject({
      id: "req-sb-complete",
      ok: true,
      result: { run: { currentStep: "next" } },
    });
    expect(harness.executeCalls()).toHaveLength(1);
    const call = harness.executeCalls()[0];
    expect(call.url).toBe("http://bridge.test/api/control/v1/execute");
    expect(call.method).toBe("POST");
    expect(call.body).toEqual({
      v: "dcp-1",
      kind: "execute",
      surface: "session",
      op: "session.focus",
      target: "s:session:one",
    });
  });

  it("ignores a malformed serialized piece without posting a result", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    harness.deliver("not-json");
    await Promise.resolve();
    expect(harness.resultCalls()).toHaveLength(0);
  });
});

describe("ControlUiBridgeClient failure paths", () => {
  it("posts ok:false with UNKNOWN_OP for an unknown operation", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);
    const clientId = harness.observeCalls[0].id;

    const body = await answerFor(harness, {
      id: "req-unknown",
      op: "does.not.exist",
      args: {},
      context: {},
    });
    expect(body).toEqual({
      clientId,
      id: "req-unknown",
      ok: false,
      error: {
        code: "UNKNOWN_OP",
        message: "unknown UI operation does.not.exist",
      },
    });
    expect(body).not.toHaveProperty("result");
  });

  it("posts ok:false with UNKNOWN_OP for an unknown storyboard method", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const body = await answerFor(harness, {
      id: "req-unknown-sb",
      op: "storyboard.unknown",
      args: { input: {} },
      context: {},
    });
    expect(body).toMatchObject({
      id: "req-unknown-sb",
      ok: false,
      error: {
        code: "UNKNOWN_OP",
        message: "unknown storyboard operation unknown",
      },
    });
  });

  it("posts ok:false with VALIDATION for a handler validation error", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const body = await answerFor(harness, {
      id: "req-invalid",
      op: "panel.open",
      args: {},
      context: {},
    });
    expect(body).toMatchObject({
      id: "req-invalid",
      ok: false,
      error: { code: "VALIDATION", message: "panel id is required" },
    });
  });

  it("posts ok:false with NOT_FOUND and details for a missing target", async () => {
    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);

    const body = await answerFor(harness, {
      id: "req-missing-form",
      op: "ui.form.fill",
      args: { form: "missing.form", values: { a: 1 } },
      context: {},
    });
    expect(body).toMatchObject({
      id: "req-missing-form",
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "form was not found",
        details: { form: "missing.form" },
      },
    });
  });
});

describe("ControlUiBridgeClient stream discipline", () => {
  it("opens no EventSource, WebSocket or direct stream while serving requests", async () => {
    const constructions: string[] = [];
    class ForbiddenStream {
      constructor() {
        constructions.push("stream");
        throw new Error("direct streams are not allowed");
      }
    }
    vi.stubGlobal("EventSource", ForbiddenStream);
    vi.stubGlobal("WebSocket", ForbiddenStream);

    const harness = setup();
    harness.client.start();
    await waitForStatus(harness, 1);
    await answerFor(harness, {
      id: "req-plain",
      op: "session.focus",
      args: { session: "s-2" },
      context: {},
    });
    harness.deliver(undefined);
    await waitForStatus(harness, 2);

    expect(constructions).toEqual([]);
    expect(
      harness.fetchCalls.every((call) =>
        ["/api/control-ui/status", "/api/control-ui/result"].includes(call.path)
      )
    ).toBe(true);
    expect(
      harness.fetchCalls.filter((call) => /event-stream/i.test(call.headers["accept"] ?? ""))
    ).toEqual([]);
  });
});
