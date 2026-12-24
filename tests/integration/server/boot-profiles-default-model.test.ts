import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { afterAll, describe, vi } from "vitest";

const homeRoot = mkdtempSync(join(tmpdir(), "harness-boot-profiles-home-"));
const patchDirectory = mkdtempSync(join(tmpdir(), "harness-boot-profiles-patch-"));

process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 40000, hookTimeout: 40000 });

interface Failure {
  code?: number;
  message?: string;
}

interface BootOptions {
  profile?: string;
  port?: number;
  host?: string;
  patchPath?: string | false;
  pluginRoots?: string[];
  commandLine?: readonly string[];
  agentDefaultModel?: { provider?: string; model?: string };
  persistence: { adapter: "ram" | "fs"; alias: string; root?: string };
}

async function boot(options: BootOptions) {
  const { bootstrapHarnessServer } = await import(
    "../../../src/backend/server/bootstrap"
  );
  return bootstrapHarnessServer(options);
}

async function captureBoot(
  options: BootOptions
): Promise<{ server?: Awaited<ReturnType<typeof boot>>; failure?: Failure }> {
  try {
    return { server: await boot(options) };
  } catch (error) {
    return { failure: error as Failure };
  }
}

function llmSelector() {
  return Service.get("harness-llm") as {
    provider: string;
    modelName: string;
    defaultSelectionSnapshot?: { provider: string; model: string };
  };
}

describe("harness server integration: boot profiles and agent default model", () => {
  const reporter = installReporter("integration-boot-profiles-default-model");

  afterAll(async () => {
    await removeDir(homeRoot);
    await removeDir(patchDirectory);
  });

  void itReportsOnFailure(
    "STEP 1 - the base profile boots with SSE disabled and a normalized config",
    async () => {
      const report = newReport();
      const server = await boot({
        profile: "base",
        port: 0,
        host: "127.0.0.1",
        patchPath: false,
        pluginRoots: [],
        persistence: { adapter: "ram", alias: "saa-2631-base" },
      });
      try {
        report.assertToBe("base", server.profile.name, "effective profile name");
        report.assertToBe("base", server.config.profile, "resolved config profile");
        report.assertToBe("ram", server.config.persistence.adapter, "adapter");
        report.assertToBe(false, server.sse.isEnabled, "SSE disabled on base");
        report.assertToBe(
          false,
          server.profile.bundles.includes("web-app"),
          "base profile omits the web bundle"
        );
        report.assertToBe(
          undefined,
          server.defaultModel.defaultSelection,
          "no default model without config"
        );
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { profile: "base" },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the web profile boots with SSE enabled and the web bundle mounted",
    async () => {
      const report = newReport();
      const server = await boot({
        profile: "web",
        port: 0,
        host: "127.0.0.1",
        patchPath: false,
        pluginRoots: [],
        persistence: { adapter: "ram", alias: "saa-2631-web" },
      });
      try {
        report.assertToBe("web", server.profile.name, "effective profile name");
        report.assertToBe("web", server.config.profile, "resolved config profile");
        report.assertToBe(true, server.sse.isEnabled, "SSE enabled on web");
        report.assertToBe(
          true,
          server.profile.bundles.includes("web-app"),
          "web profile mounts the web bundle"
        );
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { profile: "web" },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - an unknown profile fails loud with a ConfigurationError",
    async () => {
      const report = newReport();
      const { failure, server } = await captureBoot({
        profile: "bogus",
        patchPath: false,
        pluginRoots: [],
        persistence: { adapter: "ram", alias: "saa-2631-bogus" },
      });
      if (server) await server.close();

      report.assertToBeDefined(failure, "unknown profile throws");
      report.assertToBe(400, failure?.code, "error status");
      report.assertToContain(
        String(failure?.message ?? ""),
        "ConfigurationError",
        "error name"
      );

      await submitReport(reporter, report, { status: 200, data: { failure } });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - command-line profile and port are applied to the booted server",
    async () => {
      const report = newReport();
      const server = await boot({
        port: undefined,
        patchPath: false,
        pluginRoots: [],
        commandLine: ["--profile", "base", "--port", "0", "--app-flag", "kept"],
        persistence: { adapter: "ram", alias: "saa-2631-cmdline" },
      });
      try {
        report.assertToBe("base", server.config.profile, "CLI profile applied");
        report.assertToBe(0, server.config.port, "CLI port applied");
        report.assertToBe("base", server.profile.name, "effective profile");
        report.assertToBe(0, server.port, "server port snapshot");
        report.assertToEqual(
          ["--app-flag", "kept"],
          server.config.rest,
          "unrecognized args handed to the app"
        );
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { config: server.config },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - a patch agentDefaultModel sets the registry default and the selector model",
    async () => {
      const report = newReport();
      const patchPath = join(patchDirectory, "agent-default.patch.json");
      writeFileSync(
        patchPath,
        JSON.stringify(
          { agentDefaultModel: { provider: "mock", model: "mock-model" } },
          null,
          2
        ),
        "utf8"
      );

      const server = await boot({
        profile: "base",
        port: 0,
        patchPath,
        pluginRoots: [],
        persistence: { adapter: "ram", alias: "saa-2631-patch" },
      });
      try {
        report.assertToEqual(
          { provider: "mock", model: "mock-model" },
          server.defaultModel.defaultSelection,
          "patch default model applied to the registry"
        );
        const llm = llmSelector();
        report.assertToBe("mock", llm.provider, "selector provider");
        report.assertToBe("mock-model", llm.modelName, "selector model name");
        report.assertToEqual(
          { provider: "mock", model: "mock-model" },
          llm.defaultSelectionSnapshot,
          "selector default selection"
        );
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { defaultSelection: server.defaultModel.defaultSelection },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - an explicit agentDefaultModel option wins over an invalid patch default",
    async () => {
      const report = newReport();
      const patchPath = join(patchDirectory, "explicit-wins.patch.json");
      writeFileSync(
        patchPath,
        JSON.stringify(
          {
            agentDefaultModel: {
              provider: "mock",
              model: "invalid-mock-model",
            },
          },
          null,
          2
        ),
        "utf8"
      );

      const server = await boot({
        profile: "base",
        port: 0,
        patchPath,
        pluginRoots: [],
        agentDefaultModel: { provider: "mock", model: "mock-model" },
        persistence: { adapter: "ram", alias: "saa-2631-explicit" },
      });
      try {
        report.assertToEqual(
          { provider: "mock", model: "mock-model" },
          server.defaultModel.defaultSelection,
          "explicit selection ignored the invalid patch"
        );
        const llm = llmSelector();
        report.assertToBe("mock", llm.provider, "selector provider");
        report.assertToBe("mock-model", llm.modelName, "selector model name");
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { defaultSelection: server.defaultModel.defaultSelection },
      });
    }
  );
});
