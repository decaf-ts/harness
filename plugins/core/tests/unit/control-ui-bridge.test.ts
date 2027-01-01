import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { ControlUiBridgeService } from "../../src/backend/services/ControlUiBridgeService";

function fakeControl() {
  const uiHandlers = new Map<string, (...args: any[]) => any>();
  const surfaces = new Map<string, any>();
  const surfaceHandlers = new Map<string, any>();
  let adapter: any;
  return {
    uiHandlers,
    surfaces,
    surfaceHandlers,
    get adapter() {
      return adapter;
    },
    registerUiHandler: vi.fn((op: string, handler: (...args: any[]) => any) => {
      uiHandlers.set(op, handler);
      return () => uiHandlers.delete(op);
    }),
    registerSurface: vi.fn((descriptor: any, handlers?: any) => {
      surfaces.set(descriptor.id, descriptor);
      if (handlers) surfaceHandlers.set(descriptor.id, handlers);
      return () => {
        surfaces.delete(descriptor.id);
        surfaceHandlers.delete(descriptor.id);
      };
    }),
    setStoryboardAdapter: vi.fn((next: any) => {
      adapter = next;
      return () => {
        adapter = undefined;
      };
    }),
  };
}

const UI_OPS = [
  "panel.focus",
  "panel.open",
  "route.goto",
  "session.focus",
  "ui.action.trigger",
  "ui.form.fill",
  "ui.form.submit",
  "ui.targets",
];

