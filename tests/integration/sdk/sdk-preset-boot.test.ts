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
import { afterAll, describe, vi } from "vitest";

const homeRoot = mkdtempSync(join(tmpdir(), "harness-sdk-preset-home-"));

process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__PORT = "0";
process.env.HARNESS__HOST = "127.0.0.1";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("SDK preset boot integration", () => {
  const reporter = installReporter("integration-sdk-preset-boot");

  afterAll(async () => {
    await removeDir(homeRoot);
  });

  void itReportsOnFailure(
    "bootHarnessSdkRuntime exposes the five-preset web roster with standard as default",
    async () => {
      const report = newReport();
      const { bootHarnessSdkRuntime } = await import(
        "../../../src/backend/sdk/server"
      );
      const runtime = await bootHarnessSdkRuntime({
        persistence: {
          adapter: "ram",
          alias: `sdk-preset-boot-${Date.now()}`,
        },
        patchPath: false,
      });

      try {
        report.assertToBeDefined(runtime.presets, "SDK exposes a preset surface");
        const presets = runtime.presets!;
        const rows = presets.list();
        const ids = rows.map((row) => row.id);
        report.assertToEqual(
          ["standard", "chat", "ptc", "minimal", "cordis"],
          ids,
          "five-preset web roster in order"
        );
        report.assertToBe(
          "standard",
          presets.selectedId(),
          "standard preset selected by default"
        );
        report.assertToBe(
          true,
          rows.find((row) => row.id === "standard")?.isDefault,
          "standard preset flagged default"
        );

        const chat = presets.composition("chat");
        report.assertToBe(
          "You are a helpful assistant.",
          chat.systemPrompt,
          "chat persona is available from the booted registry"
        );
        report.assertToEqual(
          ["latest-reminder", "web_fetch"],
          chat.toolNames,
          "chat tool composition"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { ids, selected: presets.selectedId() },
        });
      } finally {
        await runtime.close();
      }
    }
  );
});
