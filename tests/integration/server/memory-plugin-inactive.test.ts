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
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libEventBus,
  libPrompts,
  libService,
  libSessionsApi,
  MEMORY_PLUGIN,
  systemText,
  type CapturedLlmRequest,
  type LibToolRegistry,
} from "./memory-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-memory-inactive-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: memory plugin stays inactive when not allowlisted", () => {
  const reporter = installReporter("integration-server-memory-inactive");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2053-memory-inactive" },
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
  });

  void itReportsOnFailure(
    "STEP 1 - the discovered plugin is inactive: no tools, no prompt sections, no view and no memory context",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      report.assertToBe(
        true,
        discovered.some((entry) => entry.name === MEMORY_PLUGIN),
        "memory plugin discovered"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === MEMORY_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "loader keeps it disabled");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "GET /plugins status");
      const listed = plugins.body.find((entry) => entry.name === MEMORY_PLUGIN);
      report.assertToBeDefined(listed, "memory plugin listed");
      report.assertToBe(false, listed?.enabled, "GET /plugins shows disabled");

      const registry = await libService<LibToolRegistry>("harness-tools");
      report.assertToBe(
        undefined,
        registry.get("mnemon_view_route"),
        "mnemon_view_route absent"
      );
      report.assertToBe(
        undefined,
        registry.get("mnemon_view_action"),
        "mnemon_view_action absent"
      );

      const prompts = await libPrompts();
      const assembled = await prompts.assemble({});
      const sectionNames = assembled.sections.map((section) => section.name);
      report.assertToBe(
        false,
        sectionNames.includes("mnemon:snapshot-history"),
        "no snapshot-history section"
      );
      report.assertToBe(
        false,
        sectionNames.includes("mnemon:routing"),
        "no routing section"
      );
      report.assertToBe(
        false,
        assembled.system.includes("PINNED RUNTIME MEMORY"),
        "no runtime memory prompt context"
      );

      let viewError: unknown;
      try {
        await libService("harness-memory-views");
      } catch (error: unknown) {
        viewError = error;
      }
      report.assertToBeDefined(viewError, "no View service was composed/registered");

      const captured: CapturedLlmRequest[] = [];
      const dispose = (await libEventBus()).register<CapturedLlmRequest>(
        "agent/request",
        "serial",
        (payload) => {
          captured.push(JSON.parse(JSON.stringify(payload)));
          return payload;
        }
      );
      try {
        const created = await postJson<Record<string, any>>(
          `${baseUrl}/sessions`,
          { title: "memory inactive turn" }
        );
        const sessionId = String(created.body.sessionId);
        await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
          content: "hello",
        });
        const sessionsApi = await libSessionsApi();
        await sessionsApi.whenIdle(sessionId);

        report.assertToBe(1, captured.length, "turn captured");
        const system = systemText(captured[0]);
        report.assertToBe(
          false,
          system.includes("PINNED RUNTIME MEMORY"),
          "no snapshot envelope in the turn"
        );
        report.assertToBe(
          false,
          system.includes("[MNEMON VIEW"),
          "no View envelope in the turn"
        );
        report.assertToBe(
          false,
          system.includes("MNEMON LAYERED MEMORY PROTOCOL"),
          "no strategy section in the turn"
        );
      } finally {
        dispose();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { status, listed, sectionNames },
      });
    }
  );
});
