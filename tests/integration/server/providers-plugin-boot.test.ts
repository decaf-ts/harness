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
  putJson,
  request,
  serverUrl,
} from "./server-support";
import {
  bootHarnessFromLib,
  libLlm,
  PROVIDERS_PLUGIN,
  providersPluginDirectory,
} from "./providers-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-providers-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-providers-home-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-providers-data-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.PROVIDERS_TEST_KEY = "sk-live-LEAK";
process.env.PROVIDERS_UNLISTED_KEY = "sk-live-UNLISTED";

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
  if (/^HARNESS__PROVIDERS__ALLOWED_HOSTS$/.test(key)) delete process.env[key];
  if (/^HARNESS__PROVIDERS__ENV_CREDENTIALS$/.test(key)) delete process.env[key];
}
process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = "PROVIDERS_TEST_KEY";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface ProviderView {
  id: string;
  models: string[];
  defaultModel: string;
  credentialRef?: string;
  hasCredential: boolean;
  enabled: boolean;
  [key: string]: any;
}

interface DefaultView {
  provider: string;
  model: string;
}

const CUSTOM_PROVIDER = {
  id: "custom-openai",
  label: "Custom OpenAI-compatible",
  baseUrl: "https://api.example.com/v1",
  models: ["custom-a", "custom-b"],
  defaultModel: "custom-a",
  credentialRef: "${credential:PROVIDERS_TEST_KEY}",
};

