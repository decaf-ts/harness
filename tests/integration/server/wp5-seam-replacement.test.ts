import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { PLUGIN_FIXTURES_ROOT } from "./plugins-v2-support";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import { afterAll, beforeAll, describe, vi } from "vitest";

const SEAM_FIXTURE = "harness-wp5-seam-fixture";
const CONSUMER_FIXTURE = "harness-wp5-consumer-fixture";
const STATE_KEY = "__HARNESS_WP5_SEAM_STATE__";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-wp5-integration-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-wp5-integration-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
const MANAGED_PLUGIN_ENV = Object.keys(process.env).filter((key) =>
  /^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)
);
const previousPluginEnv = new Map(
  MANAGED_PLUGIN_ENV.map((key) => [key, process.env[key]])
);
for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

interface Wp5IntegrationState {
  activations: Record<string, number>;
  disposeOrder: string[];
  consumerActivations: number;
  consumerMarkers: Array<Record<string, string>>;
  markersAfterReplace?: Record<string, string>;
}

interface ToolsLike {
  wp5Replacement?: string;
  list(): Array<{ name: string }>;
  has(name: string): boolean;
  get(name: string): unknown;
}

interface PromptsLike {
  wp5Replacement?: string;
  listSections(): Array<{ name: string; order: number }>;
}

interface LlmLike {
  wp5Replacement?: string;
  models(providerId?: string): string[];
}

interface SeamLike<T extends object> {
  base: T;
  current(): T;
  proxy(): T;
}

interface RegistryLike {
  resolveService<T = unknown>(key: string): T;
  getSeam<T extends object>(key: string): SeamLike<T> | undefined;
  seamKeys(): string[];
}

function statusOf(
  statuses: PluginStatus[],
  name: string
): PluginStatus | undefined {
  return statuses.find((entry) => entry.name === name);
}

