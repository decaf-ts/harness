import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const TERMINAL_PLUGIN_VERSION = (
  JSON.parse(readFileSync(join(__dirname, "../../../plugins/terminal/package.json"), "utf8")) as {
    version: string;
  }
).version;
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-terminal-boot-"));

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

interface RawResponse {
  status: number;
  body: string;
}

/**
 * Issues a request through `node:http` so the test can set a Host header that
 * fetch/undici would otherwise overwrite. Used only to prove the guard rejects
 * a foreign Host/Origin before it reaches the controller.
 */
function rawRequest(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string }
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const request = httpRequest(
      {
        host: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
        method: init.method,
        headers: init.headers,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          })
        );
      }
    );
    request.on("error", reject);
    if (init.body) request.write(init.body);
    request.end();
  });
}

describe("harness server integration: terminal plugin discovery, activation and routes", () => {
  const reporter = installReporter("integration-server-terminal-plugin-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1904-terminal-boot" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [TERMINAL_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the real loader discovers and activates the terminal plugin from the workspace symlink",
    async () => {
      const report = newReport();
      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === TERMINAL_PLUGIN);
      report.assertToBeDefined(plugin, "terminal plugin discovered");
      report.assertToBe(
        TERMINAL_PLUGIN_VERSION,
        plugin?.version,
        "terminal plugin manifest version"
      );
      report.assertToBe(
        realpathSync(
          join(process.cwd(), "node_modules", "@decaf-ts", "harness-terminal")
        ),
        plugin?.directory,
        "terminal plugin discovered through the workspace symlink"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === TERMINAL_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "terminal plugin active");
      report.assertToEqual(
        ["terminal"],
        status?.bundles,
        "terminal bundle resolved"
      );

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const listed = plugins.body.find(
        (entry) => entry.name === TERMINAL_PLUGIN
      );
      report.assertToBe(true, listed?.enabled, "GET /plugins shows enabled");
      report.assertToBe("process", listed?.trustModel, "plugin trust model");

      const registry = await libService<LibToolRegistry>("harness-tools");
      report.assertToBeDefined(
        registry.get("ask_user"),
        "core ask_user tool registered"
      );
      report.assertToBe(
        "ask_user",
        (registry.get("ask_user") as { name?: string } | undefined)?.name,
        "core ask_user tool name"
      );

      const surface = await request<Array<Record<string, any>>>(
        `${baseUrl}/terminal/interactions`
      );
      report.assertToBe(200, surface.status, "terminal surface route reachable");
      report.assertToEqual([], surface.body, "no pending interactions at boot");

      // TerminalInteraction is a plugin state model: its generated CRUD surface
      // is intentionally suppressed in favour of the bundle service (which owns
      // id generation, session-event append, and pending-waiter registration)
      // and the hand-written /terminal surface. Create through the service, then
      // read the persisted row back through the hand-written read route.
      const sessions = await libService<{
        createSession(input?: Record<string, any>): Promise<Record<string, any>>;
      }>("harness-sessions");
      await sessions.createSession({
        sessionId: "model-route-session",
        title: "Model route",
      });
      const interactions = await libService<Record<string, any>>(
        "harness-terminal-interactions"
      );
      report.assertToBeDefined(
        interactions?.create,
        "harness-terminal-interactions service resolved"
      );
      const createdInteraction = await interactions.create({
        sessionId: "model-route-session",
        kind: "question",
        payload: { questions: [{ question: "route check" }] },
      });
      report.assertToBeDefined(
        createdInteraction?.id,
        "plugin interaction created through the bundle service"
      );
      const readInteraction = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${createdInteraction.id}`
      );
      report.assertToBe(
        200,
        readInteraction.status,
        "plugin model read route present"
      );
      report.assertToBe(
        "question",
        readInteraction.body.kind,
        "plugin model row kind"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          plugin,
          status,
          listed,
          interaction: readInteraction.body,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the /terminal routes are mediated by the Host/Origin guard",
    async () => {
      const report = newReport();

      const sameOrigin = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions?sessionId=guard-session`
      );
      report.assertToBe(200, sameOrigin.status, "same-origin GET allowed");

      const badHost = await rawRequest(`${baseUrl}/terminal/interactions`, {
        method: "GET",
        headers: { host: "evil.example" },
      });
      report.assertToBe(403, badHost.status, "foreign Host rejected");

      const badOrigin = await rawRequest(
        `${baseUrl}/terminal/interactions/unknown/cancel`,
        {
          method: "POST",
          headers: {
            origin: "https://evil.example",
            "content-type": "application/json",
          },
          body: JSON.stringify({ reason: "nope" }),
        }
      );
      report.assertToBe(403, badOrigin.status, "foreign Origin rejected");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sameOrigin: sameOrigin.body,
          badHost: badHost.status,
          badOrigin: badOrigin.status,
        },
      });
    }
  );

});
