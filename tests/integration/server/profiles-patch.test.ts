import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installFixtureModels } from "./fixtures/plugins/harness-fixture-plugin/models";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  BROKEN_BUNDLE_PLUGIN,
  BROKEN_MANIFEST_PLUGIN,
  EXTRA_PLUGIN,
  FIXTURE_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  UNLISTED_PLUGIN,
  bootHarness,
  postJson,
  promptsOf,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-server-workspace-"));
const patchDirectory = mkdtempSync(join(tmpdir(), "harness-server-patch-"));
const patchPath = join(patchDirectory, "harness.patch.json");
const precedencePluginRoot = mkdtempSync(
  join(tmpdir(), "harness-server-precedence-")
);
const PRECEDENCE_PLUGIN = "saa-4909-precedence-plugin";
const precedenceSentinels = {
  module: join(precedencePluginRoot, "module-evaluated"),
  always: join(precedencePluginRoot, "register-always"),
  setup: join(precedencePluginRoot, "definition-setup"),
  register: join(precedencePluginRoot, "register"),
};
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
installFixtureModels();

function writePrecedencePlugin(): void {
  const directory = join(precedencePluginRoot, PRECEDENCE_PLUGIN);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name: PRECEDENCE_PLUGIN,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            bundles: ["./bundle.mjs"],
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  writeFileSync(
    join(directory, "bundle.mjs"),
    `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(precedenceSentinels.module)}, "module-evaluated");
export const precedenceDefinition = {
  id: ${JSON.stringify(PRECEDENCE_PLUGIN)},
  setup() {
    writeFileSync(${JSON.stringify(precedenceSentinels.setup)}, "definition-setup");
  },
};
export const precedenceBundle = {
  name: ${JSON.stringify(`${PRECEDENCE_PLUGIN}-bundle`)},
  registerAlways(ctx) {
    writeFileSync(${JSON.stringify(precedenceSentinels.always)}, "register-always");
    ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(`/${PRECEDENCE_PLUGIN}/always`)},
      handler(_request, response) {
        response.statusCode = 200;
        response.end("always-ok");
      },
    });
  },
  register(ctx) {
    writeFileSync(${JSON.stringify(precedenceSentinels.register)}, "register");
    ctx.effect(ctx.tools.register({
      name: "saa_4909_precedence_tool",
      description: "SAA-4909 strict precedence fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "precedence-tool"; },
    }));
    ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(`/${PRECEDENCE_PLUGIN}/regular`)},
      handler(_request, response) {
        response.statusCode = 200;
        response.end("regular-ok");
      },
    });
  },
};
export const bundles = [precedenceBundle];
`,
    "utf8"
  );
}

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: base profile, patch overlay and plugin toggles", () => {
  const reporter = installReporter("integration-server-profiles-patch");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    writePrecedencePlugin();
    writeFileSync(
      patchPath,
      JSON.stringify(
        {
          prompt: {
            sections: [
              {
                name: "fixture:patch",
                order: -800,
                text: "PATCH OVERLAY SECTION: applied after profile bundles.",
              },
            ],
          },
          settings: {
            guard: "never",
            patch: { applied: true },
          },
          plugins: {
            enable: [EXTRA_PLUGIN, PRECEDENCE_PLUGIN],
            disable: [FIXTURE_PLUGIN],
          },
        },
        null,
        2
      ),
      "utf8"
    );
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1785-profiles-patch" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath,
      pluginRoots: [PLUGIN_FIXTURES_ROOT, precedencePluginRoot],
      enabledPlugins: [
        FIXTURE_PLUGIN,
        BROKEN_MANIFEST_PLUGIN,
        BROKEN_BUNDLE_PLUGIN,
        UNLISTED_PLUGIN,
      ],
      disabledPlugins: [UNLISTED_PLUGIN, PRECEDENCE_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(patchDirectory);
    await removeDir(precedencePluginRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the base profile keeps the SSE surface disabled",
    async () => {
      const report = newReport();
      report.assertToBe("base", server.profile.name, "effective profile");
      report.assertToBe(false, server.sse.isEnabled, "SSE bridge disabled");

      let serviceError: { name?: string; code?: number; message?: string } | undefined;
      try {
        server.sse.stream();
      } catch (error) {
        serviceError = error as {
          name?: string;
          code?: number;
          message?: string;
        };
      }
      report.assertToBeDefined(serviceError, "service stream threw");
      report.assertToContain(
        String(serviceError?.message ?? ""),
        "SseDisabledError",
        "error name"
      );
      report.assertToBe(503, serviceError?.code, "error status code");
      report.assertToContain(
        serviceError?.message,
        "SSE bridge is disabled",
        "error message"
      );

      const route = await request(`${baseUrl}/sse/events/stream`);
      report.assertToBe(
        404,
        route.status,
        "base profile does not mount the SSE controllers"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { profile: server.profile.name, route: route.status },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the patch overlay appends a prompt section and merges settings",
    async () => {
      const report = newReport();
      const settings = await request<Record<string, any>>(`${baseUrl}/settings`);
      report.assertToBe(200, settings.status, "settings status");
      report.assertToBe("global", settings.body.id, "settings id");
      report.assertToBe("never", settings.body.values?.guard, "patched guard");
      report.assertToBe(
        true,
        settings.body.values?.patch?.applied,
        "patched settings merged"
      );
      report.assertToBe(
        "mock",
        settings.body.values?.llm?.provider,
        "environment defaults retained"
      );

      const assembled = await promptsOf().assemble({});
      report.assertToContain(
        assembled.system,
        "PATCH OVERLAY SECTION",
        "patch prompt section present"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { settings: settings.body, system: assembled.system },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - patch plugin enable/disable keys are honoured and the endpoint toggles effects",
    async () => {
      const report = newReport();
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const fixture = plugins.body.find((plugin) => plugin.name === FIXTURE_PLUGIN);
      const extra = plugins.body.find((plugin) => plugin.name === EXTRA_PLUGIN);
      report.assertToBe(false, fixture?.enabled, "patch disabled the fixture plugin");
      report.assertToBe(true, extra?.enabled, "patch enabled the extra plugin");
      report.assertToBe(
        undefined,
        toolsOf().get("fixture_echo"),
        "disabled plugin tool absent"
      );

      let assembled = await promptsOf().assemble({});
      report.assertToContain(
        assembled.system,
        "FIXTURE EXTRA SECTION",
        "enabled plugin prompt present"
      );
      report.assertToBe(
        false,
        assembled.system.includes("FIXTURE PROMPT SECTION"),
        "disabled plugin prompt absent"
      );

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/harness-fixture-widgets`,
        { id: "widget-patch", label: "Patched Widget" }
      );
      report.assertToBe(
        404,
        created.status,
        "plugin model route is unmounted after the patch disabled the plugin"
      );

      const enabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${FIXTURE_PLUGIN}/enable`,
        { method: "POST" }
      );
      report.assertToBe(201, enabled.status, "enable status");
      report.assertToBe(true, enabled.body.enabled, "fixture plugin re-enabled");
      report.assertToBeDefined(
        toolsOf().get("fixture_echo"),
        "re-enabled plugin tool restored"
      );
      assembled = await promptsOf().assemble({});
      report.assertToContain(
        assembled.system,
        "FIXTURE PROMPT SECTION",
        "re-enabled plugin prompt restored"
      );
      const restored = await postJson<Record<string, any>>(
        `${baseUrl}/harness-fixture-widgets`,
        { id: "widget-patch", label: "Patched Widget" }
      );
      report.assertToBe(
        201,
        restored.status,
        "re-enabled plugin model route restored"
      );

      const broken = plugins.body.filter((plugin) =>
        [BROKEN_MANIFEST_PLUGIN, BROKEN_BUNDLE_PLUGIN].includes(plugin.name)
      );
      report.assertToBe(2, broken.length, "broken plugins discovered");
      for (const plugin of broken) {
        report.assertToBe(false, plugin.enabled, `${plugin.name} disabled`);
        report.assertToContain(plugin.error, "PluginLoadError", `${plugin.name} error`);
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { plugins: plugins.body, system: assembled.system },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a plugin named in both the boot allowlist and the boot kill-switch stays inactive",
    async () => {
      const report = newReport();
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const unlisted = plugins.body.find(
        (plugin) => plugin.name === UNLISTED_PLUGIN
      );
      report.assertToBeDefined(unlisted, "both-lists plugin discovered");
      report.assertToBe(
        false,
        unlisted?.enabled,
        "disabled wins over the boot allowlist"
      );
      report.assertToBe(
        "process",
        unlisted?.trustModel,
        "both-lists plugin trust model"
      );
      report.assertToBe(
        undefined,
        toolsOf().get("unlisted_echo"),
        "both-lists plugin tool absent"
      );
      const assembled = await promptsOf().assemble({});
      report.assertToBe(
        false,
        assembled.system.includes("UNLISTED PROMPT SECTION"),
        "both-lists plugin prompt absent"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { unlisted: unlisted ?? null },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - a plugin in both the boot kill-switch and the patch enable list stays disabled at boot",
    async () => {
      const report = newReport();
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const precedence = plugins.body.find(
        (plugin) => plugin.name === PRECEDENCE_PLUGIN
      );
      report.assertToBeDefined(precedence, "precedence plugin discovered");
      report.assertToBe(false, precedence?.enabled, "boot disabled wins over patch enable");
      report.assertToBe("inactive", precedence?.state, "precedence plugin inactive");
      for (const [label, file] of Object.entries(precedenceSentinels)) {
        report.assertToBe(false, existsSync(file), `precedence ${label} sentinel absent`);
      }
      report.assertToBe(
        undefined,
        toolsOf().get("saa_4909_precedence_tool"),
        "precedence plugin tool absent"
      );
      for (const path of [
        `/${PRECEDENCE_PLUGIN}/regular`,
        `/${PRECEDENCE_PLUGIN}/always`,
      ]) {
        const route = await request(`${baseUrl}${path}`);
        report.assertToBe(404, route.status, `${path} returns 404`);
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { precedence: precedence ?? null },
      });
    }
  );
});
