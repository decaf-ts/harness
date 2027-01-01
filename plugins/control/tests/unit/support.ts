import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { vi } from "vitest";
import {
  DCP_VERSION,
  createDefaultPolicy,
  type ControlPolicy,
} from "@decaf-ts/integrations/control";
import { HarnessError } from "../../../../src/shared/errors.js";
import { ControlService } from "../../src/backend/services/ControlService.js";
import { ControlAuditService } from "../../src/backend/services/ControlAuditService.js";
import { registerBuiltinProviders } from "../../src/backend/providers/index.js";
import { registerControlCommands } from "../../src/backend/commands/index.js";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry.js";
import { CommandRegistry } from "../../../../src/backend/plugins/commands/CommandRegistry.js";
import { CommandDispatcherService } from "../../../../src/backend/server/services/CommandDispatcherService.js";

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

export function createControl(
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

export function allowAllPolicy(
  overrides: Partial<ControlPolicy> = {}
): ControlPolicy {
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
    ...overrides,
  };
}

export function denyPolicy(...denied: string[]): ControlPolicy {
  return createDefaultPolicy({
    policyRev: "pv_test_deny",
    allow: ["*"],
    deny: denied,
    commandAllow: ["*"],
    commandDeny: denied,
    voiceAllow: ["*"],
    voiceDeny: ["desktop.*", ...denied],
  });
}

export interface ApprovalBindingInput {
  surface?: string;
  op?: string;
  args?: Record<string, unknown>;
  target?: string | null;
  channel?: string;
  principal?: string;
}

export function approvalBinding(
  input: ApprovalBindingInput = {}
): Record<string, unknown> {
  const binding: Record<string, unknown> = {};
  if ("surface" in input) binding.surface = input.surface;
  else binding.surface = "workflow";
  if ("op" in input) binding.op = input.op;
  else binding.op = "workflow.publish";
  if ("args" in input) binding.args = input.args;
  else binding.args = {};
  if ("target" in input) binding.target = input.target;
  else binding.target = null;
  if ("channel" in input) binding.channel = input.channel;
  else binding.channel = "tool";
  if ("principal" in input) binding.principal = input.principal;
  else binding.principal = "tester";
  return binding;
}

export function approvedSnapshot(
  binding: Record<string, unknown>,
  options: { actor?: string | null; status?: string } = {}
): Record<string, any> {
  const snapshot: Record<string, any> = {
    status: options.status ?? "approved",
    request: { binding },
  };
  if (options.actor !== null) {
    snapshot.decision = { actor: options.actor ?? "human-reviewer" };
  }
  return snapshot;
}

export function approvalBroker(snapshots: Record<string, Record<string, any>>): {
  get: ReturnType<typeof vi.fn>;
  snapshots: Record<string, Record<string, any>>;
} {
  return {
    snapshots,
    get: vi.fn(async (id: string) => snapshots[id]),
  };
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

export async function queryControl(
  control: ControlService,
  envelope: Record<string, unknown>,
  context: Record<string, unknown> = {}
): Promise<Record<string, any>> {
  return (await control.query(
    { v: DCP_VERSION, kind: "query", ...envelope },
    { principal: "tester", channel: "tool", ...context }
  )) as Record<string, any>;
}

export function createGeneralSettings(
  initial: Record<string, unknown> = {}
): {
  state: Record<string, unknown>;
  service: { get: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
} {
  const state: Record<string, unknown> = {
    id: "general",
    sessionPermission: "server",
    language: "en",
    workDetail: "standard",
    busySend: "queue",
    sideMenu: "button",
    connection: "sse",
    ...initial,
  };
  const service = {
    get: vi.fn(async () => ({ ...state })),
    save: vi.fn(async (patch: Record<string, unknown>) => {
      Object.assign(state, patch);
      return { ...state };
    }),
  };
  return { state, service };
}

export function createWorkspaceSettings(
  initial: Record<string, unknown> = {}
): {
  state: Record<string, unknown>;
  service: { get: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
} {
  const state: Record<string, unknown> = {
    id: "workspace",
    sidebarCollapse: "icons",
    sidebarActions: "icons",
    archiveRetention: "30",
    ...initial,
  };
  const service = {
    get: vi.fn(async () => ({ ...state })),
    save: vi.fn(async (patch: Record<string, unknown>) => {
      Object.assign(state, patch);
      return { ...state };
    }),
  };
  return { state, service };
}

export function createVoiceSettings(
  initial: Record<string, unknown> = {}
): {
  state: Record<string, unknown>;
  service: { get: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
} {
  const state: Record<string, unknown> = {
    id: "voice",
    backend: "browser",
    language: "auto",
    shortcutMode: "toggle",
    desktopDisplay: "floating",
    whisperModel: "",
    gpuVariant: "",
    ...initial,
  };
  const service = {
    get: vi.fn(async () => ({ ...state })),
    update: vi.fn(async (patch: Record<string, unknown>) => {
      Object.assign(state, patch);
      return { ...state };
    }),
  };
  return { state, service };
}

export function createHostSettings(initial: Record<string, unknown> = {}): {
  general: ReturnType<typeof createGeneralSettings>;
  workspace: ReturnType<typeof createWorkspaceSettings>;
  voice: ReturnType<typeof createVoiceSettings>;
  values: Record<string, unknown>;
} {
  const general = createGeneralSettings(initial);
  const workspace = createWorkspaceSettings();
  const voice = createVoiceSettings();
  return {
    general,
    workspace,
    voice,
    values: {
      "harness-general-settings": general.service,
      "harness-workspace-settings": workspace.service,
      "harness-voice-settings": voice.service,
    },
  };
}

export interface CommandHarness {
  contributions: ContributionRegistry;
  commands: CommandRegistry;
  dispatcher: CommandDispatcherService;
  events: Array<{ sessionId: string; type: string; payload: Record<string, any> }>;
  sessions: {
    append: ReturnType<typeof vi.fn>;
    getSession: ReturnType<typeof vi.fn>;
    history: ReturnType<typeof vi.fn>;
    assertDeviceMayWrite: ReturnType<typeof vi.fn>;
  };
  dispose(): void;
}

export function createCommandHarness(
  control: ControlService,
  options: { pluginId?: string; sessionId?: string } = {}
): CommandHarness {
  const contributions = new ContributionRegistry();
  const commands = new CommandRegistry();
  const events: Array<{
    sessionId: string;
    type: string;
    payload: Record<string, any>;
  }> = [];
  const sessionId = options.sessionId ?? "session-1";
  const sessions = {
    append: vi.fn(
      async (target: string, type: string, payload: Record<string, any>) => {
        events.push({ sessionId: target, type, payload });
        return { sessionId: target, type, payload };
      }
    ),
    getSession: vi.fn(async (target: string) => {
      if (target !== sessionId) {
        throw new HarnessError(
          `Session "${target}" was not found`,
          "SessionNotFoundError",
          404
        );
      }
      return { sessionId: target };
    }),
    history: vi.fn(async () => []),
    assertDeviceMayWrite: vi.fn(async () => undefined),
  };
  const dispatcher = new CommandDispatcherService({
    contributions,
    loader: {
      commands,
      status: async () => [],
    },
    sessions,
  } as unknown as ConstructorParameters<typeof CommandDispatcherService>[0]);
  const disposeCommands = registerControlCommands(
    { contributions, commands, pluginId: options.pluginId ?? "control" },
    control
  );
  let disposed = false;
  return {
    contributions,
    commands,
    dispatcher,
    events,
    sessions,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      disposeCommands();
    },
  };
}
