import "reflect-metadata";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import {
  RunnerService,
  type RunnerServiceDeps,
  type RunnerView,
} from "../../../src/backend/server/services/RunnerService";
import type { CredentialBindingView } from "../../../src/backend/core/scoping/models";
import { describe, it, expect, vi, type Mock } from "vitest";

vi.setConfig({ testTimeout: 20000, hookTimeout: 20000 });

interface RunnerContribution {
  kind: string;
  id: string;
  label?: string;
  description?: string;
  capabilities?: string[];
  order?: number;
  pluginId?: string;
  credentialRequirements?: Array<{ provider: string; key: string }>;
}

interface SettingsValues {
  [key: string]: any;
}

function pluginStatus(
  overrides: Partial<PluginStatus> & { id: string; name?: string }
): PluginStatus {
  return {
    name: overrides.name ?? overrides.id,
    id: overrides.id,
    version: "0.2.1",
    directory: `/plugins/${overrides.id}`,
    bundles: [overrides.id],
    enabled: true,
    trustModel: "process",
    ...overrides,
  } as PluginStatus;
}

function nativeContribution(
  overrides: Partial<RunnerContribution> = {}
): RunnerContribution {
  return {
    kind: "agentRunner",
    id: "native",
    label: "Native",
    description: "Executes agent turns in-process.",
    capabilities: ["llm", "tools", "streaming"],
    order: 10,
    pluginId: "runners",
    ...overrides,
  };
}

function binding(
  key: string,
  provider?: string
): CredentialBindingView {
  return {
    id: `binding-${key}`,
    scopeType: "organization",
    scopeId: "organization",
    organizationId: "organization",
    key,
    ...(provider ? { provider } : {}),
    secretRef: `secretRef:${key}`,
  } as unknown as CredentialBindingView;
}

interface Harness {
  service: RunnerService;
  values: SettingsValues;
  update: Mock;
  setContributions(next: RunnerContribution[]): void;
  setStatuses(next: PluginStatus[]): void;
  setCredentialRows(next: CredentialBindingView[]): void;
  failInventory(on: boolean): void;
  revision: number;
}

function harness(options: {
  contributions?: RunnerContribution[];
  statuses?: PluginStatus[];
  values?: SettingsValues;
  credentials?: CredentialBindingView[];
  env?: Record<string, string | undefined>;
} = {}): Harness {
  let contributions = options.contributions ?? [
    nativeContribution(),
    { kind: "agentRunner", id: "opencode", label: "opencode", capabilities: ["cli"], order: 20, pluginId: "runners" },
    { kind: "agentRunner", id: "claude-code", label: "Claude Code", capabilities: ["cli"], order: 30, pluginId: "runners" },
    { kind: "agentRunner", id: "codex", label: "Codex", capabilities: ["cli"], order: 40, pluginId: "runners" },
  ];
  let statuses = options.statuses ?? [
    pluginStatus({ id: "runners", name: "@decaf-ts/harness-runners" }),
  ];
  let values = options.values ?? {};
  let credentialRows = options.credentials ?? [];
  let inventoryFails = false;
  const revision = 7;

  const update = vi.fn(async (patch: Record<string, any>) => {
    values = { ...values, ...patch };
    return { id: "global", values, updatedAt: new Date() };
  });

  const credentials = {
    list: vi.fn(async () => {
      if (inventoryFails) throw new Error("credential inventory exploded");
      return credentialRows;
    }),
  };

  const deps: RunnerServiceDeps = {
    contributions: {
      catalog: () =>
        ({
          catalogRevision: revision,
          byKind: { agentRunner: contributions },
        }) as any,
    } as any,
    plugins: {
      status: async () => statuses,
    } as any,
    settings: {
      get: async () => ({ id: "global", values, updatedAt: new Date() }),
      update,
    } as any,
    credentials: credentials as any,
    env: options.env ?? {},
  };

  return {
    service: new RunnerService(deps),
    get values() {
      return values;
    },
    update,
    setContributions(next) {
      contributions = next;
    },
    setStatuses(next) {
      statuses = next;
    },
    setCredentialRows(next) {
      credentialRows = next;
    },
    failInventory(on) {
      inventoryFails = on;
    },
    get revision() {
      return revision;
    },
  };
}

function viewById(runners: RunnerView[], id: string): RunnerView {
  const found = runners.find((runner) => runner.id === id);
  if (!found) throw new Error(`runner "${id}" missing from view`);
  return found;
}

