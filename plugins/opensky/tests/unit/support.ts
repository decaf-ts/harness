import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { vi } from "vitest";
import {
  DCP_VERSION,
  createDefaultPolicy,
  type ControlPolicy,
} from "@decaf-ts/integrations/control";
import { HarnessError } from "../../../../src/shared/errors.js";
import { ControlService } from "../../../control/src/backend/services/ControlService.js";
import { ControlAuditService } from "../../../control/src/backend/services/ControlAuditService.js";
import { registerBuiltinProviders } from "../../../control/src/backend/providers/index.js";
import type {
  DesktopRunner,
  DesktopRunnerProbe,
} from "../../src/shared/contracts.js";

void ControlAuditService;

export class TestAssertionError extends HarnessError {
  constructor(message: string) {
    super(message, "TestAssertionError", 500);
  }
}

export async function captureRejection(
  action: () => Promise<unknown>
): Promise<any> {
  try {
    await action();
  } catch (error: unknown) {
    return error;
  }
  throw new TestAssertionError("Expected the call to reject");
}

export function captureThrow(action: () => unknown): any {
  try {
    action();
  } catch (error: unknown) {
    return error;
  }
  throw new TestAssertionError("Expected the call to throw");
}

export interface HostStub {
  restore(): void;
}

export function stubHostServices(values: Record<string, unknown>): HostStub {
  const original = Service.get.bind(Service);
  const spy = vi.spyOn(Service, "get").mockImplementation(((
    key: unknown,
    ...args: unknown[]
  ) => {
    if (
      typeof key === "string" &&
      Object.prototype.hasOwnProperty.call(values, key)
    ) {
      const value = values[key];
      if (value === undefined || value === null) {
        throw new HarnessError(
          `No Service found for ${key}`,
          "ServiceUnavailableError",
          503
        );
      }
      if (value instanceof Error) throw value;
      return value;
    }
    return (original as (...entries: unknown[]) => unknown)(key, ...args);
  }) as typeof Service.get);
  return {
    restore(): void {
      spy.mockRestore();
    },
  };
}

export interface ControlHarness {
  control: ControlService;
  dispose(): void;
}

export function createControlHarness(
  options: {
    environment?: Record<string, string | undefined>;
    config?: Readonly<Record<string, unknown>>;
    harnessHome?: string;
    bus?: { dispatch(event: string, payload: unknown): Promise<unknown> };
  } = {}
): ControlHarness {
  const control = new ControlService();
  control.configure({
    environment: options.environment ?? {},
    config: options.config ?? {},
    ...(options.harnessHome ? { harnessHome: options.harnessHome } : {}),
    ...(options.bus ? { bus: options.bus } : {}),
    context: undefined,
  });
  const disposeProviders = registerBuiltinProviders(control);
  let disposed = false;
  return {
    control,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      disposeProviders();
      control.deactivate();
    },
  };
}

export function createBareControl(): ControlService {
  return new ControlService();
}

export function allowAllPolicy(): ControlPolicy {
  return {
    policyRev: "pv_test_allow_all",
    defaultProfile: "test",
    profiles: [
      {
        id: "test",
        mode: "allowlist",
        allow: ["*"],
        deny: [],
        channels: {
          tool: { allow: ["*"], deny: [] },
          command: { allow: ["*"], deny: [] },
          voice: { allow: ["*"], deny: [] },
        },
      },
    ],
  };
}

export function desktopAllowPolicy(allow: string[]): ControlPolicy {
  return createDefaultPolicy({
    policyRev: "pv_test_desktop_allow",
    allow,
    deny: [],
  });
}

export async function executeControl(
  control: ControlService,
  envelope: Record<string, unknown>,
  context: Record<string, unknown> = {}
): Promise<Record<string, any>> {
  return (await control.execute(
    { v: DCP_VERSION, kind: "execute", ...envelope },
    { principal: "tester", channel: "tool", ...context }
  )) as Record<string, any>;
}

