import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  DESKTOP_ALL_GUARD_EFFECTS,
  DESKTOP_ALL_GUARD_REQUIRES_APPROVAL,
  DESKTOP_ALL_GUARD_RISKS,
  DESKTOP_ALL_OP_NAMES,
  DESKTOP_EVENT_NAMES,
  DESKTOP_EXTENDED_EVENT_NAMES,
  DESKTOP_EXTENDED_GUARD_EFFECTS,
  DESKTOP_EXTENDED_GUARD_REQUIRES_APPROVAL,
  DESKTOP_EXTENDED_GUARD_RISKS,
  DESKTOP_EXTENDED_OP_NAMES,
  DESKTOP_GUARD_EFFECTS,
  DESKTOP_GUARD_REQUIRES_APPROVAL,
  DESKTOP_GUARD_RISKS,
  DESKTOP_OP_NAMES,
  createDesktopSurfaceDescriptor,
  createExtendedDesktopSurfaceDescriptor,
  desktopGuardEffectFor,
  desktopGuardRequiresApproval,
  desktopGuardRiskFor,
  openSkyBundle,
  registerOpenSkySurface,
} from "../../src/index.js";
import {
  approvedDesktopSnapshot,
  brokerFrom,
  captureRejection,
  createFakeControl,
  createRecordingRunner,
  desktopHandler,
  type RecordingRunner,
} from "./support.js";

function createExtendedRunner(
  baseOptions: Parameters<typeof createRecordingRunner>[0] = {},
  overrides: Partial<RecordingRunner> = {}
): RecordingRunner & Record<string, any> {
  const runner = createRecordingRunner(baseOptions) as RecordingRunner &
    Record<string, any>;
  runner.controlsMap = vi.fn(async () => ({
    window: "Editor",
    controls: [
      {
        id: "1",
        role: "button",
        name: "Save",
        x: 10,
        y: 20,
        width: 100,
        height: 30,
        state: true,
      },
    ],
    truncated: false,
  }));
  runner.media = vi.fn(async (args: { action: string }) => ({
    action: args.action,
    ok: true,
  }));
  runner.transcribe = vi.fn(async (args: { language?: string }) => ({
    text: "hello",
    engine: "local",
    local: true,
    language: args.language ?? "auto",
  }));
  runner.diagnostics = vi.fn(async () => ({
    rows: [{ name: "Screen capture", ok: true, detail: "ok" }],
    permissions: { input: "ready", screen: "test", mic: "test" },
  }));
  runner.providers = vi.fn(async () => [
    { id: "openai", name: "OpenAI", defaultModel: "gpt-6.1-terra" },
  ]);
  Object.assign(runner, overrides);
  return runner;
}

function registerExtended(options: {
  runner?: any;
  snapshots?: Record<string, unknown>;
  deployment?: string;
  environment?: Record<string, string | undefined>;
} = {}) {
  const control = createFakeControl();
  const runner = options.runner ?? createExtendedRunner();
  const broker =
    options.snapshots !== undefined ? brokerFrom(options.snapshots) : undefined;
  const dispose = registerOpenSkySurface(control, {
    deployment: options.deployment ?? "local",
    environment: options.environment ?? {},
    runner,
    extended: true,
    ...(broker ? { brokerProvider: () => broker } : {}),
  });
  return { control, runner, broker, dispose };
}

function approvalContext(principal = "requester") {
  return { principal, approvalId: "ap-1", expectedRev: 0 };
}

