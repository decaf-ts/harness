/**
 * @module harness/tests/integration/server/control-contribution-surfaces.test
 * @summary Integration coverage for the contribution-backed control surfaces:
 * a normal v2 plugin (panel/page/flow contributions only) appears in the
 * control manifest automatically, harness-core registrations are present, and
 * plugin disable/enable adds and removes the inferred surface live.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sleep } from "../../unit/core/tools/support";
import { postJson, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import {
  CATALOG_FIXTURE,
  PLUGIN_FIXTURES_ROOT,
} from "./plugins-v2-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-control-surfaces-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-control-surfaces-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

async function eventually<T>(
  check: () => Promise<T | undefined> | T | undefined,
  timeoutMs = 8000
): Promise<T> {
  const started = Date.now();
  let last: T | undefined;
  while (Date.now() - started < timeoutMs) {
    last = await check();
    if (last !== undefined && last !== null && (last as any) !== false) return last;
    await sleep(50);
  }
  throw new Error("condition was not met before timeout");
}

describe("harness server integration: contribution-backed control surfaces", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const surfaceId = CATALOG_FIXTURE;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "control-contribution-surfaces" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [CATALOG_FIXTURE, "@decaf-ts/harness-control"],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  async function describe(body: Record<string, unknown> = {}) {
    const response = await postJson(`${baseUrl}/control/v1/describe`, body);
    expect(response.status).toBeGreaterThanOrEqual(200);
    expect(response.status).toBeLessThan(300);
    return response.body as Record<string, any>;
  }

  async function execute(body: Record<string, unknown>) {
    const response = await postJson(`${baseUrl}/control/v1/execute`, {
      v: "dcp-1",
      kind: "execute",
      ...body,
    });
    expect(response.status).toBeGreaterThanOrEqual(200);
    expect(response.status).toBeLessThan(300);
    return response.body as Record<string, any>;
  }

  async function surfaceIds(): Promise<string[]> {
    const described = await describe({ detail: "compact" });
    return described.result.surfaces.map((entry: any) => entry.id);
  }

  it("registers the inferred surface for a normal contribution plugin and the harness-core catalogue", async () => {
    const described = await describe({ surface: surfaceId, detail: "full" });
    const surface = described.result.surfaces.find(
      (entry: any) => entry.id === surfaceId
    );
    expect(surface).toBeDefined();
    expect(surface.ops[`${surfaceId}.catalogue`]).toBeDefined();
    expect(surface.ops[`${surfaceId}.panels.list`]).toBeDefined();
    expect(surface.ops[`${surfaceId}.pages.list`]).toBeDefined();
    expect(surface.ops[`${surfaceId}.routes.list`]).toBeDefined();
    expect(surface.ops[`${surfaceId}.forms.list`]).toBeDefined();
    expect(surface.events["catalog.changed"]).toBeDefined();

    const ids = await surfaceIds();
    expect(ids).toContain(surfaceId);
    expect(ids).toContain("harness");

    const catalogue = await execute({
      surface: surfaceId,
      op: `${surfaceId}.catalogue`,
      args: {},
    });
    expect(catalogue.result.panels.map((entry: any) => entry.id)).toContain(
      "fixture-panel"
    );
    expect(catalogue.result.pages.map((entry: any) => entry.id)).toContain(
      "fixture-page"
    );
    expect(catalogue.result.flows.map((entry: any) => entry.id)).toContain(
      "fixture-definition-flow"
    );

    const harnessCatalogue = await execute({
      surface: "harness",
      op: "harness.catalogue",
      args: {},
    });
    expect(
      harnessCatalogue.result.tools.map((entry: any) => entry.id)
    ).toContain("harness_inspect");
    expect(catalogue.result.surface).toBe(surfaceId);
  });

  it("removes the inferred surface on disable and restores it on enable without restart", async () => {
    expect(await surfaceIds()).toContain(surfaceId);

    const disabled = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(CATALOG_FIXTURE)}/disable`
    );
    expect(disabled.status).toBe(201);
    await eventually(async () => !(await surfaceIds()).includes(surfaceId));

    const enabled = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(CATALOG_FIXTURE)}/enable`
    );
    expect(enabled.status).toBe(201);
    await eventually(async () => (await surfaceIds()).includes(surfaceId));
    const catalogue = await execute({
      surface: surfaceId,
      op: `${surfaceId}.catalogue`,
      args: {},
    });
    expect(catalogue.result.panels.map((entry: any) => entry.id)).toContain(
      "fixture-panel"
    );
  });
});
