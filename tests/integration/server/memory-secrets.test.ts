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
  libEventBus,
  libMemoryProviders,
  libMemoryViews,
  libMockLlm,
  libService,
  libSessionsApi,
  MEMORY_PLUGIN,
  primeMemoryPackage,
  systemText,
  type CapturedLlmRequest,
  type LibToolRegistry,
} from "./memory-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const SECRET_KEY = "accessToken";
const SECRET_REFERENCE = "vault://memory/secretive#accessToken";
const SECRET_VALUE = "SECRET_VALUE_2053_NEVER_SURFACE";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-memory-secrets-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

function secretiveProvider(): Record<string, any> {
  const sourceKey = "source:secretive-test:secret-source";
  return {
    descriptor: {
      id: "secretive-test",
      label: "Secretive test provider",
      kind: "remote",
      workspaceBinding: "manual",
      summary: "Provider with a secret field used by the memory leak test.",
      capabilities: ["status", "search", "write"],
      fields: [
        { key: "endpoint", label: "Endpoint", input: "url", required: true },
        {
          key: SECRET_KEY,
          label: "Access token",
          input: "secret",
          required: true,
          secret: true,
        },
      ],
    },
    sources: [
      {
        manifest: {
          apiVersion: "dsh-mnemon/v1",
          kind: "source",
          typeId: "secret-source",
          packageName: "@decaf-ts/harness-memory-test",
          role: "auxiliary-memory",
          capabilities: ["status", "search", "write"],
          consistency: "exact-snapshot",
          routes: [
            {
              id: "search",
              description: "Search the secretive test source.",
              capability: "search",
              inputSchema: { type: "object" },
              maxCalls: 2,
              maxResults: 5,
              maxCharacters: 100,
            },
          ],
          actions: [
            {
              id: "mutate",
              description: "Mutate the secretive test source.",
              capability: "write",
              inputSchema: { type: "object" },
            },
          ],
        },
        create() {
          return {
            async facts() {
              return {
                sourceInstanceKey: sourceKey,
                sourceTypeId: "secret-source",
                role: "auxiliary-memory",
                availability: "ready",
                revision: "rev-1",
                capabilities: ["status", "search", "write"],
                routeIds: ["search"],
                actionIds: ["mutate"],
              };
            },
            async project() {
              return {
                fragments: [],
                readGrant: {
                  id: `${sourceKey}/grant/rev-1`,
                  sourceInstanceKey: sourceKey,
                  schema: "test/v1",
                  value: [],
                  revision: "rev-1",
                  consistency: "exact-snapshot",
                },
              };
            },
            async query() {
              return {
                id: "evidence:secretive",
                viewId: "view",
                routeId: "search",
                sourceInstanceKey: sourceKey,
                observedAt: new Date().toISOString(),
                items: [],
                truncated: false,
              };
            },
            async mutate() {
              return {
                id: "receipt:secretive",
                viewId: "view",
                offerId: "mutate",
                sourceInstanceKey: sourceKey,
                status: "succeeded",
                completion: "committed",
                committedAt: new Date().toISOString(),
              };
            },
          };
        },
      },
    ],
  };
}

describe("harness server integration: R8(D) provider secrets never surface", () => {
  const reporter = installReporter("integration-server-memory-secrets");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;
  let captured: CapturedLlmRequest[] = [];

  beforeAll(async () => {
    await primeMemoryPackage();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2053-memory-secrets" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MEMORY_PLUGIN],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");

    const providers = await libMemoryProviders();
    providers.registerProvider(secretiveProvider(), {
      secretRefs: { [SECRET_KEY]: SECRET_REFERENCE },
      resolveSecret: async () => SECRET_VALUE,
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - describe(), view text, tool output and the session log exclude the secret key, reference and value",
    async () => {
      const report = newReport();

      const providers = await libMemoryProviders();
      const described = providers
        .describe()
        .find((entry) => entry.id === "secretive-test");
      report.assertToBeDefined(described, "secretive provider described");
      report.assertToBe(true, described?.hasSecrets, "provider reports secrets");
      report.assertToEqual(
        ["endpoint"],
        described?.fields.map((field) => field.key),
        "only the public field is described"
      );
      const describedJson = JSON.stringify(described);
      report.assertToBe(false, describedJson.includes(SECRET_KEY), "describe has no secret key");
      report.assertToBe(false, describedJson.includes(SECRET_REFERENCE), "describe has no secret reference");
      report.assertToBe(false, describedJson.includes(SECRET_VALUE), "describe has no secret value");

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "memory secrets" }
      );
      const sessionId = String(created.body.sessionId);

      const views = await libMemoryViews();
      const view = await views.compose({ sessionId });
      const viewText = views.render(view);
      report.assertToBe(false, viewText.includes(SECRET_KEY), "view text has no secret key");
      report.assertToBe(false, viewText.includes(SECRET_REFERENCE), "view text has no secret reference");
      report.assertToBe(false, viewText.includes(SECRET_VALUE), "view text has no secret value");

      captured = [];
      const dispose = (await libEventBus()).register<CapturedLlmRequest>(
        "agent/request",
        "serial",
        (payload) => {
          captured.push(JSON.parse(JSON.stringify(payload)));
          return payload;
        }
      );
      try {
        const llm = await libMockLlm();
        llm.enqueue({ text: "secret turn acknowledged", finishReason: "stop" });
        await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
          content: "run a memory turn",
        });
        const sessionsApi = await libSessionsApi();
        await sessionsApi.whenIdle(sessionId);

        report.assertToBe(1, captured.length, "turn captured");
        const system = systemText(captured[0]);
        report.assertToBe(false, system.includes(SECRET_KEY), "LLM system has no secret key");
        report.assertToBe(false, system.includes(SECRET_REFERENCE), "LLM system has no secret reference");
        report.assertToBe(false, system.includes(SECRET_VALUE), "LLM system has no secret value");

        const projectRoute = view.routes.find(
          (route: any) =>
            route.sourceInstanceKey === "source:mnemon-native:project" &&
            route.sourceRouteId === "search"
        );
        const [toolResult] = await registry.execute(sessionId, [
          toolCall("memory-secret-route", "mnemon_view_route", {
            routeId: projectRoute.id,
            input: { query: "" },
          }),
        ]);
        const toolJson = JSON.stringify({
          content: toolResult.content,
          meta: toolResult.meta,
          error: toolResult.error,
        });
        report.assertToBe(false, toolJson.includes(SECRET_KEY), "tool output has no secret key");
        report.assertToBe(false, toolJson.includes(SECRET_REFERENCE), "tool output has no secret reference");
        report.assertToBe(false, toolJson.includes(SECRET_VALUE), "tool output has no secret value");

        const events = await request<Array<Record<string, any>>>(
          `${baseUrl}/sessions/${sessionId}/events`
        );
        const logJson = JSON.stringify(events.body);
        report.assertToBe(false, logJson.includes(SECRET_KEY), "session log has no secret key");
        report.assertToBe(false, logJson.includes(SECRET_REFERENCE), "session log has no secret reference");
        report.assertToBe(false, logJson.includes(SECRET_VALUE), "session log has no secret value");

        await submitReport(reporter, report, {
          status: 200,
          data: { described, toolResult, eventTypes: events.body.map((e) => e.type) },
        });
      } finally {
        dispose();
      }
    }
  );
});
