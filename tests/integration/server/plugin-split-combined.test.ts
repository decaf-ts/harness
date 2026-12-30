/**
 * @module harness/tests/integration/server/plugin-split-combined.test
 * @summary SAA-3621 P9-L: split and combined plugin forms against the real
 * compiled server. Three v2 fixtures prove that a plugin's frontend half
 * (panel/page contributions), its backend half (`registerRoute`), and the
 * combined form each appear and disappear from the live catalogue and HTTP
 * surface independently, with no orphan request or crash when only one half
 * is enabled.
 *
 * The fixtures use the real loader and `POST /plugins/:id/enable|disable`
 * endpoints, so the assertions exercise the same runtime lifecycle production
 * uses -- not a registry stand-in.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { PLUGIN_FIXTURES_ROOT } from "./plugins-v2-support";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const BACKEND_ONLY = "harness-feature-backend-fixture";
const FRONTEND_ONLY = "harness-feature-frontend-fixture";
const COMBINED = "harness-feature-combined-fixture";

const BACKEND_PATH = "/feature-split/backend";
const COMBINED_PATH = "/feature-combined/backend";
const FRONTEND_PROBE_PATH = "/feature-split/backend";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-split-combined-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-split-combined-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface DetailBody {
  name: string;
  enabled: boolean;
  catalogue: Array<{
    surface: string;
    id: string;
    label: string;
    description: string;
    location: string;
    type: string;
  }>;
  contributions: Array<{ kind: string; id: string }>;
}

function surfacesOf(detail: DetailBody): string[] {
  return detail.catalogue.map((entry) => entry.surface);
}

function hasSurface(detail: DetailBody, surface: string): boolean {
  return detail.catalogue.some((entry) => entry.surface === surface);
}

describe("harness server integration: split and combined plugin forms (SAA-3621)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3621-split-combined" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [BACKEND_ONLY, FRONTEND_ONLY, COMBINED],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  async function toggle(name: string, action: "enable" | "disable") {
    return postJson(
      `${baseUrl}/plugins/${encodeURIComponent(name)}/${action}`
    );
  }

  async function detailOf(name: string): Promise<DetailBody> {
    const response = await request<DetailBody>(
      `${baseUrl}/plugins/${encodeURIComponent(name)}/detail`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function probe(path: string): Promise<number> {
    return (await request(`${baseUrl}${path}`)).status;
  }

  async function disable(name: string): Promise<void> {
    const response = await toggle(name, "disable");
    expect(response.status).toBe(201);
    expect((response.body as { enabled?: boolean }).enabled).toBe(false);
  }

  async function enable(name: string): Promise<void> {
    const response = await toggle(name, "enable");
    expect(response.status).toBe(201);
    expect((response.body as { enabled?: boolean }).enabled).toBe(true);
  }

  async function reset(): Promise<void> {
    await enable(BACKEND_ONLY);
    await enable(FRONTEND_ONLY);
    await enable(COMBINED);
  }

  afterEach(async () => {
    await reset();
  });

  it("backend-only fixture serves its route and catalogues a route surface while enabled", async () => {
    await enable(BACKEND_ONLY);
    const detail = await detailOf(BACKEND_ONLY);

    expect(detail.enabled).toBe(true);
    expect(hasSurface(detail, "route")).toBe(true);
    const route = detail.catalogue.find((entry) => entry.surface === "route");
    expect(route?.id).toBe(`GET ${BACKEND_PATH}`);
    expect(route?.location).toBe(BACKEND_PATH);

    const response = await request(`${baseUrl}${BACKEND_PATH}`);
    expect(response.status).toBe(200);
    expect(response.text.trim()).toBe("SPLIT FEATURE BACKEND OK");
  });

  it("backend-only fixture 404s and drops every catalogue entry when disabled", async () => {
    await disable(BACKEND_ONLY);

    const detail = await detailOf(BACKEND_ONLY);
    expect(detail.enabled).toBe(false);
    expect(detail.catalogue).toEqual([]);
    expect(detail.contributions).toEqual([]);

    expect(await probe(BACKEND_PATH)).toBe(404);
  });

  it("frontend-only fixture contributes panel and page, never a backend route, in either state", async () => {
    await disable(BACKEND_ONLY);
    await enable(FRONTEND_ONLY);
    await disable(COMBINED);
    const enabledDetail = await detailOf(FRONTEND_ONLY);

    expect(enabledDetail.enabled).toBe(true);
    expect(surfacesOf(enabledDetail)).toEqual(
      expect.arrayContaining(["panel", "page"])
    );
    expect(hasSurface(enabledDetail, "route")).toBe(false);
    expect(hasSurface(enabledDetail, "controller")).toBe(false);
    // Nothing from the frontend half registers an HTTP route.
    expect(await probe(FRONTEND_PROBE_PATH)).toBe(404);

    await disable(FRONTEND_ONLY);
    const disabledDetail = await detailOf(FRONTEND_ONLY);
    expect(disabledDetail.enabled).toBe(false);
    expect(disabledDetail.catalogue).toEqual([]);
    expect(await probe(FRONTEND_PROBE_PATH)).toBe(404);
  });

  it("combined fixture adds its panel and route together and removes both together", async () => {
    await enable(COMBINED);
    const enabledDetail = await detailOf(COMBINED);

    expect(hasSurface(enabledDetail, "panel")).toBe(true);
    expect(hasSurface(enabledDetail, "route")).toBe(true);
    const route = enabledDetail.catalogue.find(
      (entry) => entry.surface === "route"
    );
    expect(route?.id).toBe(`GET ${COMBINED_PATH}`);
    expect(await probe(COMBINED_PATH)).toBe(200);

    await disable(COMBINED);
    const disabledDetail = await detailOf(COMBINED);
    expect(disabledDetail.catalogue).toEqual([]);
    expect(await probe(COMBINED_PATH)).toBe(404);
    // The other two fixtures were untouched by the combined disable.
    expect(hasSurface(await detailOf(BACKEND_ONLY), "route")).toBe(true);
    expect(hasSurface(await detailOf(FRONTEND_ONLY), "panel")).toBe(true);
  });

  it("paired form: frontend-only enabled keeps the backend 404 with no crash or orphan request", async () => {
    await disable(BACKEND_ONLY);
    await enable(FRONTEND_ONLY);
    await disable(COMBINED);

    const frontend = await detailOf(FRONTEND_ONLY);
    expect(hasSurface(frontend, "panel")).toBe(true);
    expect(hasSurface(frontend, "page")).toBe(true);
    expect(frontend.catalogue.some((entry) => entry.surface === "route")).toBe(
      false
    );

    // The backend half is not mounted and is not re-requested into existence.
    expect(await probe(BACKEND_PATH)).toBe(404);
    expect(await probe(BACKEND_PATH)).toBe(404);

    const backend = await detailOf(BACKEND_ONLY);
    expect(backend.catalogue).toEqual([]);
  });

  it("paired form: backend-only enabled serves the route with no frontend catalogue entries", async () => {
    await enable(BACKEND_ONLY);
    await disable(FRONTEND_ONLY);
    await disable(COMBINED);

    const backend = await detailOf(BACKEND_ONLY);
    expect(hasSurface(backend, "route")).toBe(true);
    expect(hasSurface(backend, "panel")).toBe(false);
    expect(hasSurface(backend, "page")).toBe(false);

    const response = await request(`${baseUrl}${BACKEND_PATH}`);
    expect(response.status).toBe(200);
    expect(response.text.trim()).toBe("SPLIT FEATURE BACKEND OK");

    const frontend = await detailOf(FRONTEND_ONLY);
    expect(frontend.catalogue).toEqual([]);
  });

  it("paired form: both halves enabled expose both, and disabling one removes only its surfaces", async () => {
    await enable(BACKEND_ONLY);
    await enable(FRONTEND_ONLY);

    expect(hasSurface(await detailOf(BACKEND_ONLY), "route")).toBe(true);
    expect(hasSurface(await detailOf(FRONTEND_ONLY), "panel")).toBe(true);
    expect(await probe(BACKEND_PATH)).toBe(200);

    await disable(FRONTEND_ONLY);

    // The frontend surfaces disappear; the backend route and catalogue survive.
    expect((await detailOf(FRONTEND_ONLY)).catalogue).toEqual([]);
    expect(hasSurface(await detailOf(BACKEND_ONLY), "route")).toBe(true);
    expect(await probe(BACKEND_PATH)).toBe(200);
  });

  it("split fixtures are discovered independently with distinct package and manifest identities", async () => {
    const list = await request<
      Array<{ name: string; id?: string; enabled?: boolean }>
    >(`${baseUrl}/plugins`);
    expect(list.status).toBe(200);

    const expected = [
      { name: BACKEND_ONLY, id: "feature.split.backend" },
      { name: FRONTEND_ONLY, id: "feature.split.frontend" },
      { name: COMBINED, id: "feature.combined" },
    ];
    for (const entry of expected) {
      const installed = list.body.find((item) => item.name === entry.name);
      expect(installed).toBeDefined();
      expect(installed?.id).toBe(entry.id);
      expect(installed?.enabled).toBe(true);
    }
  });
});
