// SAA-3560 P6: dummy plugin install → enable → use → disable through the UI,
// against the REAL compiled harness backend and the built client.
//
// Dm1/Dm2 (marketplace card + install handoff) are asserted against the real
// curated catalog, which must expose the dev dummy plugin. Dm3–Dm5 drive the
// real `/plugins` switch, the real dock panel "Click me" call, and the real
// `/dummy/ping` route, which must 404 as soon as the plugin is disabled.

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_P6_DUMMY_API_PORT ?? 3193}`;
const DUMMY = "@decaf-ts/harness-dummy";
const EXPECTED = "DUMMY PLUGIN OK";
const SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/phase2-p6/dummy",
);

async function pointClientAtApi(page: Page): Promise<void> {
  await page.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, API_BASE);
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
  });
}

function pluginCard(page: Page, name: string) {
  return page.locator(`article[data-plugin-name="${name}"]`);
}

function dummySwitch(page: Page) {
  return pluginCard(page, DUMMY).locator('button[role="switch"]');
}

test.describe("dummy plugin install/enable/use/disable (real backend)", () => {
  test.beforeEach(async ({ page }) => {
    await pointClientAtApi(page);
  });

  test("Dm1: the marketplace catalog exposes the dev dummy plugin card", async ({
    page,
  }) => {
    await openApp(page, "/extensions");
    await page.getByRole("tab", { name: "Marketplace", exact: true }).click();

    const panel = page.locator("ngx-harness-marketplace-panel");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".plugin-card").first()).toBeVisible();
    await expect(panel.locator(".plugin-card", { hasText: "Terminal" })).toBeVisible();
    // D-P6-C: the dummy plugin is discoverable in the curated catalog.
    const dummyCard = panel.locator(".plugin-card", { hasText: "Dummy" });
    await expect(dummyCard).toHaveCount(1);
    await expect(dummyCard).toContainText("@decaf-ts/harness-dummy");
    await screenshot(page, "01-marketplace");
  });

  test("Dm2: the install handoff pre-fills the creator console for the dummy target", async ({
    page,
  }) => {
    await openApp(
      page,
      "/creator?action=install&target=%40decaf-ts%2Fharness-dummy&prompt=Install%20the%20plugin%20%40decaf-ts%2Fharness-dummy",
    );
    const console = page.locator("ngx-harness-creator-console");
    await expect(console).toBeVisible();
    await expect(console.locator("#creator-prompt")).toHaveValue(
      "Install the plugin @decaf-ts/harness-dummy",
    );
    await expect(console.locator("#creator-target")).toHaveValue(DUMMY);
    await expect(console.locator("#creator-action")).toHaveValue("install");
    await screenshot(page, "02-install");
  });

  test("Dm3–Dm5: enable, use, then disable the dummy plugin through the UI", async ({
    page,
    request,
  }) => {
    // Boot gate: the dummy server enabled the plugin and its route serves.
    const bootPing = await request.get(`${API_BASE}/dummy/ping`);
    expect(bootPing.status()).toBe(200);

    await openApp(page, "/plugins");
    const toggle = dummySwitch(page);
    await expect(toggle).toHaveCount(1);

    // Dm3: disable first to prove the UI enable path, then enable.
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 30_000 });
    await expect(dummySwitch(page)).toHaveAttribute("aria-checked", "true");
    await screenshot(page, "03-enabled");

    // N3: the plugin-manager route has no global dock mount point.
    await expect(page.locator('[data-contribution-id="dummy.ping"]')).toHaveCount(0);
    await expect(page.locator(".harness-shell__dock")).toBeHidden();

    // Dm4: the real dock panel calls the real route from its only mount point.
    await openApp(page, "/plugin-demo");
    await expect(page.locator(".harness-plugin-demo")).toBeVisible();
    const panel = page
      .locator(
        '.harness-plugin-demo [data-slot="dock"] [data-contribution-id="dummy.ping"]',
      )
      .first();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Click me" }).click();
    await expect(panel.locator("[data-dummy-result]")).toHaveText(EXPECTED);
    await expect(page.locator("html")).toHaveAttribute("data-dummy-ping", EXPECTED);
    await screenshot(page, "04-ping");

    // Dm5: disable, prove the panel is removed from the real mount point, and
    // prove the controller route is torn down immediately (404, no restart).
    await openApp(page, "/plugins");
    await expect(dummySwitch(page)).toHaveAttribute("aria-checked", "true");
    await dummySwitch(page).click();
    await expect(dummySwitch(page)).toHaveAttribute("aria-checked", "false");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 30_000 });
    await expect(page.locator('[data-contribution-id="dummy.ping"]')).toHaveCount(0);
    // The real mount point is guarded by the dummy plugin; once disabled,
    // /plugin-demo redirects to /chat and renders no dummy panel anywhere.
    await openApp(page, "/plugin-demo");
    await expect
      .poll(() => new URL(page.url()).pathname, { timeout: 20_000 })
      .toBe("/chat");
    await expect(page.locator('[data-contribution-id="dummy.ping"]')).toHaveCount(0);
    await expect(page.locator(".harness-plugin-demo")).toHaveCount(0);
    const catalog = await request.get(`${API_BASE}/plugins/ui-contributions`);
    const body = (await catalog.json()) as { panels?: Array<{ id?: string }> };
    expect((body.panels ?? []).some((entry) => entry.id === "dummy.ping")).toBe(false);

    // D-P6-D: the plugin loader gates a disabled plugin's controller, so the
    // route answers 404 on the next request without a process restart.
    const afterDisable = await request.get(`${API_BASE}/dummy/ping`);
    expect(afterDisable.status()).toBe(404);
    await screenshot(page, "05-disabled");
  });
});