export interface RecordingRunner extends DesktopRunner {
  probe: ReturnType<typeof vi.fn>;
  listWindows: ReturnType<typeof vi.fn>;
  focusWindow: ReturnType<typeof vi.fn>;
  switchWindow: ReturnType<typeof vi.fn>;
  openWindow: ReturnType<typeof vi.fn>;
  openApp: ReturnType<typeof vi.fn>;
  observeScreen: ReturnType<typeof vi.fn>;
  inputBatch: ReturnType<typeof vi.fn>;
  inspectTarget?: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

export function createRecordingRunner(
  options: {
    probe?: Partial<DesktopRunnerProbe>;
    observation?: unknown;
    includeInspectTarget?: boolean;
    inspectRev?: number;
    inspectFound?: boolean;
  } = {}
): RecordingRunner {
  const probe: DesktopRunnerProbe = {
    available: true,
    desktopSession: true,
    ...(options.probe ?? {}),
  };
  const runner: RecordingRunner = {
    probe: vi.fn(async () => ({ ...probe })),
    listWindows: vi.fn(async () => [{ id: "w1", title: "Main" }]),
    focusWindow: vi.fn(async () => ({ focused: true })),
    switchWindow: vi.fn(async () => ({ switched: true })),
    openWindow: vi.fn(async () => ({ opened: true })),
    openApp: vi.fn(async () => ({ launched: true })),
    observeScreen: vi.fn(
      async () => options.observation ?? { text: "screen text" }
    ),
    inputBatch: vi.fn(async () => ({ sent: true })),
    dispose: vi.fn(),
  };
  if (options.includeInspectTarget !== false) {
    runner.inspectTarget = vi.fn(async (target: string) =>
      options.inspectFound === false
        ? undefined
        : { target, rev: options.inspectRev ?? 0 }
    );
  }
  return runner;
}

export function runnerMethodFor(op: string): keyof RecordingRunner {
  switch (op) {
    case "desktop.window.list":
      return "listWindows";
    case "desktop.window.focus":
      return "focusWindow";
    case "desktop.window.switch":
      return "switchWindow";
    case "desktop.window.open":
      return "openWindow";
    case "desktop.app.open":
      return "openApp";
    case "desktop.screen.observe":
      return "observeScreen";
    case "desktop.input.batch":
      return "inputBatch";
    default:
      throw new TestAssertionError(`unknown desktop op ${op}`);
  }
}

export const RUNNER_METHODS: ReadonlyArray<
  | "listWindows"
  | "focusWindow"
  | "switchWindow"
  | "openWindow"
  | "openApp"
  | "observeScreen"
  | "inputBatch"
> = [
  "listWindows",
  "focusWindow",
  "switchWindow",
  "openWindow",
  "openApp",
  "observeScreen",
  "inputBatch",
];

export interface FakeControlSurface {
  descriptor: any;
  handlers: any;
}

export function createFakeControl(): {
  registerSurface: ReturnType<typeof vi.fn>;
  unregisterSurface: ReturnType<typeof vi.fn>;
  hasSurface: (id: string) => boolean;
  listSurfaces: () => string[];
  surfaces: Map<string, FakeControlSurface>;
} {
  const surfaces = new Map<string, FakeControlSurface>();
  const registerSurface = vi.fn((descriptor: any, handlers: any) => {
    surfaces.set(descriptor.id, { descriptor, handlers });
    return () => {
      if (surfaces.get(descriptor.id)?.descriptor === descriptor) {
        surfaces.delete(descriptor.id);
      }
    };
  });
  return {
    registerSurface,
    unregisterSurface: vi.fn((id: string) => surfaces.delete(id)),
    hasSurface: (id: string) => surfaces.has(id),
    listSurfaces: () => [...surfaces.keys()],
    surfaces,
  };
}

export function desktopHandler(
  control: ReturnType<typeof createFakeControl>,
  op: string
): (args: Record<string, unknown>, context: Record<string, unknown>) => Promise<unknown> {
  const surface = control.surfaces.get("desktop");
  if (!surface) {
    throw new TestAssertionError("desktop surface is not registered");
  }
  const handler = surface.handlers?.ops?.[op];
  if (typeof handler !== "function") {
    throw new TestAssertionError(`desktop handler ${op} is not registered`);
  }
  return handler;
}

export function approvedDesktopSnapshot(request: {
  op: string;
  args: Record<string, unknown>;
  target: string;
  rev?: number;
  principal?: string;
  actor?: string;
  status?: string;
}): Record<string, unknown> {
  return {
    status: request.status ?? "approved",
    request: {
      principal: request.principal ?? "requester",
      args: {
        surface: "desktop",
        op: request.op,
        target: request.target,
        rev: request.rev ?? 0,
        args: request.args,
      },
    },
    decision: { actor: request.actor ?? "human-approver" },
  };
}

export function brokerFrom(
  snapshots: Record<string, unknown>
): { get: ReturnType<typeof vi.fn> } {
  return {
    get: vi.fn(async (id: string) => snapshots[id]),
  };
}