describe("RunnerService", () => {
  it("lists agentRunner contributions sorted by order then id with the live catalog revision", async () => {
    const unit = harness({
      contributions: [
        { kind: "agentRunner", id: "zzz", order: 5, pluginId: "runners" },
        { kind: "agentRunner", id: "aaa", order: 5, pluginId: "runners" },
        nativeContribution(),
        { kind: "agentRunner", id: "mid", order: 9, pluginId: "runners" },
      ],
    });

    const catalog = await unit.service.list();

    expect(catalog.catalogRevision).toBe(7);
    expect(catalog.assignedRunnerId).toBeNull();
    expect(catalog.runners.map((runner) => runner.id)).toEqual([
      "aaa",
      "zzz",
      "mid",
      "native",
    ]);
  });

  it("reports the native runner healthy and not-required under the mock provider without fabricating status", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "mock" } });

    const catalog = await unit.service.list();
    const native = viewById(catalog.runners, "native");

    expect(catalog.runners).toHaveLength(4);
    expect(native.label).toBe("Native");
    expect(native.capabilities).toContain("llm");
    expect(native.order).toBe(10);
    expect(native.pluginId).toBe("runners");
    expect(native.plugin).toEqual({
      installed: true,
      id: "runners",
      name: "@decaf-ts/harness-runners",
      enabled: true,
      error: null,
    });
    expect(native.health).toEqual({ state: "healthy", reasons: [] });
    expect(native.auth).toEqual({
      state: "not-required",
      required: [],
      present: [],
      missing: [],
    });
    expect(native.registration).toEqual({ registered: false, registeredAt: null });
    expect(native.assignment).toEqual({ assigned: false, assignedAt: null });
  });

  it("reports degraded health and a missing credential when the LLM provider key is absent", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "deepseek" } });

    const native = viewById((await unit.service.list()).runners, "native");

    expect(native.health.state).toBe("degraded");
    expect(native.health.reasons.join(" ")).toContain("missing credentials");
    expect(native.auth.state).toBe("missing");
    expect(native.auth.required).toEqual([
      { provider: "deepseek", key: "DEEPSEEK_API_KEY" },
    ]);
    expect(native.auth.missing).toContain("DEEPSEEK_API_KEY");
  });

  it("rejects registering a runner whose required credential is missing with a 409", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "deepseek" } });

    await expect(unit.service.register("native")).rejects.toMatchObject({
      code: 409,
    });
    expect(unit.update).not.toHaveBeenCalled();
  });

  it("treats a credential binding key or provider as satisfying the requirement", async () => {
    const byKey = harness({
      env: { HARNESS__LLM__PROVIDER: "deepseek" },
      credentials: [binding("DEEPSEEK_API_KEY")],
    });
    expect(viewById((await byKey.service.list()).runners, "native").auth.state).toBe(
      "authenticated"
    );

    const byProvider = harness({
      env: { HARNESS__LLM__PROVIDER: "deepseek" },
      credentials: [binding("custom-name", "deepseek")],
    });
    expect(
      viewById((await byProvider.service.list()).runners, "native").auth.state
    ).toBe("authenticated");
  });

  it("treats an environment key and the settings apiKey as satisfying the requirement", async () => {
    const fromEnv = harness({
      env: { HARNESS__LLM__PROVIDER: "deepseek", DEEPSEEK_API_KEY: "env-key" },
    });
    expect(viewById((await fromEnv.service.list()).runners, "native").auth.state).toBe(
      "authenticated"
    );

    const fromSettings = harness({
      values: { llm: { provider: "deepseek", apiKey: "settings-key" } },
    });
    expect(
      viewById((await fromSettings.service.list()).runners, "native").auth.state
    ).toBe("authenticated");
  });

  it("honours explicit credentialRequirements over capability inference", async () => {
    const unit = harness({
      contributions: [
        nativeContribution({
          credentialRequirements: [{ provider: "acme", key: "ACME_TOKEN" }],
        }),
      ],
      env: { HARNESS__LLM__PROVIDER: "mock" },
    });

    const native = viewById((await unit.service.list()).runners, "native");
    expect(native.auth.state).toBe("missing");
    expect(native.auth.required).toEqual([
      { provider: "acme", key: "ACME_TOKEN" },
    ]);
    expect(native.auth.missing).toEqual(["ACME_TOKEN"]);
  });

  it("reports unknown auth and degraded health when the credential inventory throws", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "deepseek" } });
    unit.failInventory(true);

    const native = viewById((await unit.service.list()).runners, "native");
    expect(native.auth.state).toBe("unknown");
    expect(native.auth.required).toEqual([
      { provider: "deepseek", key: "DEEPSEEK_API_KEY" },
    ]);
    expect(native.health.state).toBe("degraded");
    expect(native.health.reasons).toContain("credential inventory is unavailable");

    await expect(unit.service.register("native")).rejects.toMatchObject({
      code: 409,
    });
  });

  it("reports a contribution whose owning plugin has no enabled status as unavailable", async () => {
    const unit = harness({
      statuses: [
        pluginStatus({ id: "other-plugin", name: "@decaf-ts/harness-other" }),
      ],
      env: { HARNESS__LLM__PROVIDER: "mock" },
    });

    const native = viewById((await unit.service.list()).runners, "native");
    expect(native.health.state).toBe("unavailable");
    expect(native.health.reasons.join(" ")).toContain('"runners" is not installed');
    expect(native.plugin.installed).toBe(false);
    expect(native.plugin.enabled).toBe(false);

    await expect(unit.service.register("native")).rejects.toMatchObject({
      code: 409,
    });
  });

  it("reports a disabled owning plugin as unavailable", async () => {
    const unit = harness({
      statuses: [
        pluginStatus({
          id: "runners",
          name: "@decaf-ts/harness-runners",
          enabled: false,
        }),
      ],
      env: { HARNESS__LLM__PROVIDER: "mock" },
    });

    const native = viewById((await unit.service.list()).runners, "native");
    expect(native.health.state).toBe("unavailable");
    expect(native.health.reasons.join(" ")).toContain("is disabled");
    expect(native.plugin).toMatchObject({ installed: true, enabled: false });
  });

  it("registers a healthy runner idempotently and keeps the original registeredAt", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "mock" } });

    const first = await unit.service.register("native");
    expect(first.registration.registered).toBe(true);
    expect(typeof first.registration.registeredAt).toBe("string");
    expect(unit.update).toHaveBeenCalledTimes(1);
    const registeredAt = first.registration.registeredAt;

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(Date.now() + 5000));
      const second = await unit.service.register("native");
      expect(second.registration.registered).toBe(true);
      expect(second.registration.registeredAt).toBe(registeredAt);
    } finally {
      vi.useRealTimers();
    }
    expect(unit.update).toHaveBeenCalledTimes(1);
  });

  it("rejects an unknown runner on register and assign with a 404", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "mock" } });

    await expect(unit.service.register("does-not-exist")).rejects.toMatchObject({
      code: 404,
    });
    await expect(
      unit.service.assign("does-not-exist", true)
    ).rejects.toMatchObject({ code: 404 });
  });

  it("rejects assigning an unregistered runner with a 409 RunnerNotRegisteredError", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "mock" } });

    await expect(unit.service.assign("native", true)).rejects.toMatchObject({
      code: 409,
    });
    expect(unit.update).not.toHaveBeenCalled();
  });

  it("assigns a registered runner, exposes it as the global assignment, and unassigns it", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "mock" } });
    await unit.service.register("native");

    const assigned = await unit.service.assign("native", true);
    expect(assigned.assignment.assigned).toBe(true);
    expect(typeof assigned.assignment.assignedAt).toBe("string");

    const listed = await unit.service.list();
    expect(listed.assignedRunnerId).toBe("native");
    expect(viewById(listed.runners, "native").assignment.assigned).toBe(true);

    const cleared = await unit.service.assign("native", false);
    expect(cleared.assignment.assigned).toBe(false);
    expect((await unit.service.list()).assignedRunnerId).toBeNull();
  });

  it("does not persist when unassigning a runner that is not the current assignment", async () => {
    const unit = harness({ env: { HARNESS__LLM__PROVIDER: "mock" } });
    await unit.service.register("native");
    await unit.service.assign("native", true);
    const callsAfterAssign = unit.update.mock.calls.length;

    const cleared = await unit.service.assign("opencode", false);
    expect(cleared.assignment.assigned).toBe(false);
    expect(unit.update).toHaveBeenCalledTimes(callsAfterAssign);
    expect((await unit.service.list()).assignedRunnerId).toBe("native");
  });
});
