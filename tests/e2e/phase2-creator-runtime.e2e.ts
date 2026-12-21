// SAA-3560 P6: creator runtime feature against the REAL backend.
//
// Drives the creator console through request → plan → build → approve → apply →
// roll back on the live server. The console's scaffolded plugin must register a
// real backend route and a UI panel returning `DUMMY PLUGIN OK` live once
// enabled, and the rollback loop must remove both.

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_P6_CREATOR_API_PORT ?? 3194}`;
const FEATURE = "@decaf-ts/harness-runtime-feature";
const SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/phase2-p6/creator",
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

test.describe("creator runtime feature (real backend)", () => {
  test("add a feature via the creator console at runtime, then roll it back", async ({
    page,
    request,
  }) => {
    await pointClientAtApi(page);

    // Cr1: the creator console is live.
    await openApp(page, "/creator");
    const console = page.locator("ngx-harness-creator-console");
    await expect(console).toBeVisible();
    await expect(console.locator("#creator-prompt")).toBeVisible();
    await screenshot(page, "01-console");

    // Cr2: create and drive the request through the pipeline.
    await console.locator("#creator-prompt").fill(`add a plugin called ${FEATURE}`);
    await console.locator("#creator-action").selectOption("install");
    await console.getByRole("button", { name: "Create request" }).click();

    // Creating selects the new request, so its stage controls render directly.
    await console.getByRole("button", { name: "Plan", exact: true }).click();
    await expect(console.getByText("Planned", { exact: true }).first()).toBeVisible();

    await console.getByRole("button", { name: "Build preview" }).click();
    await expect(console.getByText("Preview", { exact: true }).first()).toBeVisible();

    await console.getByRole("button", { name: "Approve", exact: true }).click();
    const confirm = console.locator('[data-testid="creator-confirm"]');
    await expect(confirm).toHaveAttribute("data-confirm-kind", "approve");
    await confirm.getByRole("button", { name: "Confirm approve", exact: true }).click();
    await expect(console.getByRole("button", { name: "Apply", exact: true })).toBeVisible();
    await expect(console.getByRole("button", { name: "Apply", exact: true })).toBeEnabled();
    await console.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(confirm).toHaveAttribute("data-confirm-kind", "apply");
    await confirm.getByRole("button", { name: "Confirm apply", exact: true }).click();
    await expect(console.getByText("Applied", { exact: true }).first()).toBeVisible();
    await screenshot(page, "02-new-feature");

    // The plugin is installed at runtime. Enable it through the real UI.
    await openApp(page, "/plugins");
    const card = page.locator(`article[data-plugin-name="${FEATURE}"]`);
    await expect(card).toBeVisible();
    const toggle = card.locator('button[role="switch"]');
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");

    // Cr3: the applied runtime feature contributes a real backend route and a
    // UI panel, live, without a restart.
    await expect
      .poll(
        async () => {
          const catalog = await request.get(`${API_BASE}/plugins/ui-contributions`);
          const body = (await catalog.json()) as {
            pages?: Array<{ id?: string; pluginId?: string }>;
            panels?: Array<{ id?: string; pluginId?: string }>;
          };
          return [...(body.pages ?? []), ...(body.panels ?? [])].filter((entry) =>
            String(entry.pluginId ?? "").includes("runtime-feature"),
          ).length;
        },
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);

    const catalog = await request.get(`${API_BASE}/plugins/ui-contributions`);
    const body = (await catalog.json()) as {
      panels?: Array<{ id?: string; pluginId?: string }>;
    };
    const runtimePanel = (body.panels ?? []).find((entry) =>
      String(entry.pluginId ?? "").includes("runtime-feature"),
    );
    expect(runtimePanel?.id).toBe("runtime-feature.ping");

    const ping = await request.get(`${API_BASE}/runtime-feature/ping`);
    expect(ping.status()).toBe(200);
    expect((await ping.text()).trim()).toBe("DUMMY PLUGIN OK");

    const panel = page.locator('[data-contribution-id="runtime-feature.ping"]');
    await expect(panel).toBeVisible();
    await expect(panel.locator("[data-runtime-feature-result]")).toHaveText(
      "DUMMY PLUGIN OK",
    );
    await screenshot(page, "03-runtime-panel");

    // Cr4: roll back through the console and prove the plugin and its route are
    // removed.
    await openApp(page, "/creator");
    const console2 = page.locator("ngx-harness-creator-console");
    await console2.getByRole("button", { name: "Open" }).first().click();
    await console2.getByRole("button", { name: "Roll back" }).click();
    const confirm2 = console2.locator('[data-testid="creator-confirm"]');
    await expect(confirm2).toHaveAttribute("data-confirm-kind", "rollback");
    await confirm2.getByRole("button", { name: "Confirm rollback", exact: true }).click();
    await expect(console2.getByText("Rolled back", { exact: true }).first()).toBeVisible();

    await openApp(page, "/plugins");
    await expect(page.locator(`article[data-plugin-name="${FEATURE}"]`)).toHaveCount(0);
    await expect(
      page.locator('[data-contribution-id="runtime-feature.ping"]'),
    ).toHaveCount(0);
    const afterRollback = await request.get(`${API_BASE}/runtime-feature/ping`);
    expect(afterRollback.status()).toBe(404);
    await screenshot(page, "04-rolled-back");
  });
});
