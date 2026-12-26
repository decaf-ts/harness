import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { PLUGIN_FIXTURES_ROOT } from "./plugins-v2-support";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import { afterAll, beforeAll, describe, vi } from "vitest";

const PROVIDER_FIXTURE = "harness-wp2-provider-fixture";
const DEPENDENT_FIXTURE = "harness-wp2-dependent-fixture";
const INJECT_FIXTURE = "harness-wp2-inject-fixture";
const DIRECT_INJECT_FIXTURE = "harness-wp2-direct-inject-fixture";
const STATE_KEY = "__HARNESS_WP2_PLUGIN_STATE__";
const SERVICE_KEY = "wp2-fixture-service";
const DIRECT_SERVICE_KEY = "wp2-direct-service";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-wp2-integration-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-wp2-integration-home-"));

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

interface IntegrationState {
  order: string[];
  activations: Record<string, number>;
  disposeOrder: string[];
  markers: Record<string, string>;
  dependentSawProviderActive?: boolean;
}

interface ToolsLike {
  has(name: string): boolean;
  get(name: string): unknown;
  list(): Array<{ name: string }>;
}

interface PromptsLike {
  listSections(): Array<{ name: string; order: number }>;
}

interface ServiceProviderRecordLike {
  key: string;
  value: { marker?: string; version?: string };
  owner: string;
  version?: string;
}

interface RegistryLike {
  hasService(key: string): boolean;
  resolveService<T = { marker: string }>(key: string): T;
  serviceProviders(key: string): ReadonlyArray<ServiceProviderRecordLike>;
  provide<T>(key: string, value: T, owner: string, version?: string): () => void;
}

function statusOf(
  statuses: PluginStatus[],
  name: string
): PluginStatus | undefined {
  return statuses.find((entry) => entry.name === name);
}

function resolveFailure(registry: RegistryLike, key: string): unknown {
  try {
    registry.resolveService(key);
    return undefined;
  } catch (error: unknown) {
    return error;
  }
}

function sectionNames(prompts: PromptsLike): string[] {
  return prompts.listSections().map((entry) => entry.name);
}

function toolOccurrences(tools: ToolsLike, name: string): number {
  return tools.list().filter((tool) => tool.name === name).length;
}

