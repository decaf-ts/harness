import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { bootHarness, toolsOf } from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-pty-boot-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: harness-pty registers at boot", () => {
  const reporter = installReporter("integration-server-pty-service-boot");
  let server: Awaited<ReturnType<typeof bootHarness>>;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-2512-pty-boot" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - booting the real server registers harness-pty and its pty tool",
    async () => {
      const report = newReport();

      let pty: { dispose?: () => Promise<void> } | undefined;
      let resolveError: string | undefined;
      try {
        pty = Service.get("harness-pty");
      } catch (error: unknown) {
        resolveError = error instanceof Error ? error.message : String(error);
      }
      report.assertToBe(
        undefined,
        resolveError,
        "Service.get('harness-pty') resolves without No Service found"
      );
      report.assertToBeDefined(pty, "harness-pty service instance");
      report.assertToBe(
        "HarnessPtyService",
        pty?.constructor?.name,
        "harness-pty resolves to the HarnessPtyService singleton"
      );

      const registry = toolsOf() as unknown as ToolRegistry;
      const ptyTool = registry.get("pty");
      report.assertToBeDefined(ptyTool, "pty tool registered at boot");
      report.assertToBe(
        "pty",
        (ptyTool as { name?: string } | undefined)?.name,
        "registered tool name is pty"
      );

      const names = registry.list().map((tool) => tool.name);
      report.assertToContain(names, "pty", "pty present in tool registry list");
      report.assertToContain(
        names,
        "bash_persistent",
        "bash_persistent present in tool registry list"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          serviceName: pty?.constructor?.name,
          registeredTool: (ptyTool as { name?: string } | undefined)?.name,
          tools: names,
        },
      });
    }
  );
});