const UI_SURFACE_OPS = {
  "ui.targets": {
    kind: "query",
    risk: "read",
    tier: "read",
    args: {
      type: "object",
      properties: { kinds: { type: "array", items: { type: "string" } } },
      additionalProperties: false,
    },
  },
  "ui.form.fill": {
    kind: "execute",
    risk: "guarded",
    tier: "admin",
    requiresApproval: true,
    args: {
      type: "object",
      properties: {
        form: { type: "string" },
        values: { type: "object", additionalProperties: true },
      },
      required: ["form", "values"],
      additionalProperties: false,
    },
  },
  "ui.form.submit": {
    kind: "execute",
    risk: "guarded",
    tier: "admin",
    requiresApproval: true,
    args: {
      type: "object",
      properties: {
        form: { type: "string" },
        values: { type: "object", additionalProperties: true },
      },
      required: ["form"],
      additionalProperties: false,
    },
  },
  "ui.action.trigger": {
    kind: "execute",
    risk: "guarded",
    tier: "admin",
    requiresApproval: true,
    args: {
      type: "object",
      properties: {
        action: { type: "string" },
        args: { type: "object", additionalProperties: true },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
};

describe("ControlUiBridgeService", () => {
  it("registers UI op handlers, panel/ui/route surfaces and the storyboard adapter", () => {
    const bridge = new ControlUiBridgeService();
    const control = fakeControl();
    const dispose = bridge.registerWithControl(control);

    expect([...control.uiHandlers.keys()].sort()).toEqual(UI_OPS);
    expect([...control.surfaces.keys()].sort()).toEqual(["panel", "route", "ui"]);
    expect(control.surfaces.get("panel").ops["panel.open"]).toMatchObject({
      kind: "execute",
      risk: "ui",
      tier: "app",
    });
    expect(control.surfaces.get("panel").ops["panel.focus"]).toMatchObject({
      kind: "execute",
      risk: "ui",
      tier: "app",
    });
    expect(control.surfaces.get("route").ops["route.goto"]).toMatchObject({
      kind: "execute",
      risk: "ui",
      tier: "app",
    });

    const ui = control.surfaces.get("ui");
    expect(ui).toMatchObject({
      id: "ui",
      title: "UI targets, forms and actions",
      version: 1,
      tags: ["control"],
      tier: "admin",
      events: {},
    });
    for (const [op, descriptor] of Object.entries(UI_SURFACE_OPS)) {
      expect(ui.ops[op]).toMatchObject({
        ...descriptor,
        version: 1,
        summary: expect.any(String),
        backing: { type: "ui", provider: "harness-ui" },
      });
    }
    expect(Object.keys(ui.ops).sort()).toEqual(Object.keys(UI_SURFACE_OPS).sort());
    expect(Object.keys(ui.queries)).toEqual(["ui.targets"]);
    expect(ui.queries["ui.targets"]).toMatchObject({
      version: 1,
      risk: "read",
      tier: "read",
      summary: expect.any(String),
      args: UI_SURFACE_OPS["ui.targets"].args,
      backing: { type: "ui", provider: "harness-ui" },
    });
    expect(Object.keys(control.surfaceHandlers.get("ui").ops).sort()).toEqual(
      Object.keys(UI_SURFACE_OPS).sort()
    );
    expect(Object.keys(control.surfaceHandlers.get("ui").queries)).toEqual(["ui.targets"]);

    expect(control.adapter).toBeTruthy();
    expect(typeof control.adapter.start).toBe("function");

    dispose();
    expect(control.uiHandlers.size).toBe(0);
    expect(control.surfaces.size).toBe(0);
    expect(control.surfaceHandlers.size).toBe(0);
    expect(control.adapter).toBeUndefined();
  });

  it("fails cleanly with CAPABILITY_UNAVAILABLE when no UI is attached", async () => {
    const bridge = new ControlUiBridgeService();
    const control = fakeControl();
    bridge.registerWithControl(control);
    const cases: Array<[string, Record<string, unknown>]> = [
      ["session.focus", { session: "s1" }],
      ["panel.open", { panel: "files.settings" }],
      ["panel.focus", { target: "files.settings" }],
      ["route.goto", { route: "/home" }],
      ["ui.targets", {}],
      ["ui.targets", { kinds: ["forms"] }],
      ["ui.form.fill", { form: "form-1", values: { name: "Ada" } }],
      ["ui.form.submit", { form: "form-1" }],
      ["ui.action.trigger", { action: "action-1", args: { id: "p1" } }],
    ];
    for (const [op, args] of cases) {
      const handler = control.uiHandlers.get(op)!;
      await expect(handler(args, {})).rejects.toMatchObject({
        name: "ControlError",
        controlCode: "CAPABILITY_UNAVAILABLE",
        details: { op, reason: "UI_NOT_ATTACHED" },
      });
    }
    expect(bridge.connected()).toBe(false);
    expect(bridge.attachedClientIds()).toEqual([]);
    expect(control.uiHandlers.size).toBe(UI_OPS.length);
    expect(control.surfaces.size).toBe(3);
    expect(control.registerUiHandler).toHaveBeenCalledTimes(UI_OPS.length);
    expect(control.registerSurface).toHaveBeenCalledTimes(3);

    await expect(control.adapter.state({ run: "r1" }, {})).rejects.toMatchObject({
      controlCode: "CAPABILITY_UNAVAILABLE",
      details: { op: "storyboard.state", reason: "UI_NOT_ATTACHED" },
    });
  });

  it("relays an op to the attached UI client and resolves its result", async () => {
    const bridge = new ControlUiBridgeService();
    const requests: any[] = [];
    const detach = bridge.attach("ui-1", (request) => requests.push(request));
    expect(bridge.connected()).toBe(true);

    const pending = bridge.invoke("session.focus", { session: "s1" }, { session: "cs" });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ op: "session.focus", args: { session: "s1" } });

    expect(
      bridge.resolveResult({
        clientId: "ui-1",
        id: requests[0].id,
        ok: true,
        result: { focused: true },
      })
    ).toBe(true);
    await expect(pending).resolves.toEqual({ focused: true });

    const failing = bridge.invoke("panel.open", { panel: "files.settings" }, {});
    const failRequest = requests.at(-1);
    bridge.resolveResult({
      clientId: "ui-1",
      id: failRequest.id,
      ok: false,
      error: { code: "NOT_FOUND", message: "panel was not found" },
    });
    await expect(failing).rejects.toMatchObject({ controlCode: "NOT_FOUND" });

    const pendingDetach = bridge.invoke("route.goto", { route: "/home" }, {});
    detach();
    await expect(pendingDetach).rejects.toMatchObject({ controlCode: "CAPABILITY_UNAVAILABLE" });
    expect(bridge.connected()).toBe(false);
  });

  it("relays ui targets, form fill/submit and action trigger results through resolveResult", async () => {
    const bridge = new ControlUiBridgeService();
    const requests: any[] = [];
    bridge.attach("ui-1", (request) => requests.push(request));

    const cases: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
      [
        "ui.targets",
        { kinds: ["forms", "actions"] },
        {
          attached: true,
          panels: [],
          routes: [],
          forms: [{ id: "form-1", kind: "form", source: "registry" }],
          actions: [{ id: "action-1", kind: "action", source: "registry" }],
        },
      ],
      [
        "ui.form.fill",
        { form: "form-1", values: { name: "Ada", age: 1 } },
        { form: "form-1", filled: ["name", "age"], valid: false, errors: { age: "too young" } },
      ],
      [
        "ui.form.submit",
        { form: "form-1", values: { name: "Ada" } },
        { form: "form-1", submitted: true, valid: true, result: { saved: true } },
      ],
      [
        "ui.action.trigger",
        { action: "action-1", args: { id: "p1" } },
        { action: "action-1", triggered: true, result: { editing: true } },
      ],
    ];

    for (const [op, args, result] of cases) {
      const pending = bridge.invoke(op, args, { session: "cs", client: "test" });
      const request = requests.at(-1);
      expect(request).toMatchObject({ op, args, context: { session: "cs", client: "test" } });
      expect(typeof request.id).toBe("string");
      expect(
        bridge.resolveResult({
          clientId: "ui-1",
          id: request.id,
          ok: true,
          result,
        })
      ).toBe(true);
      await expect(pending).resolves.toEqual(result);
    }
  });

  it("relays ui form/action errors, codes, messages and details through resolveResult", async () => {
    const bridge = new ControlUiBridgeService();
    const requests: any[] = [];
    bridge.attach("ui-1", (request) => requests.push(request));

    const cases: Array<
      [string, Record<string, unknown>, string, string, Record<string, unknown>]
    > = [
      [
        "ui.targets",
        { kinds: ["unknown"] },
        "VALIDATION",
        "unknown target kind unknown",
        { kind: "unknown" },
      ],
      [
        "ui.form.fill",
        { form: "form-1", values: { age: -1 } },
        "VALIDATION",
        "age must be positive",
        { form: "form-1", field: "age" },
      ],
      [
        "ui.form.submit",
        { form: "missing" },
        "NOT_FOUND",
        "form was not found",
        { form: "missing" },
      ],
      [
        "ui.action.trigger",
        { action: "action-1" },
        "POLICY_DENIED",
        "action was denied",
        { action: "action-1", reasonCode: "EXPLICIT_DENY" },
      ],
    ];

    for (const [op, args, code, message, details] of cases) {
      const pending = bridge.invoke(op, args, {});
      const request = requests.at(-1);
      expect(
        bridge.resolveResult({
          clientId: "ui-1",
          id: request.id,
          ok: false,
          error: { code, message, details },
        })
      ).toBe(true);
      const error = await pending.catch((caught: unknown) => caught);
      expect(error).toMatchObject({
        name: "ControlError",
        controlCode: code,
        details,
      });
      expect((error as Error).message).toContain(message);
    }
  });

  it("rejects protected settings payloads before contacting an attached UI", async () => {
    const bridge = new ControlUiBridgeService();
    const control = fakeControl();
    bridge.registerWithControl(control);
    const requests: any[] = [];
    const detach = bridge.attach("ui-1", (request) => requests.push(request));
    const uiOps = control.surfaceHandlers.get("ui").ops;
    try {
      const cases: Array<[string, Record<string, unknown>, string]> = [
        [
          "ui.form.fill",
          { form: "settings.form:1", values: { title: "x", sessionPermission: "full" } },
          "sessionPermission",
        ],
        [
          "ui.form.submit",
          { form: "settings.form:1", values: { commandEnvFilter: [] } },
          "commandEnvFilter",
        ],
        [
          "ui.form.submit",
          { form: "sessionPermission", values: { title: "x" } },
          "sessionPermission",
        ],
        [
          "ui.action.trigger",
          { action: "settings.save", args: { hostControl: true } },
          "hostControl",
        ],
        [
          "ui.action.trigger",
          { action: "settings.save", args: { nested: { startWithComputer: true } } },
          "startWithComputer",
        ],
        [
          "ui.form.fill",
          { form: "settings.form:1", values: { closeToTray: true } },
          "closeToTray",
        ],
      ];
      for (const [op, args, key] of cases) {
        for (const invoke of [
          () => bridge.invoke(op, args, {}),
          () => uiOps[op](args, {}),
        ]) {
          const error = await invoke().catch((caught: unknown) => caught);
          expect(error, `${op} ${key}`).toMatchObject({
            name: "ControlError",
            controlCode: "POLICY_DENIED",
            details: {
              op,
              key,
              reasonCode: "PROTECTED_SETTING",
            },
          });
        }
      }
      expect(requests).toHaveLength(0);
    } finally {
      detach();
    }
  });

  it("routes storyboard adapter calls through the UI bridge and preserves session context", async () => {
    const bridge = new ControlUiBridgeService();
    const requests: any[] = [];
    bridge.attach("ui-1", (request) => requests.push(request));
    const adapter = bridge.createStoryboardAdapter();

    const pending = adapter.start(
      { title: "Tour", steps: [{ id: "one" }] },
      { controlSession: "cs-1" }
    );
    expect(requests[0].op).toBe("storyboard.start");
    expect(requests[0].args).toEqual({
      input: { title: "Tour", steps: [{ id: "one" }] },
      context: { controlSession: "cs-1" },
    });
    bridge.resolveResult({
      clientId: "ui-1",
      id: requests[0].id,
      ok: true,
      result: { run: { run: "sbr_1", rev: 1, status: "running" } },
    });
    await expect(pending).resolves.toMatchObject({ run: { run: "sbr_1" } });
  });
});