describe("Extended desktop surface descriptor", () => {
  it("declares the thirteen operations and mark.emitted at version 2", () => {
    const extended = createExtendedDesktopSurfaceDescriptor();
    const viaOption = createDesktopSurfaceDescriptor({ extended: true });
    expect(extended).toEqual(viaOption);
    expect(extended.id).toBe("desktop");
    expect(extended.version).toBe(2);
    expect(extended.provider).toBe("opensky");
    expect(extended.tier).toBe("os");
    expect(extended.localDeploymentOnly).toBe(true);
    expect(extended.requiresDesktopSession).toBe(true);
    expect(Object.keys(extended.ops).sort()).toEqual(
      [...DESKTOP_ALL_OP_NAMES].sort()
    );
    expect(DESKTOP_OP_NAMES).toHaveLength(7);
    expect(DESKTOP_EXTENDED_OP_NAMES).toHaveLength(6);
    expect(DESKTOP_ALL_OP_NAMES).toHaveLength(13);
    for (const op of DESKTOP_OP_NAMES) {
      expect(extended.ops[op].version, op).toBe(1);
    }
    for (const op of DESKTOP_EXTENDED_OP_NAMES) {
      expect(extended.ops[op].version, op).toBe(2);
    }
    expect(DESKTOP_EXTENDED_EVENT_NAMES).toEqual(["mark.emitted"]);
    expect(Object.keys(extended.events).sort()).toEqual(
      [...DESKTOP_EVENT_NAMES, ...DESKTOP_EXTENDED_EVENT_NAMES].sort()
    );
    expect(extended.events["window.changed"].version).toBe(1);
    expect(extended.events["approval.requested"].version).toBe(1);
    expect(extended.events["mark.emitted"]).toMatchObject({
      version: 2,
      risk: "read",
      tier: "os",
      tags: ["os", "desktop"],
      payload: {
        type: "object",
        required: ["action"],
        properties: {
          action: { type: "string", enum: ["label", "box", "line"] },
        },
      },
    });
  });

  it("keeps the default v1 descriptor with seven ops and two events", () => {
    const v1 = createDesktopSurfaceDescriptor();
    expect(v1.version).toBe(1);
    expect(Object.keys(v1.ops).sort()).toEqual([...DESKTOP_OP_NAMES].sort());
    expect(Object.keys(v1.events).sort()).toEqual([...DESKTOP_EVENT_NAMES].sort());
    expect(v1.events["mark.emitted"]).toBeUndefined();
  });

  it("extends guard maps for every extended op with explicit approval requirements", () => {
    expect(DESKTOP_EXTENDED_GUARD_EFFECTS).toEqual({
      "desktop.controls.map": "observe",
      "desktop.media.capture": "media",
      "desktop.voice.transcribe": "observe",
      "desktop.diagnostics.check": "read",
      "desktop.providers.describe": "read",
      "desktop.workflow.validate": "read",
    });
    expect(DESKTOP_EXTENDED_GUARD_RISKS).toEqual({
      "desktop.controls.map": "guarded",
      "desktop.media.capture": "os",
      "desktop.voice.transcribe": "guarded",
      "desktop.diagnostics.check": "read",
      "desktop.providers.describe": "read",
      "desktop.workflow.validate": "read",
    });
    expect(DESKTOP_EXTENDED_GUARD_REQUIRES_APPROVAL).toEqual({
      "desktop.controls.map": true,
      "desktop.media.capture": true,
      "desktop.voice.transcribe": false,
      "desktop.diagnostics.check": false,
      "desktop.providers.describe": false,
      "desktop.workflow.validate": false,
    });
    expect(DESKTOP_ALL_GUARD_EFFECTS).toEqual({
      ...DESKTOP_GUARD_EFFECTS,
      ...DESKTOP_EXTENDED_GUARD_EFFECTS,
    });
    expect(DESKTOP_ALL_GUARD_RISKS).toEqual({
      ...DESKTOP_GUARD_RISKS,
      ...DESKTOP_EXTENDED_GUARD_RISKS,
    });
    expect(DESKTOP_ALL_GUARD_REQUIRES_APPROVAL).toEqual({
      ...DESKTOP_GUARD_REQUIRES_APPROVAL,
      ...DESKTOP_EXTENDED_GUARD_REQUIRES_APPROVAL,
    });
    expect(Object.keys(DESKTOP_ALL_GUARD_EFFECTS)).toHaveLength(13);
    expect(desktopGuardEffectFor("desktop.controls.map")).toBe("observe");
    expect(desktopGuardRiskFor("desktop.controls.map")).toBe("guarded");
    expect(desktopGuardRequiresApproval("desktop.controls.map")).toBe(true);
    expect(desktopGuardEffectFor("desktop.media.capture")).toBe("media");
    expect(desktopGuardRiskFor("desktop.media.capture")).toBe("os");
    expect(desktopGuardRequiresApproval("desktop.media.capture")).toBe(true);
    for (const op of [
      "desktop.voice.transcribe",
      "desktop.diagnostics.check",
      "desktop.providers.describe",
      "desktop.workflow.validate",
    ] as const) {
      expect(desktopGuardRequiresApproval(op), op).toBe(false);
    }
  });

  it("keeps screen observation as the only fallback-capable operation", () => {
    const extended = createExtendedDesktopSurfaceDescriptor();
    const withFallback = Object.entries(extended.ops)
      .filter(([, descriptor]) => descriptor.fallback === true)
      .map(([name]) => name);
    expect(withFallback).toEqual(["desktop.screen.observe"]);
    expect(extended.localDeploymentOnly).toBe(true);
    expect(extended.requiresDesktopSession).toBe(true);
  });
});

