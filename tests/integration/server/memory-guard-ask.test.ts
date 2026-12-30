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
  waitFor,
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

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const CONTENT = "ask-approved-memory-row";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-memory-guard-ask-"));

const AUTH_ENV_KEYS = [
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__APPROVAL__ACTOR",
  "HARNESS__APPROVAL__NONCE_TTL_MS",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP__SECRET",
];
const previousAuthEnv = new Map(
  AUTH_ENV_KEYS.map((name) => [name, process.env[name]])
);
for (const name of AUTH_ENV_KEYS) delete process.env[name];

const APPROVAL_TOKEN = "saa-4878-memory-ask-approval-token";
const APPROVAL_ACTOR = "saa-4878-memory-ask-human";
const APPROVAL_HEADERS = { "x-harness-approval-token": APPROVAL_TOKEN };

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: R1 memory action approval under HARNESS__GUARD=ask", () => {
  const reporter = installReporter("integration-server-memory-guard-ask");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    await primeMemoryPackage();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2053-memory-guard-ask" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MEMORY_PLUGIN, TERMINAL_PLUGIN],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
    process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
    process.env.HARNESS__APPROVAL__ACTOR = APPROVAL_ACTOR;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    for (const name of AUTH_ENV_KEYS) {
      const value = previousAuthEnv.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  void itReportsOnFailure(
    "STEP 1 - an action parks for approval, leaves memory unchanged, and writes only after approval",
    async () => {
      const report = newReport();

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "memory approval ask" }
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
        "memory unchanged before approval"
      );

      const executing = registry.execute(sessionId, [
        toolCall("memory-ask-action", "mnemon_view_action", {
          actionId: offer.id,
          input: { action: "add", content: CONTENT },
        }),
      ]);

      const pending = await waitFor(
        async () =>
          (
            await request<Array<Record<string, any>>>(
              `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
            )
          ).body,
        (body) =>
          Array.isArray(body) && body.some((row) => row.kind === "approval"),
        8000
      );
      const interaction = pending.find((row) => row.kind === "approval")!;
      report.assertToBe("approval", interaction.kind, "approval interaction kind");
      report.assertToBe("pending", interaction.status, "approval pending");
      report.assertToBe(
        "mnemon_view_action",
        interaction.payload?.toolName,
        "approval names the memory tool"
      );

      const stillBefore = await memory.records("project");
      report.assertToBe(
        false,
        stillBefore.some((record) => record.content === CONTENT),
        "memory still unchanged while parked"
      );

      const approved = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/answer`,
        { answer: { approved: true } },
        APPROVAL_HEADERS
      );
      report.assertToBe(201, approved.status, "approve status");
      report.assertToBe("approved", approved.body.status, "interaction approved");
      report.assertToBe(
        APPROVAL_ACTOR,
        approved.body.actor,
        "interaction records the verified actor"
      );
      report.assertToBe(
        "approval-token",
        approved.body.credentialSource,
        "interaction records the credential source"
      );

      const [result] = await executing;
      report.assertToBe(false, result.isError, "approved action ran");
      report.assertToBe(
        "committed",
        result.meta?.completion,
        "approved receipt completion"
      );
      report.assertToBe("succeeded", result.meta?.status, "approved receipt status");
      report.assertToContain(
        result.content,
        "MNEMON MUTATION RECEIPT",
        "receipt content"
      );

      const after = await memory.records("project");
      report.assertToBe(
        true,
        after.some((record) => record.content === CONTENT),
        "memory changed after approval"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { interaction, approved: approved.body, result },
      });
    }
  );
});
