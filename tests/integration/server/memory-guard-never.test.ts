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
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libMemory,
  libMemoryViews,
  libService,
  MEMORY_PLUGIN,
  primeMemoryPackage,
  type LibToolRegistry,
} from "./memory-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const CONTENT = "never-denied-memory-row";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-memory-guard-never-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "never";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: R1 memory action denied under HARNESS__GUARD=never", () => {
  const reporter = installReporter("integration-server-memory-guard-never");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    await primeMemoryPackage();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2053-memory-guard-never" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MEMORY_PLUGIN],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - an action is denied with APPROVAL_REJECTED and memory is unchanged",
    async () => {
      const report = newReport();

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "memory approval never" }
      );
      report.assertToBe(201, created.status, "session created");
      const sessionId = String(created.body.sessionId);

      const views = await libMemoryViews();
      const view = await views.compose({ sessionId });
      const offer = view.actionOffers.find(
        (entry: any) => entry.sourceInstanceKey === "source:mnemon-native:project"
      );
      report.assertToBeDefined(offer, "project action offered");

      const memory = await libMemory();
      const before = await memory.records("project");
      report.assertToBe(
        false,
        before.some((record) => record.content === CONTENT),
        "memory unchanged before the denied call"
      );

      const [result] = await registry.execute(sessionId, [
        toolCall("memory-never-action", "mnemon_view_action", {
          actionId: offer.id,
          input: { action: "add", content: CONTENT },
        }),
      ]);

      report.assertToBe(true, result.isError, "never result isError");
      report.assertToBe(
        "APPROVAL_REJECTED",
        result.error?.code,
        "never denial code"
      );
      report.assertToContain(
        result.content,
        "guard mode never",
        "denial names the never policy"
      );

      const after = await memory.records("project");
      report.assertToBe(
        false,
        after.some((record) => record.content === CONTENT),
        "memory unchanged after the denied call"
      );

      const events = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      const types = events.body.map((event) => event.type);
      report.assertToBe(
        false,
        types.includes("terminal/approval"),
        "no approval interaction event"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { result, types },
      });
    }
  );
});