describe("Extended OpenSky surface registration", () => {
  it("registers all thirteen handlers, guard maps and mark.emitted when extended", () => {
    const { control, runner, dispose } = registerExtended();
    try {
      const surface = control.surfaces.get("desktop")!;
      expect(surface.descriptor.version).toBe(2);
      expect(Object.keys(surface.descriptor.ops).sort()).toEqual(
        [...DESKTOP_ALL_OP_NAMES].sort()
      );
      expect(Object.keys(surface.handlers.ops).sort()).toEqual(
        [...DESKTOP_ALL_OP_NAMES].sort()
      );
      expect(Object.keys(surface.descriptor.events).sort()).toEqual(
        ["approval.requested", "mark.emitted", "window.changed"]
      );
      expect(surface.handlers.events["mark.emitted"]({ action: "label" })).toEqual({
        action: "label",
      });
      expect(surface.descriptor.ops["desktop.controls.map"].requiresApproval).toBe(
        true
      );
      expect(surface.descriptor.ops["desktop.media.capture"].requiresApproval).toBe(
        true
      );
      for (const op of [
        "desktop.voice.transcribe",
        "desktop.diagnostics.check",
        "desktop.providers.describe",
        "desktop.workflow.validate",
      ]) {
        expect(surface.descriptor.ops[op].requiresApproval, op).toBeUndefined();
      }
    } finally {
      dispose();
    }
    expect(runner.dispose).toHaveBeenCalledTimes(1);
    expect(control.hasSurface("desktop")).toBe(false);
  });


  it("keeps default registration at v1 when extended is not requested", () => {
    const control = createFakeControl();
    const runner = createExtendedRunner();
    const dispose = registerOpenSkySurface(control, {
      deployment: "local",
      environment: {},
      runner,
    });
    try {
      const surface = control.surfaces.get("desktop")!;
      expect(surface.descriptor.version).toBe(1);
      expect(Object.keys(surface.descriptor.ops).sort()).toEqual(
        [...DESKTOP_OP_NAMES].sort()
      );
      expect(Object.keys(surface.handlers.ops).sort()).toEqual(
        [...DESKTOP_OP_NAMES].sort()
      );
      expect(Object.keys(surface.handlers.ops)).toHaveLength(7);
      expect(Object.keys(surface.descriptor.events).sort()).toEqual(
        [...DESKTOP_EVENT_NAMES].sort()
      );
    } finally {
      dispose();
    }
  });

  it("registers the extended surface through the bundle with the platform runner", () => {
    const control = createFakeControl();
    const effect = vi.fn();
    openSkyBundle.register({
      control,
      config: {},
      effect,
    });
    try {
      const surface = control.surfaces.get("desktop")!;
      expect(surface.descriptor.version).toBe(2);
      expect(Object.keys(surface.descriptor.ops)).toHaveLength(13);
      expect(surface.descriptor.events["mark.emitted"]).toBeDefined();
      expect(effect).toHaveBeenCalledWith(expect.any(Function));
      for (const op of DESKTOP_EXTENDED_OP_NAMES) {
        expect(Object.keys(surface.handlers.ops), op).toContain(op);
      }
    } finally {
      effect.mock.calls.forEach(([dispose]) => dispose());
    }
  });

  it("runs non-approval extended ops without an approval id", async () => {
    const { control, runner, dispose } = registerExtended();
    try {
      const transcribe = await desktopHandler(control, "desktop.voice.transcribe")(
        { audioBase64: "aGVsbG8=" },
        {}
      );
      expect(transcribe).toEqual({
        text: "hello",
        engine: "local",
        local: true,
        language: "auto",
      });
      expect(runner.transcribe).toHaveBeenCalledWith(
        { audioBase64: "aGVsbG8=", language: "auto", engine: "local" },
        expect.objectContaining({ target: "voice", expectedRev: 0 })
      );

      const diagnostics = await desktopHandler(
        control,
        "desktop.diagnostics.check"
      )({ voice: "off", restricted: true }, {});
      expect(diagnostics.rows).toHaveLength(1);
      expect(runner.diagnostics).toHaveBeenCalledWith(
        { voice: "off", restricted: true },
        expect.objectContaining({ target: "desktop" })
      );

      const providers = await desktopHandler(
        control,
        "desktop.providers.describe"
      )({}, {});
      expect(providers).toEqual({
        providers: [
          { id: "openai", name: "OpenAI", defaultModel: "gpt-6.1-terra" },
        ],
      });
      expect(runner.providers).toHaveBeenCalledWith(
        expect.objectContaining({ target: "providers" })
      );
    } finally {
      dispose();
    }
  });

  it("validates workflows locally for v1 and v2 without invoking runner input", async () => {
    const { control, runner, dispose } = registerExtended();
    try {
      const v2 = await desktopHandler(control, "desktop.workflow.validate")(
        { lines: ["click {{target}}", "type {{query}}", "wait for selected Save"] },
        {}
      );
      expect(v2).toMatchObject({
        valid: true,
        version: 2,
        fields: ["target", "query"],
        usesStates: true,
      });
      expect(v2.steps[2]).toMatchObject({
        action: "wait for",
        text: "Save",
        condition: { roles: ["tab", "radio"], value: true },
      });

      const v1 = await desktopHandler(control, "desktop.workflow.validate")(
        { lines: ["wait for selected Save"], version: 1 },
        {}
      );
      expect(v1).toMatchObject({
        valid: true,
        version: 1,
        fields: [],
        usesStates: false,
      });
      expect(v1.steps[0]).toMatchObject({
        action: "wait for",
        text: "selected Save",
      });
      expect(v1.steps[0].condition).toBeUndefined();
      expect(runner.inputBatch).not.toHaveBeenCalled();

      for (const args of [
        {},
        { lines: [] },
        { lines: Array.from({ length: 9 }, () => "wait") },
        { lines: [42] },
        { lines: ["wait"], version: 3 },
        { lines: ["wait"], version: 1.5 },
      ]) {
        const failure = await captureRejection(() =>
          desktopHandler(control, "desktop.workflow.validate")(args, {})
        );
        expect(failure.controlCode, JSON.stringify(args)).toBe("VALIDATION");
      }
      const unknown = await captureRejection(() =>
        desktopHandler(control, "desktop.workflow.validate")(
          { lines: ["banana"] },
          {}
        )
      );
      expect(unknown.message).toMatch(/Unknown workflow step/);
    } finally {
      dispose();
    }
  });

  it("gates controls.map and media behind approved bindings and consumes once", async () => {
    const runner = createExtendedRunner();
    const controlsArgs = {};
    const mediaArgs = {
      action: "copy_region",
      x: 10,
      y: 20,
      w: 100,
      h: 50,
    };
    const snapshots = {
      "ap-controls": approvedDesktopSnapshot({
        op: "desktop.controls.map",
        args: controlsArgs,
        target: "screen",
      }),
      "ap-media": approvedDesktopSnapshot({
        op: "desktop.media.capture",
        args: mediaArgs,
        target: "screen",
      }),
    };
    const { control, dispose } = registerExtended({ runner, snapshots });
    try {
      for (const op of ["desktop.controls.map", "desktop.media.capture"]) {
        const failure = await captureRejection(() =>
          desktopHandler(control, op)(op === "desktop.controls.map" ? controlsArgs : mediaArgs, {
            principal: "requester",
          })
        );
        expect(failure.controlCode, op).toBe("APPROVAL_REQUIRED");
        expect(failure.details, op).toMatchObject({
          op,
          surface: "desktop",
          target: "screen",
          approvalRequired: true,
        });
      }
      expect(runner.controlsMap).not.toHaveBeenCalled();
      expect(runner.media).not.toHaveBeenCalled();

      const controlResult = await desktopHandler(
        control,
        "desktop.controls.map"
      )(controlsArgs, {
        principal: "requester",
        approvalId: "ap-controls",
      });
      expect(controlResult).toMatchObject({ window: "Editor", untrusted: true });
      expect(runner.controlsMap).toHaveBeenCalledTimes(1);

      const mediaResult = await desktopHandler(
        control,
        "desktop.media.capture"
      )(mediaArgs, {
        principal: "requester",
        approvalId: "ap-media",
      });
      expect(mediaResult).toEqual({ action: "copy_region", ok: true });
      expect(runner.media).toHaveBeenCalledWith(
        mediaArgs,
        expect.objectContaining({ target: "screen", expectedRev: 0 })
      );

      const reused = await captureRejection(() =>
        desktopHandler(control, "desktop.media.capture")(mediaArgs, {
          principal: "requester",
          approvalId: "ap-media",
        })
      );
      expect(reused.controlCode).toBe("APPROVAL_DENIED");
      expect(reused.message).toMatch(/already used/);
      expect(runner.media).toHaveBeenCalledTimes(1);
    } finally {
      dispose();
    }
  });

  it("denies self-approval, binding drift, target drift and missing approval ids for new ops", async () => {
    const mediaArgs = { action: "copy_region", w: 10, h: 10 };
    const snapshots = {
      self: approvedDesktopSnapshot({
        op: "desktop.media.capture",
        args: mediaArgs,
        target: "screen",
        principal: "requester",
        actor: "requester",
      }),
      wrongArgs: approvedDesktopSnapshot({
        op: "desktop.media.capture",
        args: { action: "copy_region", w: 20, h: 20 },
        target: "screen",
      }),
      wrongTarget: approvedDesktopSnapshot({
        op: "desktop.controls.map",
        args: { windowId: "w1" },
        target: "screen",
      }),
      approved: approvedDesktopSnapshot({
        op: "desktop.media.capture",
        args: mediaArgs,
        target: "screen",
      }),
    };
    const runner = createExtendedRunner({ inspectRev: 1 });
    const { control, dispose } = registerExtended({ runner, snapshots });
    try {
      const self = await captureRejection(() =>
        desktopHandler(control, "desktop.media.capture")(mediaArgs, {
          principal: "requester",
          approvalId: "self",
        })
      );
      expect(self.controlCode).toBe("APPROVAL_DENIED");
      expect(self.message).toMatch(/self-approval is not allowed/);

      const wrongArgs = await captureRejection(() =>
        desktopHandler(control, "desktop.media.capture")(mediaArgs, {
          principal: "requester",
          approvalId: "wrongArgs",
        })
      );
      expect(wrongArgs.controlCode).toBe("APPROVAL_DENIED");
      expect(wrongArgs.message).toMatch(/does not match these arguments/);

      const wrongTarget = await captureRejection(() =>
        desktopHandler(control, "desktop.controls.map")(
          { windowId: "w1" },
          { principal: "requester", approvalId: "wrongTarget" }
        )
      );
      expect(wrongTarget.controlCode).toBe("APPROVAL_DENIED");
      expect(wrongTarget.message).toMatch(/does not match this target/);

      const drift = await captureRejection(() =>
        desktopHandler(control, "desktop.media.capture")(mediaArgs, {
          principal: "requester",
          approvalId: "approved",
        })
      );
      expect(drift.controlCode).toBe("APPROVAL_DENIED");
      expect(drift.message).toMatch(/target changed after approval/);
      expect(runner.media).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("applies host gates to extended ops before approval or validation", async () => {
    const failures: Array<[string, any]> = [];
    const headless = registerExtended({
      runner: createExtendedRunner({ probe: { available: false, desktopSession: false } } as any),
    });
    try {
      failures.push([
        "headless",
        await captureRejection(() =>
          desktopHandler(headless.control, "desktop.providers.describe")({}, {})
        ),
      ]);
    } finally {
      headless.dispose();
    }
    const noSession = registerExtended({
      runner: createExtendedRunner({ probe: { available: true, desktopSession: false } } as any),
    });
    try {
      failures.push([
        "no-session",
        await captureRejection(() =>
          desktopHandler(noSession.control, "desktop.diagnostics.check")({}, {})
        ),
      ]);
    } finally {
      noSession.dispose();
    }
    const remote = registerExtended({ deployment: "ci" });
    try {
      failures.push([
        "remote",
        await captureRejection(() =>
          desktopHandler(remote.control, "desktop.media.capture")(
            { action: "copy_region" },
            {}
          )
        ),
      ]);
    } finally {
      remote.dispose();
    }
    expect(failures.map(([, error]) => error.controlCode)).toEqual([
      "CAPABILITY_UNAVAILABLE",
      "DESKTOP_SESSION_REQUIRED",
      "LOCAL_DEPLOYMENT_REQUIRED",
    ]);
  });
});

describe("Extended op argument validation and sanitization", () => {
  it("marks OpenSky-shaped input batches truncated after a mutating click", async () => {
    const runner = createExtendedRunner();
    const input = {
      actions: [
        { type: "click", action: "click", x: 100, y: 100, effect: "none" },
        { type: "click", action: "click", x: 200, y: 200, effect: "none" },
      ],
    };
    const { control, dispose } = registerExtended({
      runner,
      snapshots: {
        "ap-1": approvedDesktopSnapshot({
          op: "desktop.input.batch",
          args: input,
          target: "desktop",
        }),
      },
    });
    try {
      const result = await desktopHandler(control, "desktop.input.batch")(
        input,
        approvalContext()
      );
      expect(runner.inputBatch).toHaveBeenCalledWith(
        {
          actions: [
            { type: "click", action: "click", x: 100, y: 100, effect: "none" },
          ],
        },
        expect.objectContaining({ target: "desktop" })
      );
      expect(result).toMatchObject({ sent: true, truncated: true });
      expect(result.note).toMatch(/Step 2 and later were not sent/);
    } finally {
      dispose();
    }
  });

  it("accepts OpenSky-shaped input batches whose steps use action without type", async () => {
    const runner = createExtendedRunner();
    const input = {
      actions: [
        { action: "click", x: 100, y: 100, effect: "none" },
        { action: "click", x: 200, y: 200, effect: "none" },
      ],
    };
    const { control, dispose } = registerExtended({
      runner,
      snapshots: {
        "ap-1": approvedDesktopSnapshot({
          op: "desktop.input.batch",
          args: input,
          target: "desktop",
        }),
      },
    });
    try {
      const result = await desktopHandler(control, "desktop.input.batch")(
        input,
        approvalContext()
      );
      expect(result).toMatchObject({ sent: true, truncated: true });
      expect(runner.inputBatch).toHaveBeenCalledWith(
        { actions: [{ action: "click", x: 100, y: 100, effect: "none" }] },
        expect.objectContaining({ target: "desktop" })
      );
    } finally {
      dispose();
    }
  });

  it("passes through non-OpenSky input actions and rejects invalid OpenSky batches", async () => {
    const runner = createExtendedRunner();
    const passThrough = { actions: [{ type: "key", key: "a" }] };
    const invalidInput = { actions: [{ type: "click", action: "teleport" }] };
    const { control, dispose } = registerExtended({
      runner,
      snapshots: {
        "ap-pass": approvedDesktopSnapshot({
          op: "desktop.input.batch",
          args: passThrough,
          target: "desktop",
        }),
        "ap-invalid": approvedDesktopSnapshot({
          op: "desktop.input.batch",
          args: invalidInput,
          target: "desktop",
        }),
      },
    });
    try {
      const result = await desktopHandler(control, "desktop.input.batch")(
        passThrough,
        { principal: "requester", approvalId: "ap-pass" }
      );
      expect(result).toEqual({ sent: true });
      expect(runner.inputBatch).toHaveBeenCalledWith(
        passThrough,
        expect.objectContaining({ target: "desktop" })
      );

      const failure = await captureRejection(() =>
        desktopHandler(control, "desktop.input.batch")(invalidInput, {
          principal: "requester",
          approvalId: "ap-invalid",
        })
      );
      expect(failure.message).toMatch(/Unsupported action/);
    } finally {
      dispose();
    }
  });

  it("sanitizes controls snapshots and caps them at 512 rows", async () => {
    const runner = createExtendedRunner();
    runner.controlsMap.mockResolvedValueOnce({
      window: "Editor",
      controls: [
        {
          id: 1,
          role: "button",
          name: "Save",
          x: 10,
          y: 20,
          width: 100,
          height: 30,
          state: true,
          extra: "drop-me",
        },
        {
          id: "2",
          role: "button",
          name: "you@example.com",
          x: 0,
          y: 0,
          width: 10,
          height: 10,
        },
        {
          id: "3",
          role: "link",
          name: "  Docs   page ",
          x: 5,
          y: 5,
          width: 20,
          height: 20,
        },
      ],
      truncated: false,
      secret: "drop-me-too",
    });
    const args = {};
    const { control, dispose } = registerExtended({
      runner,
      snapshots: {
        "ap-1": approvedDesktopSnapshot({
          op: "desktop.controls.map",
          args,
          target: "screen",
        }),
      },
    });
    try {
      const result = await desktopHandler(control, "desktop.controls.map")(
        args,
        approvalContext()
      );
      expect(result).toEqual({
        window: "Editor",
        untrusted: true,
        truncated: false,
        controls: [
          {
            id: "1",
            role: "button",
            name: "Save",
            x: 10,
            y: 20,
            width: 100,
            height: 30,
            state: true,
          },
          {
            id: "2",
            role: "button",
            name: "",
            x: 0,
            y: 0,
            width: 10,
            height: 10,
          },
          {
            id: "3",
            role: "link",
            name: "Docs page",
            x: 5,
            y: 5,
            width: 20,
            height: 20,
          },
        ],
      });
      expect(JSON.stringify(result)).not.toMatch(/drop-me|secret/);
    } finally {
      dispose();
    }
  });

  it("coerces non-finite geometry and strips control characters from ids and window", async () => {
    const runner = createExtendedRunner();
    runner.controlsMap.mockResolvedValueOnce({
      window: "Editor\u0007Window",
      controls: [
        {
          id: "bad\u0000id",
          role: "button\u0008",
          name: "Save",
          x: Number.NaN,
          y: Number.POSITIVE_INFINITY,
          width: Number.NEGATIVE_INFINITY,
          height: Number.NaN,
        },
      ],
      truncated: false,
    });
    const { control, dispose } = registerExtended({
      runner,
      snapshots: {
        "ap-1": approvedDesktopSnapshot({
          op: "desktop.controls.map",
          args: {},
          target: "screen",
        }),
      },
    });
    try {
      const result = await desktopHandler(control, "desktop.controls.map")(
        {},
        approvalContext()
      );
      expect(result.window).toBe("");
      expect(result.controls).toEqual([
        {
          id: "badid",
          role: "button",
          name: "Save",
          x: 0,
          y: 0,
          width: 0,
          height: 0,
        },
      ]);
      expect(result.untrusted).toBe(true);
    } finally {
      dispose();
    }
  });

  it("caps oversized control snapshots and flags truncation", async () => {
    const runner = createExtendedRunner();
    const controls = Array.from({ length: 600 }, (_, index) => ({
      id: `c${index}`,
      role: "button",
      name: `Button ${index}`,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    }));
    runner.controlsMap.mockResolvedValueOnce({
      window: "Editor",
      controls,
      truncated: false,
    });
    const { control, dispose } = registerExtended({
      runner,
      snapshots: {
        "ap-1": approvedDesktopSnapshot({
          op: "desktop.controls.map",
          args: {},
          target: "screen",
        }),
      },
    });
    try {
      const result = await desktopHandler(control, "desktop.controls.map")(
        {},
        approvalContext()
      );
      expect(result.controls).toHaveLength(512);
      expect(result.truncated).toBe(true);
      expect(result.untrusted).toBe(true);
    } finally {
      dispose();
    }
  });

  it("reports CAPABILITY_UNAVAILABLE when extended runner methods are missing", async () => {
    const base = createRecordingRunner() as RecordingRunner & Record<string, any>;
    const mediaArgs = { action: "copy_region" };
    const { control, dispose } = registerExtended({
      runner: base,
      snapshots: {
        "ap-controls": approvedDesktopSnapshot({
          op: "desktop.controls.map",
          args: {},
          target: "screen",
        }),
        "ap-media": approvedDesktopSnapshot({
          op: "desktop.media.capture",
          args: mediaArgs,
          target: "screen",
        }),
      },
    });
    try {
      const controls = await captureRejection(() =>
        desktopHandler(control, "desktop.controls.map")({}, {
          principal: "requester",
          approvalId: "ap-controls",
        })
      );
      expect(controls.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(controls.message).toMatch(/cannot read controls/);

      const media = await captureRejection(() =>
        desktopHandler(control, "desktop.media.capture")(mediaArgs, {
          principal: "requester",
          approvalId: "ap-media",
        })
      );
      expect(media.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(media.message).toMatch(/cannot capture media/);

      const transcribe = await captureRejection(() =>
        desktopHandler(control, "desktop.voice.transcribe")(
          { audioBase64: "aGVsbG8=" },
          {}
        )
      );
      expect(transcribe.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(transcribe.message).toMatch(/Local transcription is unavailable/);

      const diagnostics = await captureRejection(() =>
        desktopHandler(control, "desktop.diagnostics.check")({}, {})
      );
      expect(diagnostics.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(diagnostics.message).toMatch(/diagnostics are unavailable/);

      const providers = await captureRejection(() =>
        desktopHandler(control, "desktop.providers.describe")({}, {})
      );
      expect(providers.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(providers.message).toMatch(/provider descriptors are unavailable/);
    } finally {
      dispose();
    }
  });

  it("validates media arguments and rejects cloud transcription results", async () => {
    const runner = createExtendedRunner();
    const cases: Array<Record<string, unknown>> = [
      { action: "bogus" },
      { action: "record" },
      { action: "record", seconds: 16 },
      { action: "record", seconds: 0 },
      { action: "record", seconds: 1.5 },
      { action: "copy_region", x: 1001 },
      { action: "copy_region", w: 0 },
      { action: "copy_region", h: 1001 },
    ];
    const snapshots: Record<string, unknown> = {};
    cases.forEach((args, index) => {
      snapshots[`ap-${index}`] = approvedDesktopSnapshot({
        op: "desktop.media.capture",
        args,
        target: "screen",
      });
    });
    const { control, dispose } = registerExtended({ runner, snapshots });
    try {
      for (const [index, args] of cases.entries()) {
        const failure = await captureRejection(() =>
          desktopHandler(control, "desktop.media.capture")(args, {
            principal: "requester",
            approvalId: `ap-${index}`,
          })
        );
        expect(failure.controlCode, JSON.stringify(args)).toBe("VALIDATION");
      }
      expect(runner.media).not.toHaveBeenCalled();

      const cloudEngine = await captureRejection(() =>
        desktopHandler(control, "desktop.voice.transcribe")(
          { audioBase64: "aGVsbG8=", engine: "cloud" },
          {}
        )
      );
      expect(cloudEngine.message).toMatch(/Only the local transcription engine/);

      runner.transcribe.mockResolvedValueOnce({
        text: "hello",
        engine: "cloud",
        local: false,
      });
      const cloudResult = await captureRejection(() =>
        desktopHandler(control, "desktop.voice.transcribe")(
          { audioBase64: "aGVsbG8=" },
          {}
        )
      );
      expect(cloudResult.message).toMatch(/Cloud transcription fallback is not allowed/);

      const invalidVoice = await captureRejection(() =>
        desktopHandler(control, "desktop.diagnostics.check")(
          { voice: "bogus" },
          {}
        )
      );
      expect(invalidVoice.controlCode).toBe("VALIDATION");
    } finally {
      dispose();
    }
  });

  it("rejects invalid transcription inputs before calling the runner", async () => {
    const runner = createExtendedRunner();
    const { control, dispose } = registerExtended({ runner });
    try {
      for (const args of [
        {},
        { audioBase64: "" },
        { audioBase64: "aGVsbG8=", engine: "cloud" },
        { audioBase64: "aGVsbG8=", language: "english" },
      ]) {
        const failure = await captureRejection(() =>
          desktopHandler(control, "desktop.voice.transcribe")(args, {})
        );
        expect(failure, JSON.stringify(args)).toBeDefined();
      }
      expect(runner.transcribe).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});