describe("harness server integration: WP5 core seam replacement through Service.get, registry, and plugin context", () => {
  const reporter = installReporter(
    "integration-server-wp5-seam-replacement"
  );
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const state: Wp5IntegrationState = {
    activations: {},
    disposeOrder: [],
    consumerActivations: 0,
    consumerMarkers: [],
  };

  beforeAll(async () => {
    (globalThis as Record<string, unknown>)[STATE_KEY] = state;
    server = await bootHarnessFromLib({
      profile: "base",
      persistence: { adapter: "ram", alias: "saa-4857-wp5-integration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [SEAM_FIXTURE],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    delete (globalThis as Record<string, unknown>)[STATE_KEY];
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];
    for (const [key, value] of previousPluginEnv) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  void itReportsOnFailure(
    "STEP 1 - a plugin replacing tools/prompts/llm updates Service.get, registry aliases, and plugin context; disabling restores base and reloads an inject consumer with convergence; re-enabling replaces again",
    async () => {
      const report = newReport();
      const registry = await libService<RegistryLike>("harness-registry");
      const tools = await libService<ToolsLike>("harness-tools");
      const prompts = await libService<PromptsLike>("harness-prompts");
      const llm = await libService<LlmLike>("harness-llm");

      const bootStatuses = await server.loader.status();
      const seamStatus = statusOf(bootStatuses, SEAM_FIXTURE);
      report.assertToBeDefined(seamStatus, "seam fixture discovered at boot");
      report.assertToBe(true, seamStatus?.enabled, "seam fixture enabled at boot");
      report.assertToBe("active", seamStatus?.state, "seam fixture active at boot");
      report.assertToBe(undefined, seamStatus?.error, "seam fixture has no boot error");
      report.assertToBe(
        1,
        state.activations.replacer,
        "seam fixture registered exactly once at boot"
      );
      report.assertToEqual(
        { tools: "tools", prompts: "prompts", llm: "llm" },
        state.markersAfterReplace,
        "fixture plugin observed its own replacements through plugin context"
      );

      const toolsSeam = registry.getSeam<ToolsLike>("tools");
      const promptsSeam = registry.getSeam<PromptsLike>("prompts");
      const llmSeam = registry.getSeam<LlmLike>("llm");
      report.assertToBeDefined(toolsSeam, "tools seam defined on boot");
      report.assertToBeDefined(promptsSeam, "prompts seam defined on boot");
      report.assertToBeDefined(llmSeam, "llm seam defined on boot");
      for (const key of ["tools", "prompts", "llm", "sessions", "agents"]) {
        report.assertToContain(
          registry.seamKeys(),
          key,
          `seamKeys includes ${key}`
        );
      }

      report.assertToBe(
        toolsSeam?.proxy(),
        tools,
        'Service.get("harness-tools") is the seam proxy'
      );
      report.assertToBe(
        tools,
        registry.resolveService<ToolsLike>("tools"),
        'registry.resolveService("tools") resolves the same seam proxy'
      );
      report.assertToBe(
        tools,
        registry.resolveService<ToolsLike>("harness-tools"),
        'registry.resolveService("harness-tools") resolves the same seam proxy'
      );
      report.assertToBe(
        promptsSeam?.proxy(),
        prompts,
        'Service.get("harness-prompts") is the prompts seam proxy'
      );
      report.assertToBe(
        prompts,
        registry.resolveService<PromptsLike>("prompts"),
        'registry.resolveService("prompts") resolves the same prompts proxy'
      );
      report.assertToBe(
        prompts,
        registry.resolveService<PromptsLike>("harness-prompts"),
        'registry.resolveService("harness-prompts") resolves the same prompts proxy'
      );
      report.assertToBe(
        llmSeam?.proxy(),
        llm,
        'Service.get("harness-llm") is the llm seam proxy'
      );
      report.assertToBe(
        llm,
        registry.resolveService<LlmLike>("llm"),
        'registry.resolveService("llm") resolves the same llm proxy'
      );
      report.assertToBe(
        llm,
        registry.resolveService<LlmLike>("harness-llm"),
        'registry.resolveService("harness-llm") resolves the same llm proxy'
      );

      report.assertToBe(
        "tools",
        tools.wp5Replacement,
        'Service.get("harness-tools") observes the replacement marker'
      );
      report.assertToEqual(
        [{ name: "wp5_replaced_tool" }],
        tools.list(),
        "Service.get tools observes replaced list() behavior"
      );
      report.assertToBe(
        true,
        tools.has("wp5_replaced_tool"),
        "Service.get tools observes replaced has() behavior"
      );
      report.assertToBe(
        "prompts",
        prompts.wp5Replacement,
        'Service.get("harness-prompts") observes the replacement marker'
      );
      report.assertToEqual(
        ["wp5:replaced"],
        prompts.listSections().map((section) => section.name),
        "Service.get prompts observes replaced listSections() behavior"
      );
      report.assertToBe(
        "llm",
        llm.wp5Replacement,
        'Service.get("harness-llm") observes the replacement marker'
      );
      report.assertToEqual(
        ["wp5-replaced-model"],
        llm.models(),
        "Service.get llm observes replaced models() behavior"
      );
      report.assertToBe(
        "tools",
        registry.resolveService<ToolsLike>("tools").wp5Replacement,
        "resolveService(tools) sees the replacement"
      );
      report.assertToBe(
        "prompts",
        registry.resolveService<PromptsLike>("harness-prompts").wp5Replacement,
        "resolveService(harness-prompts) sees the replacement"
      );
      report.assertToBe(
        "llm",
        registry.resolveService<LlmLike>("llm").wp5Replacement,
        "resolveService(llm) sees the replacement"
      );
      report.assertToBe(
        "tools",
        toolsSeam?.current().wp5Replacement,
        "tools seam current() is the replacement"
      );

      const consumerEnabled = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(CONSUMER_FIXTURE)}/enable`
      );
      report.assertToBe(201, consumerEnabled.status, "enable consumer HTTP status");
      report.assertToBe(true, consumerEnabled.body.enabled, "consumer enabled");
      report.assertToBe("active", consumerEnabled.body.state, "consumer state active");
      report.assertToBe(
        1,
        state.consumerActivations,
        "consumer activated once against the replaced seams"
      );
      report.assertToBe(
        1,
        state.consumerMarkers.length,
        "consumer recorded one activation snapshot"
      );
      report.assertToEqual(
        {
          tools: "tools",
          prompts: "prompts",
          llm: "llm",
          resolvedTools: "tools",
          resolvedPrompts: "prompts",
          resolvedLlm: "llm",
          registryTools: "tools",
          registryHarnessTools: "tools",
        },
        state.consumerMarkers[0],
        "consumer plugin context, ctx.resolve, and registry aliases all observe the replacements"
      );

      const disabled = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(SEAM_FIXTURE)}/disable`
      );
      report.assertToBe(201, disabled.status, "disable seam fixture HTTP status");
      report.assertToBe(false, disabled.body.enabled, "seam fixture disabled");
      report.assertToBe("inactive", disabled.body.state, "seam fixture state inactive");
      report.assertToBe(
        true,
        state.disposeOrder.includes("replacer"),
        "replacer effect unwound on disable"
      );

      report.assertToBe(
        undefined,
        tools.wp5Replacement,
        'Service.get("harness-tools") returns to base after disable'
      );
      report.assertToBe(
        false,
        tools.list().some((tool) => tool.name === "wp5_replaced_tool"),
        "Service.get tools no longer reports replacement list after disable"
      );
      report.assertToBe(
        undefined,
        prompts.wp5Replacement,
        'Service.get("harness-prompts") returns to base after disable'
      );
      report.assertToBe(
        false,
        prompts
          .listSections()
          .some((section) => section.name === "wp5:replaced"),
        "Service.get prompts no longer reports replacement sections after disable"
      );
      report.assertToBe(
        undefined,
        llm.wp5Replacement,
        'Service.get("harness-llm") returns to base after disable'
      );
      report.assertToBe(
        false,
        llm.models().includes("wp5-replaced-model"),
        "Service.get llm no longer reports replacement models after disable"
      );
      report.assertToBe(
        undefined,
        registry.resolveService<ToolsLike>("tools").wp5Replacement,
        "resolveService(tools) sees base after disable"
      );
      report.assertToBe(
        undefined,
        registry.resolveService<ToolsLike>("harness-tools").wp5Replacement,
        "resolveService(harness-tools) sees base after disable"
      );
      report.assertToBe(
        undefined,
        toolsSeam?.current().wp5Replacement,
        "tools seam current() is base after disable"
      );

      const afterRestoreStatuses = await server.loader.status();
      const consumerAfterRestore = statusOf(
        afterRestoreStatuses,
        CONSUMER_FIXTURE
      );
      report.assertToBe(
        true,
        consumerAfterRestore?.enabled,
        "inject consumer active after seam restore"
      );
      report.assertToBe(
        "active",
        consumerAfterRestore?.state,
        "inject consumer state active after seam restore"
      );
      report.assertToBe(
        2,
        state.consumerActivations,
        "consumer deactivated and reactivated once on seam restore"
      );
      report.assertToBe(
        2,
        state.consumerMarkers.length,
        "consumer recorded a second activation snapshot on restore"
      );
      report.assertToEqual(
        {
          tools: "base",
          prompts: "base",
          llm: "base",
          resolvedTools: "base",
          resolvedPrompts: "base",
          resolvedLlm: "base",
          registryTools: "base",
          registryHarnessTools: "base",
        },
        state.consumerMarkers[1],
        "consumer observes base seams after restore"
      );
      await sleep(25);
      await server.loader.status();
      await server.loader.status();
      report.assertToBe(
        2,
        state.consumerActivations,
        "consumer activation count stays stable after restore (no reconcile loop)"
      );
      report.assertToBe(
        1,
        state.activations.replacer,
        "replacer activation count stays stable while disabled"
      );

      const reenabled = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(SEAM_FIXTURE)}/enable`
      );
      report.assertToBe(201, reenabled.status, "re-enable seam fixture HTTP status");
      report.assertToBe(true, reenabled.body.enabled, "seam fixture re-enabled");
      report.assertToBe(
        2,
        state.activations.replacer,
        "replacer registered a second time on re-enable"
      );
      const afterReenableStatuses = await server.loader.status();
      const consumerAfterReenable = statusOf(
        afterReenableStatuses,
        CONSUMER_FIXTURE
      );
      report.assertToBe(
        true,
        consumerAfterReenable?.enabled,
        "inject consumer active after re-enable"
      );
      report.assertToBe(
        "active",
        consumerAfterReenable?.state,
        "inject consumer state active after re-enable"
      );
      report.assertToBe(
        3,
        state.consumerActivations,
        "consumer deactivated and reactivated once on replacement re-enable"
      );
      report.assertToBe(
        3,
        state.consumerMarkers.length,
        "consumer recorded a third activation snapshot after re-enable"
      );
      report.assertToEqual(
        {
          tools: "tools",
          prompts: "prompts",
          llm: "llm",
          resolvedTools: "tools",
          resolvedPrompts: "prompts",
          resolvedLlm: "llm",
          registryTools: "tools",
          registryHarnessTools: "tools",
        },
        state.consumerMarkers[2],
        "consumer observes replacements again after re-enable"
      );
      const toolsReloaded = await libService<ToolsLike>("harness-tools");
      report.assertToBe(
        tools,
        toolsReloaded,
        'Service.get("harness-tools") identity is the same dynamic proxy before and after replacement cycles'
      );
      report.assertToBe(
        "tools",
        tools.wp5Replacement,
        'Service.get("harness-tools") observes the replacement after re-enable'
      );
      report.assertToBe(
        "tools",
        registry.resolveService<ToolsLike>("harness-tools").wp5Replacement,
        "resolveService(harness-tools) sees the replacement after re-enable"
      );
      report.assertToBe(
        "tools",
        toolsSeam?.current().wp5Replacement,
        "tools seam current() is the replacement after re-enable"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          activations: state.activations,
          consumerActivations: state.consumerActivations,
          consumerMarkers: state.consumerMarkers,
          disposeOrder: state.disposeOrder,
        },
      });
    }
  );
});
