// SAA-3214 dummy-plugin acceptance e2e.
//
// Proves the SAA-3208 acceptance surface end to end against a REAL running
// harness backend and the REAL built Angular client (no request mocking):
//   1. `GET /dummy/ping` returns exactly `DUMMY PLUGIN OK` as `text/plain`.
//   2. `GET /plugins/ui-contributions` advertises the `dummy.ping` dock panel
//      owned by plugin `dummy` and rendered by `DummyPluginPanelComponent`.
//   3. The built client renders the dock panel, its `Click me` button calls the
//      real route, and the reply lands in `[data-dummy-result]` and on
//      `html[data-dummy-ping]`.
//
// Run via `playwright.dummy-plugin.config.ts`, which boots
// `harness-dummy-server.mjs` (real API) and `harness-fixture-server.mjs` (static
// client). The client is pointed at the real API with `HARNESS_API_BASE_URL`
// installed before the app loads.

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${
  process.env.HARNESS_DUMMY_API_PORT ?? process.env.HARNESS_REAL_PORT ?? 3191
}`;
const EXPECTED = "DUMMY PLUGIN OK";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = resolve(HERE, "../../workdocs/screenshots/dummy-plugin");

async function pointClientAtApi(page: Page): Promise<void> {
  await page.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      base;
  }, API_BASE);
}

test.describe("dummy plugin acceptance (real backend + built client)", () => {
  test("GET /dummy/ping returns the exact plain-text reply", async ({
    request,
  }) => {
    const response = await request.get(`${API_BASE}/dummy/ping`);

    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"] ?? "").toContain("text/plain");
    expect(await response.text()).toBe(EXPECTED);
  });

  test("the ui-contributions catalog advertises the dummy dock panel", async ({
    request,
  }) => {
    const response = await request.get(`${API_BASE}/plugins/ui-contributions`);

    expect(response.ok()).toBeTruthy();
    const catalog = (await response.json()) as {
      panels?: Array<Record<string, unknown>>;
    };
    expect(Array.isArray(catalog.panels)).toBe(true);

    const matches = (catalog.panels ?? []).filter(
      (entry) => entry.id === "dummy.ping"
    );
    expect(matches, "catalog must advertise exactly one dummy.ping panel").toHaveLength(1);
    expect(matches[0]).toMatchObject({
      id: "dummy.ping",
      pluginId: "dummy",
      slot: "dock",
      component: "DummyPluginPanelComponent",
    });
  });

  test("Click me calls the real route and renders the reply", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await page.goto("/plugins", { waitUntil: "domcontentloaded" });

    const panel = page.locator('[data-contribution-id="dummy.ping"]');
    await expect(panel).toBeVisible();

    const button = panel.getByRole("button", { name: "Click me" });
    await expect(button).toBeVisible();
    await button.click();

    const result = panel.locator("[data-dummy-result]");
    await expect(result).toHaveText(EXPECTED);
    await expect(page.locator("html")).toHaveAttribute(
      "data-dummy-ping",
      EXPECTED
    );

    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await panel.screenshot({
      path: resolve(SCREENSHOT_DIR, "dummy-plugin-panel.png"),
    });
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "dummy-plugin-page.png"),
      fullPage: true,
    });
  });
});
