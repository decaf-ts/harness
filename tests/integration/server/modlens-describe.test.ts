import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libModlens,
  MODLENS_PLUGIN,
} from "./modlens-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-modlens-describe-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY = "fake-gemini-key-for-describe";
process.env.MODLENS__PROVIDERS__ANTIGRAVITY__COMMAND =
  "definitely-not-installed-modlens-agy";
process.env.MODLENS__PROVIDERS__CLAUDE_CLI__COMMAND =
  "definitely-not-installed-modlens-claude";
process.env.MODLENS__PROVIDERS__OPENAI__ENABLED = "false";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: modlens provider availability", () => {
  const reporter = installReporter("integration-server-modlens-describe");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2062-modlens-describe" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MODLENS_PLUGIN],
    });
    serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - describe reports configured, missing-command and disabled providers",
    async () => {
      const report = newReport();
      const modlens = await libModlens();
      const described = await modlens.describe();
      const byName = new Map(described.map((entry) => [entry.name, entry]));

      report.assertToBe(5, described.length, "five canonical providers described");
      report.assertToEqual(
        [
          "gemini-api",
          "anthropic",
          "openai",
          "antigravity-cli",
          "claude-cli",
        ],
        described.map((entry) => entry.name),
        "provider order"
      );

      const gemini = byName.get("gemini-api");
      report.assertToBe(true, gemini?.enabled, "gemini enabled");
      report.assertToBe(true, gemini?.available, "gemini available with a key");
      report.assertToContain(String(gemini?.reason), "api key", "gemini reason");

      const anthropic = byName.get("anthropic");
      report.assertToBe(true, anthropic?.enabled, "anthropic enabled");
      report.assertToBe(false, anthropic?.available, "anthropic lacks a key");
      report.assertToContain(String(anthropic?.reason), "no api key", "anthropic reason");

      const openai = byName.get("openai");
      report.assertToBe(false, openai?.enabled, "openai disabled by config");
      report.assertToBe(false, openai?.available, "disabled provider unavailable");
      report.assertToBe(
        "disabled by configuration",
        openai?.reason,
        "disabled reason"
      );

      for (const name of ["antigravity-cli", "claude-cli"]) {
        const agent = byName.get(name);
        report.assertToBe(true, agent?.enabled, `${name} enabled`);
        report.assertToBe(false, agent?.available, `${name} command absent`);
        report.assertToContain(
          String(agent?.reason),
          "not installed",
          `${name} reason`
        );
      }

      report.assertToBe(
        false,
        JSON.stringify(described).includes("fake-gemini-key-for-describe"),
        "no key material in the description"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { described },
      });
    }
  );
});