describe("harness server integration: providers plugin boot, CRUD, selection, defaults", () => {
  const reporter = installReporter("integration-server-providers-plugin-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: {
        adapter: "fs",
        root: dataRoot,
        alias: "saa-4399-providers-boot",
      },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [PROVIDERS_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    await removeDir(dataRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the loader activates the providers plugin and mounts /providers empty",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === PROVIDERS_PLUGIN);
      report.assertToBeDefined(plugin, "providers plugin discovered");
      report.assertToBe(
        providersPluginDirectory(),
        plugin?.directory,
        "providers plugin resolved through the workspace symlink"
      );
      report.assertToBe(2, plugin?.manifest.apiVersion, "manifest apiVersion 2");
      report.assertToBe("providers", plugin?.manifest.id, "manifest id");

      const status = (await server.loader.status()).find(
        (entry) => entry.name === PROVIDERS_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "providers plugin enabled");
      report.assertToBe(undefined, status?.error, "providers plugin has no error");

      const pages = server.contributions
        .contributionsOfKind("page")
        .map((entry) => entry.id);
      report.assertToBe(
        false,
        pages.includes("providers"),
        "no providers page contribution (providers live in Settings)"
      );

      const list = await request<ProviderView[]>(`${baseUrl}/providers`);
      report.assertToBe(200, list.status, "GET /providers status");
      report.assertToEqual([], list.body, "GET /providers starts empty");

      await submitReport(reporter, report, {
        status: list.status,
        data: { plugin: status, pages },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - create lists the provider, redacts its key, and exposes it in /ai/providers",
    async () => {
      const report = newReport();

      const created = await postJson<ProviderView>(
        `${baseUrl}/providers`,
        CUSTOM_PROVIDER
      );
      report.assertToBe(201, created.status, "POST /providers status");
      report.assertToBe("custom-openai", created.body.id, "created id");
      report.assertToBe(
        "${credential:PROVIDERS_TEST_KEY}",
        created.body.credentialRef,
        "credential reference normalized"
      );
      report.assertToBe(true, created.body.hasCredential, "hasCredential true");

      const list = await request<ProviderView[]>(`${baseUrl}/providers`);
      report.assertToBe(200, list.status, "GET /providers status");
      report.assertToContain(
        list.body.map((entry) => entry.id),
        "custom-openai",
        "custom provider listed"
      );
      report.assertToBe(
        false,
        list.text.includes("sk-live-LEAK"),
        "GET /providers does not leak the resolved key"
      );

      const ai = await request<ProviderView[]>(`${baseUrl}/ai/providers`);
      report.assertToBe(200, ai.status, "GET /ai/providers status");
      const custom = ai.body.find((entry) => entry.id === "custom-openai");
      report.assertToBeDefined(custom, "custom provider in /ai/providers");
      report.assertToEqual(
        ["custom-a", "custom-b"],
        custom?.models,
        "custom provider models"
      );
      report.assertToBe(
        false,
        ai.text.includes("sk-live-LEAK"),
        "GET /ai/providers does not leak the resolved key"
      );

      const rawCreate = await postJson(`${baseUrl}/providers`, {
        ...CUSTOM_PROVIDER,
        id: "raw-key-provider",
        credentialRef: "sk-live-raw",
      });
      report.assertToBe(400, rawCreate.status, "raw key create is rejected");

      const unlistedCreate = await postJson(`${baseUrl}/providers`, {
        ...CUSTOM_PROVIDER,
        id: "unlisted-env-provider",
        credentialRef: "${credential:PROVIDERS_UNLISTED_KEY}",
      });
      report.assertToBe(
        400,
        unlistedCreate.status,
        "unlisted environment credential is rejected"
      );
      report.assertToBe(
        false,
        unlistedCreate.text.includes("sk-live-UNLISTED"),
        "unlisted environment credential rejection does not leak the secret"
      );

      const rawSettings = await putJson<ProviderView>(
        `${baseUrl}/providers/custom-openai/settings`,
        { values: { apiKey: "sk-live-form" } }
      );
      report.assertToBe(200, rawSettings.status, "raw apiKey settings onboarded");
      report.assertToBe(
        true,
        rawSettings.body.hasCredential,
        "onboarded settings has a credential"
      );
      report.assertToBe(
        "${credential:HARNESS_PROVIDER_637573746F6D2D6F70656E6169_API_KEY}",
        rawSettings.body.credentialRef,
        "onboarded raw key is stored behind the reserved provider reference"
      );
      report.assertToBe(
        false,
        rawSettings.text.includes("sk-live-form"),
        "onboarded settings response does not leak the raw key"
      );

      const afterOnboard = await request<ProviderView[]>(`${baseUrl}/providers`);
      report.assertToBe(
        false,
        afterOnboard.text.includes("sk-live-form"),
        "GET /providers does not leak the onboarded raw key"
      );

      const rawRefSettings = await putJson(
        `${baseUrl}/providers/custom-openai/settings`,
        { values: { credentialRef: "sk-live-form-raw" } }
      );
      report.assertToBe(
        400,
        rawRefSettings.status,
        "raw credentialRef settings is rejected"
      );

      const unlistedSettings = await putJson(
        `${baseUrl}/providers/custom-openai/settings`,
        { values: { apiKey: "${credential:PROVIDERS_UNLISTED_KEY}" } }
      );
      report.assertToBe(
        400,
        unlistedSettings.status,
        "unlisted environment credential settings is rejected"
      );

      const tokenSettings = await putJson<ProviderView>(
        `${baseUrl}/providers/custom-openai/settings`,
        {
          values: {
            apiKey: "${credential:PROVIDERS_TEST_KEY}",
            model: "custom-b",
          },
        }
      );
      report.assertToBe(200, tokenSettings.status, "token settings accepted");
      report.assertToBe(
        "custom-a",
        tokenSettings.body.defaultModel,
        "the first enabled model stays the default"
      );
      report.assertToBe(
        "${credential:PROVIDERS_TEST_KEY}",
        tokenSettings.body.credentialRef,
        "allowlisted environment credential restored"
      );
      report.assertToBe(
        false,
        tokenSettings.text.includes("sk-live-LEAK"),
        "token settings response does not leak the resolved key"
      );

      await submitReport(reporter, report, {
        status: created.status,
        data: { created: created.body, ai: ai.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - the custom provider is selectable and the default selection round-trips",
    async () => {
      const report = newReport();
      const llm = await libLlm();

      const calls: string[] = [];
      const fakeFetch = (async (input: any) => {
        calls.push(String(input));
        return new Response("data: [DONE]\n\n", {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }) as unknown as typeof fetch;

      const descriptor = await llm.selectProvider("custom-openai", {
        model: "custom-b",
        fetch: fakeFetch,
      });
      report.assertToBe("custom-openai", descriptor.id, "selected descriptor id");
      report.assertToEqual(
        ["custom-a", "custom-b"],
        descriptor.models,
        "selected descriptor models"
      );
      report.assertToBe("custom-openai", llm.provider, "selector provider");
      report.assertToBe("custom-b", llm.modelName, "selector model");
      report.assertToBe(true, llm.ready, "selector is ready");
      report.assertToBe(0, calls.length, "selectProvider issues no network call");

      const set = await putJson<DefaultView>(`${baseUrl}/providers/default`, {
        provider: "custom-openai",
        model: "custom-b",
      });
      report.assertToBe(200, set.status, "PUT /providers/default status");
      report.assertToBe("custom-openai", set.body.provider, "default provider");
      report.assertToBe("custom-b", set.body.model, "default model");

      const read = await request<DefaultView>(`${baseUrl}/providers/default`);
      report.assertToBe(200, read.status, "GET /providers/default status");
      report.assertToBe("custom-openai", read.body.provider, "default read back");
      report.assertToBe("custom-b", read.body.model, "default model read back");
      report.assertToEqual(
        { provider: "custom-openai", model: "custom-b" },
        llm.defaultSelectionSnapshot,
        "selector applies the persisted default"
      );

      await submitReport(reporter, report, {
        status: set.status,
        data: { descriptor, default: read.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - the test route refuses a link-local address and removal unregisters the provider",
    async () => {
      const report = newReport();
      const llm = await libLlm();

      const loopback = await postJson<ProviderView>(`${baseUrl}/providers`, {
        id: "link-local-dev",
        label: "Link-local dev",
        baseUrl: "http://169.254.0.8/v1",
        models: ["dev-model"],
        defaultModel: "dev-model",
      });
      report.assertToBe(201, loopback.status, "link-local provider created");
      const tested = await postJson(
        `${baseUrl}/providers/link-local-dev/test`,
        {}
      );
      report.assertToBe(403, tested.status, "link-local connection test blocked");
      report.assertToBe(
        false,
        tested.text.includes("sk-live-LEAK"),
        "connection-test failure is secret safe"
      );
      await request(`${baseUrl}/providers/link-local-dev`, { method: "DELETE" });

      const removed = await request(
        `${baseUrl}/providers/custom-openai`,
        { method: "DELETE" }
      );
      report.assertToBe(200, removed.status, "DELETE /providers/:id status");

      const ai = await request<ProviderView[]>(`${baseUrl}/ai/providers`);
      report.assertToBe(
        false,
        ai.body.some((entry) => entry.id === "custom-openai"),
        "removed provider no longer in /ai/providers"
      );
      report.assertToBe(
        false,
        llm.hasProvider("custom-openai"),
        "removed provider unregistered from the selector"
      );

      await submitReport(reporter, report, {
        status: removed.status,
        data: { tested: tested.status, providers: ai.body },
      });
    }
  );
});
