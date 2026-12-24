import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openSseStream,
  request,
  serverUrl,
  waitForSseFrame,
  type SseFrame,
} from "../../integration/server/server-support";
import { bootHarnessFromLib } from "../../integration/server/terminal-server-support";
import {
  EXISTING_PLUGINS,
  type CatalogBody,
  type ContributionChange,
} from "../../integration/server/plugins-v2-support";
import { loadPlugins } from "../lib/evidence.mjs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-parity-contract-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-parity-contract-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const plugins = loadPlugins();

function writePluginEvidence(pluginId: string, evidence: Record<string, unknown>): void {
  const dir = join(process.cwd(), "workdocs", "parity", "evidence", pluginId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "contract.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  );
}

function writeSummary(record: Record<string, unknown>): void {
  const dir = join(process.cwd(), "workdocs", "parity");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "summary-contract.json");
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

describe("phase-8 per-plugin REST/SSE contract parity", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2230-plugin-contract" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: EXISTING_PLUGINS,
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  it.each(plugins.map((plugin) => [plugin.id, plugin] as const))(
    "keeps the %s plugin catalog, REST and SSE contract stable across disable/enable",
    async (pluginId, plugin) => {
      const statuses = await server.loader.status();
      const status = statuses.find((entry) => entry.name === plugin.package);
      expect(status).toBeDefined();
      expect(status?.enabled).toBe(true);
      expect(status?.error).toBeUndefined();

      const initial = await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`);
      expect(initial.status).toBe(200);
      const panel = initial.body.panels.find((entry) => entry.id === plugin.panelId);
      expect(panel).toBeDefined();
      expect(panel?.pluginId).toBe(plugin.catalogId ?? pluginId);
      expect(panel?.component).toBe(plugin.panelComponent);

      const endpoints = [];
      for (const endpoint of plugin.endpoints) {
        const response = await request(`${baseUrl}${endpoint.path}`, {
          method: endpoint.method,
        });
        expect(response.status).toBe(endpoint.expectStatus);
        endpoints.push({
          method: endpoint.method,
          path: endpoint.path,
          status: response.status,
          ok: response.status === endpoint.expectStatus,
        });
      }

      const stream = await openSseStream(`${baseUrl}/sse/catalog/stream`);
      try {
        expect(stream.response.status).toBe(200);
        const before = (await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`))
          .body;

        await server.loader.disable(plugin.package);
        const removed = await waitForSseFrame(
          stream.frames,
          (frame: SseFrame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.removed ?? []).includes(`${plugin.catalogId ?? pluginId}:panel:${plugin.panelId}`)
        );
        const removedChange = removed.data as ContributionChange;
        expect(removedChange.rev).toBeGreaterThan(before.catalogRevision);
        expect(removedChange.ids.removed).toContain(`${plugin.catalogId ?? pluginId}:panel:${plugin.panelId}`);

        const afterDisable = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;
        expect(afterDisable.panels.some((entry) => entry.id === plugin.panelId)).toBe(false);
        expect(afterDisable.catalogRevision).toBeGreaterThan(before.catalogRevision);

        await server.loader.enable(plugin.package);
        const added = await waitForSseFrame(
          stream.frames,
          (frame: SseFrame) =>
            frame.event === "plugin.catalog" &&
            (frame.data?.ids?.added ?? []).includes(`${plugin.catalogId ?? pluginId}:panel:${plugin.panelId}`)
        );
        const addedChange = added.data as ContributionChange;
        expect(addedChange.rev).toBeGreaterThan(removedChange.rev);

        const afterEnable = (
          await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
        ).body;
        expect(afterEnable.panels.some((entry) => entry.id === plugin.panelId)).toBe(true);
        expect(afterEnable.catalogRevision).toBeGreaterThan(removedChange.rev);

        writePluginEvidence(pluginId, {
          plugin: pluginId,
          package: plugin.package,
          gate: "rest-sse-contract",
          generatedAt: new Date().toISOString(),
          ok: true,
          activation: { enabled: true, error: null },
          catalog: {
            panelId: plugin.panelId,
            component: plugin.panelComponent,
            revision: before.catalogRevision,
            removedRevision: removedChange.rev,
            addedRevision: addedChange.rev,
            removedIds: removedChange.ids,
            addedIds: addedChange.ids,
          },
          endpoints: { request: endpoints },
        });
      } finally {
        await stream.close();
        const enabled = await server.loader.status();
        if (!enabled.find((entry) => entry.name === plugin.package)?.enabled) {
          await server.loader.enable(plugin.package);
        }
      }
    }
  );

  it("records a per-plugin contract summary", () => {
    writeSummary({
      gate: "rest-sse-contract",
      generatedAt: new Date().toISOString(),
      ok: true,
      plugins: plugins.map((plugin) => ({
        id: plugin.id,
        panelId: plugin.panelId,
        endpoints: plugin.endpoints.length,
      })),
    });
  });
});
