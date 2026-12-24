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
  toolCall,
} from "../../unit/core/tools/support";
import { postJson, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  MODLENS_PLUGIN,
  MODLENS_TOOL,
  type LibToolRegistry,
} from "./modlens-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-modlens-guard-ask-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__GUARD__MODE = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__APPROVAL__BROKER = "false";
process.env.MODLENS__TOOL__REQUIRES_APPROVAL = "true";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: guard ask denies modlens before provider work", () => {
  const reporter = installReporter("integration-server-modlens-guard-ask");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2062-modlens-guard-ask" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MODLENS_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - MODLENS__TOOL__REQUIRES_APPROVAL=true flips the flag and ask fails closed before any read",
    async () => {
      const report = newReport();
      const registry = await libService<LibToolRegistry>("harness-tools");
      const tool = registry.get(MODLENS_TOOL) as Record<string, any> | undefined;

      report.assertToBeDefined(tool, "modlens_read_image registered");
      report.assertToBe(
        true,
        tool?.requiresApproval,
        "approval flag flipped by configuration"
      );
      report.assertToBe(
        true,
        tool?.definition?.().requiresApproval,
        "definition carries the approval flag"
      );

      const session = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "modlens guard ask" }
      );
      report.assertToBe(201, session.status, "session created");
      const sessionId = session.body.sessionId as string;

      const [result] = await registry.execute(sessionId, [
        toolCall("modlens-ask-call", MODLENS_TOOL, {
          path: join(workspaceRoot, "never-read.png"),
        }),
      ]);

      report.assertToBe(true, result.isError, "denied result isError");
      report.assertToBe("ApprovalError", result.error?.name, "denial error name");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        result.error?.code,
        "ask without a handler fails closed"
      );
      report.assertToContain(result.content, "was denied", "denial content");
      report.assertToBe(
        false,
        result.content.includes("Input image not found"),
        "the tool body never read the image"
      );
      report.assertToBe(
        false,
        result.content.includes("No vision provider"),
        "no provider selection ran"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { tool, result },
      });
    }
  );
});