describe("harness server integration: WP2 dependsOn graph, service providers, and reactive inject", () => {
  const reporter = installReporter("integration-server-plugin-wp2-dependency-inject");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const state: IntegrationState = {
    order: [],
    activations: {},
    disposeOrder: [],
    markers: {},
  };

  beforeAll(async () => {
    (globalThis as Record<string, unknown>)[STATE_KEY] = state;
    server = await bootHarnessFromLib({
      profile: "base",
      persistence: { adapter: "ram", alias: "saa-4849-wp2-integration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [
        PROVIDER_FIXTURE,
        DEPENDENT_FIXTURE,
        INJECT_FIXTURE,
        DIRECT_INJECT_FIXTURE,
      ],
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
    "STEP 1 - boot orders the provider before dependent and reactive inject plugins, exposes status state, resolves the service, and propagates withdrawal and recovery",
    async () => {
      const report = newReport();
      const tools = await libService<ToolsLike>("harness-tools");
      const prompts = await libService<PromptsLike>("harness-prompts");
      const registry = await libService<RegistryLike>("harness-registry");

      const bootStatuses = await server.loader.status();
      const provider = statusOf(bootStatuses, PROVIDER_FIXTURE);
      const dependent = statusOf(bootStatuses, DEPENDENT_FIXTURE);
      const inject = statusOf(bootStatuses, INJECT_FIXTURE);
      for (const [name, status] of [
        [PROVIDER_FIXTURE, provider],
        [DEPENDENT_FIXTURE, dependent],
        [INJECT_FIXTURE, inject],
      ] as const) {
        report.assertToBeDefined(status, `${name} discovered at boot`);
        report.assertToBe(true, status?.enabled, `${name} enabled at boot`);
        report.assertToBe("active", status?.state, `${name} active at boot`);
        report.assertToBe(undefined, status?.error, `${name} has no boot error`);
      }

      const listed = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, listed.status, "GET /plugins status");
      for (const name of [PROVIDER_FIXTURE, DEPENDENT_FIXTURE, INJECT_FIXTURE]) {
        const entry = listed.body.find((plugin) => plugin.name === name);
        report.assertToBe(true, entry?.enabled, `${name} listed enabled`);
        report.assertToBe("active", entry?.state, `${name} listed active`);
        report.assertToBe(undefined, entry?.missingServices, `${name} has no missing services`);
      }

      const providerIndex = state.order.indexOf("provider-activate");
      const dependentIndex = state.order.indexOf(
        "dependent-activate:provider-v1"
      );
      const injectIndex = state.order.indexOf("inject-activate:provider-v1");
      report.assertToBe(
        true,
        providerIndex >= 0 && providerIndex < dependentIndex,
        "provider registered before its dependsOn dependent"
      );
      report.assertToBe(
        true,
        providerIndex >= 0 && providerIndex < injectIndex,
        "provider registered before the reactive inject plugin"
      );
      report.assertToBe(
        true,
        state.dependentSawProviderActive === true,
        "dependent observed provider already active"
      );
      report.assertToBe(1, state.activations.provider, "provider activated once at boot");
      report.assertToBe(1, state.activations.dependent, "dependent activated once at boot");
      report.assertToBe(1, state.activations.inject, "inject plugin activated once at boot");
      report.assertToBe("provider-v1", state.markers.dependent, "dependent resolved provider service");
      report.assertToBe("provider-v1", state.markers.inject, "inject plugin resolved provider service");

      for (const tool of [
        "wp2_provider_tool",
        "wp2_dependent_tool",
        "wp2_inject_tool",
      ]) {
        report.assertToBe(true, tools.has(tool), `${tool} registered at boot`);
      }
      const bootSections = sectionNames(prompts);
      for (const section of [
        "wp2:provider",
        "wp2:dependent",
        "wp2:inject",
      ]) {
        report.assertToBe(true, bootSections.includes(section), `${section} registered at boot`);
      }
      report.assertToBe(true, registry.hasService(SERVICE_KEY), "registry has provider service");
      const bootRecords = registry.serviceProviders(SERVICE_KEY);
      report.assertToBe(1, bootRecords.length, "one provider record at boot");
      report.assertToBe("wp2-provider", bootRecords[0]?.owner, "provider owner is manifest id");
      report.assertToBe("1.3.0", bootRecords[0]?.version, "provider version recorded");
      report.assertToBe("provider-v1", bootRecords[0]?.value?.marker, "provider value recorded");
      report.assertToBe(
        "provider-v1",
        registry.resolveService(SERVICE_KEY).marker,
        "registry.resolveService returns provider value"
      );

      const disabledProvider = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PROVIDER_FIXTURE)}/disable`
      );
      report.assertToBe(201, disabledProvider.status, "disable provider HTTP status");
      report.assertToBe(false, disabledProvider.body.enabled, "provider disabled response");
      report.assertToBe("inactive", disabledProvider.body.state, "provider state inactive");

      const afterDisable = await server.loader.status();
      const providerAfterDisable = statusOf(afterDisable, PROVIDER_FIXTURE);
      const dependentAfterDisable = statusOf(afterDisable, DEPENDENT_FIXTURE);
      const injectAfterDisable = statusOf(afterDisable, INJECT_FIXTURE);
      report.assertToBe(false, providerAfterDisable?.enabled, "provider disabled after HTTP disable");
      report.assertToBe("inactive", providerAfterDisable?.state, "provider inactive after HTTP disable");
      report.assertToBe(false, dependentAfterDisable?.enabled, "dependent unwound after provider disable");
      report.assertToBe("pending", dependentAfterDisable?.state, "dependent pending after provider disable");
      report.assertToContain(
        dependentAfterDisable?.missingDependencies ?? [],
        "wp2-provider",
        "dependent missingDependencies populated"
      );
      report.assertToEqual(
        [SERVICE_KEY],
        dependentAfterDisable?.missingServices ?? [],
        "dependent missingServices populated"
      );
      report.assertToBe(false, injectAfterDisable?.enabled, "inject plugin unwound after provider disable");
      report.assertToBe("pending", injectAfterDisable?.state, "inject plugin pending after provider disable");
      report.assertToEqual(
        [SERVICE_KEY],
        injectAfterDisable?.missingServices ?? [],
        "inject plugin missingServices populated"
      );
      report.assertToBe(undefined, injectAfterDisable?.missingDependencies, "inject plugin has no plugin missing dependency");

      const dependentDisposeIndex = state.disposeOrder.indexOf("dependent-dispose");
      const injectDisposeIndex = state.disposeOrder.indexOf("inject-dispose");
      const providerDisposeIndex = state.disposeOrder.indexOf("provider-dispose");
      report.assertToBe(
        true,
        dependentDisposeIndex >= 0 &&
          injectDisposeIndex >= 0 &&
          providerDisposeIndex >= dependentDisposeIndex &&
          providerDisposeIndex >= injectDisposeIndex,
        "dependent and inject disposers ran before provider disposer"
      );
      report.assertToBe(1, state.activations.provider, "provider not re-registered during disable");
      report.assertToBe(1, state.activations.dependent, "dependent not re-registered during disable");
      report.assertToBe(1, state.activations.inject, "inject plugin not re-registered during disable");

      for (const tool of [
        "wp2_provider_tool",
        "wp2_dependent_tool",
        "wp2_inject_tool",
      ]) {
        report.assertToBe(false, tools.has(tool), `${tool} unwound on provider disable`);
      }
      const disabledSections = sectionNames(prompts);
      for (const section of [
        "wp2:provider",
        "wp2:dependent",
        "wp2:inject",
      ]) {
        report.assertToBe(false, disabledSections.includes(section), `${section} unwound on provider disable`);
      }
      report.assertToBe(false, registry.hasService(SERVICE_KEY), "service withdrawn on provider disable");
      report.assertToEqual([], registry.serviceProviders(SERVICE_KEY), "service provider stack empty on disable");
      const gone = resolveFailure(registry, SERVICE_KEY);
      report.assertToBe(503, (gone as { code?: number } | undefined)?.code, "withdrawn service error code is 503");
      report.assertToContain(
        String(gone),
        "ServiceUnavailableError",
        "withdrawn service error name is ServiceUnavailableError"
      );

      const enabledProvider = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PROVIDER_FIXTURE)}/enable`
      );
      report.assertToBe(201, enabledProvider.status, "re-enable provider HTTP status");
      report.assertToBe(true, enabledProvider.body.enabled, "provider re-enabled");

      const afterReenable = await server.loader.status();
      const dependentAfterReenable = statusOf(afterReenable, DEPENDENT_FIXTURE);
      const injectAfterReenable = statusOf(afterReenable, INJECT_FIXTURE);
      report.assertToBe(true, statusOf(afterReenable, PROVIDER_FIXTURE)?.enabled, "provider active after re-enable");
      report.assertToBe(true, dependentAfterReenable?.enabled, "dependent reactivated after provider re-enable");
      report.assertToBe("active", dependentAfterReenable?.state, "dependent active after reactivation");
      report.assertToBe(undefined, dependentAfterReenable?.missingServices, "dependent missingServices cleared");
      report.assertToBe(undefined, dependentAfterReenable?.missingDependencies, "dependent missingDependencies cleared");
      report.assertToBe(true, injectAfterReenable?.enabled, "inject plugin reactivated after provider re-enable");
      report.assertToBe("active", injectAfterReenable?.state, "inject plugin active after reactivation");
      report.assertToBe(2, state.activations.provider, "provider activated exactly twice");
      report.assertToBe(2, state.activations.dependent, "dependent reactivated exactly once");
      report.assertToBe(2, state.activations.inject, "inject plugin reactivated exactly once");
      report.assertToBe("provider-v1", registry.resolveService(SERVICE_KEY).marker, "service resolves again after re-enable");
      report.assertToBe("wp2-provider", registry.serviceProviders(SERVICE_KEY)[0]?.owner, "service owner restored");
      for (const tool of [
        "wp2_provider_tool",
        "wp2_dependent_tool",
        "wp2_inject_tool",
      ]) {
        report.assertToBe(true, tools.has(tool), `${tool} restored after re-enable`);
        report.assertToBe(1, toolOccurrences(tools, tool), `${tool} registered once after reactivation`);
      }
      const reenabledSections = sectionNames(prompts);
      for (const section of [
        "wp2:provider",
        "wp2:dependent",
        "wp2:inject",
      ]) {
        report.assertToBe(true, reenabledSections.includes(section), `${section} restored after re-enable`);
        report.assertToBe(
          1,
          prompts.listSections().filter((entry) => entry.name === section).length,
          `${section} present once after reactivation`
        );
      }

      const disabledDependent = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(DEPENDENT_FIXTURE)}/disable`
      );
      report.assertToBe(201, disabledDependent.status, "disable dependent HTTP status");
      report.assertToBe(false, disabledDependent.body.enabled, "dependent disabled response");
      report.assertToBe(false, tools.has("wp2_dependent_tool"), "dependent tool unwound on explicit disable");

      await postJson(
        `${baseUrl}/plugins/${encodeURIComponent(PROVIDER_FIXTURE)}/disable`
      );
      await postJson(
        `${baseUrl}/plugins/${encodeURIComponent(PROVIDER_FIXTURE)}/enable`
      );
      const afterKillSwitch = await server.loader.status();
      const dependentKilled = statusOf(afterKillSwitch, DEPENDENT_FIXTURE);
      const injectRecovered = statusOf(afterKillSwitch, INJECT_FIXTURE);
      report.assertToBe(false, dependentKilled?.enabled, "explicitly disabled dependent stays down after provider re-enable");
      report.assertToBe("inactive", dependentKilled?.state, "explicitly disabled dependent stays inactive");
      report.assertToBe(2, state.activations.dependent, "explicitly disabled dependent did not reactivate");
      report.assertToBe(false, tools.has("wp2_dependent_tool"), "explicitly disabled dependent tool stays absent");
      report.assertToBe(true, injectRecovered?.enabled, "non-disabled inject plugin still reactivates");
      report.assertToBe(3, state.activations.inject, "inject plugin reactivated once more");
      report.assertToBe(true, tools.has("wp2_inject_tool"), "inject tool restored again");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          order: state.order,
          activations: state.activations,
          disposeOrder: state.disposeOrder,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a plugin that is on by configuration waits for its service and the enable route refuses it; registry.provide reactivates it, dispose flips it to pending, re-provide restores it once, and an explicit disable keeps it down",
    async () => {
      const report = newReport();
      const tools = await libService<ToolsLike>("harness-tools");
      const prompts = await libService<PromptsLike>("harness-prompts");
      const registry = await libService<RegistryLike>("harness-registry");

      const waiting = statusOf(await server.loader.status(), DIRECT_INJECT_FIXTURE);
      report.assertToBe(false, waiting?.enabled, "direct inject plugin waits while it is on by configuration");
      report.assertToBe("pending", waiting?.state, "direct inject plugin state pending at boot");
      report.assertToEqual(
        [DIRECT_SERVICE_KEY],
        waiting?.missingServices ?? [],
        "direct inject plugin lists missing service at boot"
      );
      report.assertToBe(false, tools.has("wp2_direct_tool"), "direct tool absent while pending");
      report.assertToBe(false, sectionNames(prompts).includes("wp2:direct"), "direct prompt absent while pending");
      report.assertToBe(undefined, state.activations.direct, "direct plugin never registered while pending");

      const enabledPending = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(DIRECT_INJECT_FIXTURE)}/enable`
      );
      report.assertToBe(409, enabledPending.status, "enable pending direct inject plugin HTTP status");
      report.assertToContain(
        String(enabledPending.body?.error ?? ""),
        `it waits for: ${DIRECT_SERVICE_KEY}`,
        "refusal names the service the plugin waits for"
      );
      const afterRefusal = statusOf(await server.loader.status(), DIRECT_INJECT_FIXTURE);
      report.assertToBe(false, afterRefusal?.enabled, "refused enable keeps the direct inject plugin pending");
      report.assertToBe("pending", afterRefusal?.state, "refused enable keeps the pending state");
      report.assertToEqual(
        [DIRECT_SERVICE_KEY],
        afterRefusal?.missingServices ?? [],
        "refused enable keeps the missing service listed"
      );
      report.assertToBe(false, tools.has("wp2_direct_tool"), "direct tool still absent after refusal");
      report.assertToBe(false, sectionNames(prompts).includes("wp2:direct"), "direct prompt still absent after refusal");
      report.assertToBe(undefined, state.activations.direct, "direct plugin still never registered after refusal");

      const disposeFirst = registry.provide(
        DIRECT_SERVICE_KEY,
        { marker: "direct-v1" },
        "external-owner",
        "4.5.6"
      );
      await server.loader.status();
      let statuses = await server.loader.status();
      let directStatus = statusOf(statuses, DIRECT_INJECT_FIXTURE);
      report.assertToBe(true, directStatus?.enabled, "registry.provide activated pending direct inject plugin");
      report.assertToBe("active", directStatus?.state, "direct inject plugin state active");
      report.assertToBe(undefined, directStatus?.missingServices, "direct inject missingServices cleared");
      report.assertToBe("direct-v1", state.markers.direct, "direct plugin resolved provided value");
      report.assertToBe(1, state.activations.direct, "direct plugin registered once after provide");
      report.assertToBe(true, tools.has("wp2_direct_tool"), "direct tool registered after provide");
      report.assertToBe(true, sectionNames(prompts).includes("wp2:direct"), "direct prompt registered after provide");
      const directRecords = registry.serviceProviders(DIRECT_SERVICE_KEY);
      report.assertToBe(1, directRecords.length, "direct provider record recorded");
      report.assertToBe("external-owner", directRecords[0]?.owner, "direct provider owner recorded");
      report.assertToBe("4.5.6", directRecords[0]?.version, "direct provider version recorded");
      report.assertToBe("direct-v1", directRecords[0]?.value?.marker, "direct provider value recorded");

      disposeFirst();
      await server.loader.status();
      statuses = await server.loader.status();
      directStatus = statusOf(statuses, DIRECT_INJECT_FIXTURE);
      report.assertToBe(false, directStatus?.enabled, "disposing direct provider unwinds dependent");
      report.assertToBe("pending", directStatus?.state, "disposing direct provider leaves it pending");
      report.assertToEqual(
        [DIRECT_SERVICE_KEY],
        directStatus?.missingServices ?? [],
        "direct inject missingServices repopulated after dispose"
      );
      report.assertToBe(false, tools.has("wp2_direct_tool"), "direct tool unwound on dispose");
      report.assertToBe(false, sectionNames(prompts).includes("wp2:direct"), "direct prompt unwound on dispose");
      const goneDirect = resolveFailure(registry, DIRECT_SERVICE_KEY);
      report.assertToBe(503, (goneDirect as { code?: number } | undefined)?.code, "direct service absent after dispose");

      const disposeSecond = registry.provide(
        DIRECT_SERVICE_KEY,
        { marker: "direct-v2" },
        "external-owner"
      );
      await server.loader.status();
      statuses = await server.loader.status();
      directStatus = statusOf(statuses, DIRECT_INJECT_FIXTURE);
      report.assertToBe(true, directStatus?.enabled, "re-provide reactivates direct inject plugin");
      report.assertToBe("direct-v2", state.markers.direct, "reactivated direct plugin resolves new value");
      report.assertToBe(2, state.activations.direct, "direct plugin registered exactly twice");
      report.assertToBe(true, tools.has("wp2_direct_tool"), "direct tool restored on re-provide");
      report.assertToBe(
        1,
        prompts.listSections().filter((entry) => entry.name === "wp2:direct").length,
        "direct prompt restored exactly once"
      );

      const disabledDirect = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(DIRECT_INJECT_FIXTURE)}/disable`
      );
      report.assertToBe(201, disabledDirect.status, "disable direct inject HTTP status");
      report.assertToBe(false, disabledDirect.body.enabled, "direct inject disabled response");
      report.assertToBe("inactive", disabledDirect.body.state, "direct inject inactive after explicit disable");
      disposeSecond();
      await server.loader.status();
      const disposeThird = registry.provide(
        DIRECT_SERVICE_KEY,
        { marker: "direct-v3" },
        "external-owner"
      );
      await server.loader.status();
      statuses = await server.loader.status();
      directStatus = statusOf(statuses, DIRECT_INJECT_FIXTURE);
      report.assertToBe(false, directStatus?.enabled, "explicitly disabled direct inject stays down after re-provide");
      report.assertToBe("inactive", directStatus?.state, "explicitly disabled direct inject stays inactive");
      report.assertToBe(2, state.activations.direct, "explicitly disabled direct inject did not reactivate");
      report.assertToBe(false, tools.has("wp2_direct_tool"), "explicitly disabled direct tool stays absent");
      report.assertToBe(false, sectionNames(prompts).includes("wp2:direct"), "explicitly disabled direct prompt stays absent");

      disposeThird();
      await submitReport(reporter, report, {
        status: 200,
        data: {
          directStatus,
          activations: state.activations,
        },
      });
    }
  );
});
