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
import {
  postJson,
  request,
  serverUrl,
} from "./server-support";
import {
  bootHarnessFromLib,
  libLlm,
  PROVIDERS_PLUGIN,
} from "./providers-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-providers-off-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-providers-off-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface ProviderView {
  id: string;
  models: string[];
  [key: string]: any;
}

const CUSTOM_PROVIDER = {
  id: "runtime-provider",
  label: "Runtime provider",
  baseUrl: "https://api.example.com/v1",
  models: ["runtime-a", "runtime-b"],
  defaultModel: "runtime-a",
};

function providersPagePresent(
  contributions: { contributionsOfKind(kind: string): Array<{ id: string }> }
): boolean {
  return contributions
    .contributionsOfKind("page")
    .some((entry) => entry.id === "providers");
}

describe("harness server integration: providers plugin disabled state", () => {
  const reporter = installReporter("integration-server-providers-plugin-disabled");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4399-providers-disabled" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - booting without the plugin leaves /providers absent",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === PROVIDERS_PLUGIN);
      report.assertToBeDefined(plugin, "providers plugin discovered");
      report.assertToBe(2, plugin?.manifest.apiVersion, "manifest apiVersion 2");

      const status = (await server.loader.status()).find(
        (entry) => entry.name === PROVIDERS_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "providers plugin not enabled");

      report.assertToBe(
        404,
        (await request(`${baseUrl}/providers`)).status,
        "GET /providers is 404"
      );
      report.assertToBe(
        404,
        (await request(`${baseUrl}/providers/default`)).status,
        "GET /providers/default is 404"
      );
      report.assertToBe(
        404,
        (await postJson(`${baseUrl}/providers`, CUSTOM_PROVIDER)).status,
        "POST /providers is 404"
      );
      report.assertToBe(
        false,
        providersPagePresent(server.contributions),
        "providers page contribution absent"
      );

      const ai = await request<ProviderView[]>(`${baseUrl}/ai/providers`);
      report.assertToBe(200, ai.status, "GET /ai/providers status");
      report.assertToBe(
        false,
        ai.body.some((entry) => entry.id === CUSTOM_PROVIDER.id),
        "no custom provider in /ai/providers"
      );

      await submitReport(reporter, report, {
        status: status?.enabled,
        data: { routes: "404", pages: server.contributions.contributionsOfKind("page") },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - runtime enable mounts /providers and registers the custom provider",
    async () => {
      const report = newReport();

      const enabled = await server.loader.setEnabled(PROVIDERS_PLUGIN, true);
      report.assertToBe(true, enabled.enabled, "runtime enable status");
      report.assertToBe(
        200,
        (await request(`${baseUrl}/providers`)).status,
        "GET /providers after enable"
      );
      report.assertToBe(
        false,
        providersPagePresent(server.contributions),
        "no providers page contribution (providers live in Settings)"
      );

      const created = await postJson<ProviderView>(
        `${baseUrl}/providers`,
        CUSTOM_PROVIDER
      );
      report.assertToBe(201, created.status, "POST /providers after enable");

      const llm = await libLlm();
      report.assertToBe(
        true,
        llm.hasProvider(CUSTOM_PROVIDER.id),
        "custom provider registered with the selector"
      );
      const ai = await request<ProviderView[]>(`${baseUrl}/ai/providers`);
      report.assertToContain(
        ai.body.map((entry) => entry.id),
        CUSTOM_PROVIDER.id,
        "custom provider in /ai/providers"
      );

      await submitReport(reporter, report, {
        status: enabled.enabled,
        data: { created: created.body, ai: ai.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - the manifest adds no new contribution kind and leaves as-graph alone",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === PROVIDERS_PLUGIN);
      report.assertToBe(2, plugin?.manifest.apiVersion, "apiVersion stays 2");
      report.assertToEqual(
        ["controllers", "events", "llm", "models", "services"],
        [...(plugin?.manifest.capabilities ?? [])].sort(),
        "declared capabilities unchanged"
      );
      report.assertToBe(
        false,
        (plugin?.manifest.capabilities ?? []).some((capability) =>
          capability.toLowerCase().includes("graph")
        ),
        "no graph capability"
      );

      const owned = server.contributions.contributions("providers");
      report.assertToBeDefined(owned, "providers contributions available");
      const llmProviders = server.contributions.llmProviders("providers");
      report.assertToContain(
        llmProviders.map((entry) => entry.id),
        CUSTOM_PROVIDER.id,
        "custom provider in the contribution catalog"
      );
      const kinds = [
        ...new Set([
          ...owned.map((entry) => entry.kind),
          ...llmProviders.map(() => "llm-provider"),
        ]),
      ].sort();
      report.assertToEqual(
        ["llm-provider"],
        kinds,
        "only the llm-provider kind is contributed"
      );
      report.assertToBe(
        false,
        kinds.some((kind) => kind.toLowerCase().includes("graph")),
        "providers contributes no graph kind"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { manifest: plugin?.manifest, kinds },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - disabling unwinds the route and the provider registration",
    async () => {
      const report = newReport();

      const disabled = await server.loader.setEnabled(PROVIDERS_PLUGIN, false);
      report.assertToBe(false, disabled.enabled, "runtime disable status");
      report.assertToBe(
        404,
        (await request(`${baseUrl}/providers`)).status,
        "GET /providers after disable"
      );
      report.assertToBe(
        false,
        server.contributions
          .llmProviders("providers")
          .some((entry) => entry.id === CUSTOM_PROVIDER.id),
        "custom provider removed from the contribution catalog"
      );

      const llm = await libLlm();
      report.assertToBe(
        false,
        llm.hasProvider(CUSTOM_PROVIDER.id),
        "custom provider unregistered from the selector"
      );
      const ai = await request<ProviderView[]>(`${baseUrl}/ai/providers`);
      report.assertToBe(
        false,
        ai.body.some((entry) => entry.id === CUSTOM_PROVIDER.id),
        "custom provider gone from /ai/providers"
      );

      await submitReport(reporter, report, {
        status: disabled.enabled,
        data: { ai: ai.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - re-enabling restores the custom provider from its persisted row",
    async () => {
      const report = newReport();

      const enabled = await server.loader.setEnabled(PROVIDERS_PLUGIN, true);
      report.assertToBe(true, enabled.enabled, "runtime re-enable status");
      report.assertToBe(
        false,
        providersPagePresent(server.contributions),
        "no providers page contribution (providers live in Settings)"
      );

      const list = await request<ProviderView[]>(`${baseUrl}/providers`);
      report.assertToBe(200, list.status, "GET /providers after re-enable");
      report.assertToContain(
        list.body.map((entry) => entry.id),
        CUSTOM_PROVIDER.id,
        "persisted provider replayed"
      );

      const llm = await libLlm();
      report.assertToBe(
        true,
        llm.hasProvider(CUSTOM_PROVIDER.id),
        "persisted provider registered with the selector"
      );
      const ai = await request<ProviderView[]>(`${baseUrl}/ai/providers`);
      report.assertToContain(
        ai.body.map((entry) => entry.id),
        CUSTOM_PROVIDER.id,
        "persisted provider back in /ai/providers"
      );

      await request(`${baseUrl}/providers/${CUSTOM_PROVIDER.id}`, {
        method: "DELETE",
      });

      await submitReport(reporter, report, {
        status: enabled.enabled,
        data: { providers: list.body, ai: ai.body },
      });
    }
  );
});
