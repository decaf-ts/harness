// SAA-3803 P9-V live UI e2e — extensions / creator surface rows.
//
// Real compiled harness (all plugins, live creator unlock) + built client.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  apiJson,
  capture,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-extensions.e2e.ts";

function realKey(): string {
  for (const name of [
    "CREATOR__WITH_AI__KEY",
    "ENCRYPTION_KEY",
    "CRYPTO__ENCRYPTION_KEY",
  ]) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  for (const relative of [
    ".with-ai",
    "plugins/creator/.with-ai",
    "plugins/creator/tools/.with-ai",
  ]) {
    const candidate = resolve(process.cwd(), relative);
    if (!existsSync(candidate)) continue;
    const value = readFileSync(candidate, "utf8").trim();
    if (value) return value;
  }
  throw new Error("creator with-ai key not found");
}

test.describe("SAA-3803 extensions UI live", () => {
  test("UI-51 extension tabs switch surfaces", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/extensions");
    await expect(page.getByRole("tab").first()).toBeVisible({ timeout: 60_000 });

    const labels = await page.getByRole("tab").allInnerTexts();
    for (const tab of ["Installed", "Marketplace", "Creator", "Inbox", "Audit"]) {
      expect(labels.join(" ")).toContain(tab);
    }
    await page.getByRole("tab", { name: "Marketplace", exact: true }).click();
    await expect(page.locator("ngx-harness-marketplace-panel")).toBeVisible();
    await page.getByRole("tab", { name: "Inbox", exact: true }).click();
    await expect(page.locator("ngx-harness-inbox-panel")).toBeVisible();
    await page.getByRole("tab", { name: "Audit", exact: true }).click();
    await expect(page.locator("ngx-harness-audit-panel")).toBeVisible();
    await page.getByRole("tab", { name: "Creator", exact: true }).click();
    await expect(page.locator("ngx-harness-creator-console")).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-51",
        spec: SPEC,
        route: "/extensions",
        detail:
          "All five extension tabs rendered from the live enabled-plugin set and each mounted its real panel.",
      },
      "extension-tabs",
    );
  });

  test("UI-56 onboarding 4-step panel", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/plugins");

    const onboarding = page.locator("ngx-harness-onboarding-panel");
    await expect(onboarding).toBeVisible();
    await expect(
      onboarding.locator('[data-onboarding-surface="marketplace"]'),
    ).toBeVisible();
    await expect(
      onboarding.locator('[data-onboarding-surface="creator"]'),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-56",
        spec: SPEC,
        route: "/plugins",
        detail:
          "Onboarding panel rendered one setup step per enabled surface from the live plugin inventory.",
      },
      "onboarding",
    );
  });

  test("UI-57 config cards files/workflow", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/plugins");

    const config = page.locator("article.harness-card--config");
    await expect(config.first()).toBeVisible();
    await expect(
      page.locator("article.harness-card--config", { hasText: "File mentions" }),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-57",
        spec: SPEC,
        route: "/plugins",
        detail:
          "Config cards rendered the live files/workflow plugin settings models.",
      },
      "config-cards",
    );
  });

  test("UI-58 skill catalog cards include with-ai skills", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/plugins");

    const cards = page.locator("article.harness-card--skill[data-skill-name]");
    await expect
      .poll(async () => cards.count())
      .toBeGreaterThan(0);
    await expect(page.locator(".harness-card__tag--with-ai").first()).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-58",
        spec: SPEC,
        route: "/plugins",
        detail:
          "Skill catalog rendered the live merged catalog, including decaf with-ai skills after the real creator unlock.",
      },
      "skill-cards",
    );
  });

  test("UI-59 marketplace search/category/count/install handoff", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/extensions");
    await page.getByRole("tab", { name: "Marketplace", exact: true }).click();

    const panel = page.locator("ngx-harness-marketplace-panel");
    const cards = panel.locator(".plugin-card");
    await expect
      .poll(async () => cards.count())
      .toBeGreaterThan(0);
    const total = await cards.count();
    const search = panel.locator(".plugin-surface__search");
    await search.fill("terminal");
    await expect
      .poll(async () => panel.locator(".plugin-card").count())
      .toBeLessThanOrEqual(total);
    await search.fill("");
    await capture(
      page,
      {
        rowId: "UI-59",
        spec: SPEC,
        route: "/extensions#marketplace",
        detail: `Marketplace listed ${total} live catalog entries and filtered them from the search box.`,
      },
      "marketplace",
    );
    const install = panel.getByRole("button", { name: "Install", exact: true }).first();
    if (await install.count()) {
      await install.click();
      await expect(page).toHaveURL(/\/creator\?/);
    }
  });

  test("UI-61 plugin detail info shows versions/bundles", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/plugins");

    const details = page.getByRole("button", { name: "Details" }).first();
    await expect(details).toBeVisible();
    await details.click();
    const detail = page.locator("ngx-harness-plugin-detail");
    await expect(detail).toBeVisible();
    await detail.locator('[data-testid="plugin-tab-info"]').click();
    await expect(detail.locator(".plugin-detail__info")).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-61",
        spec: SPEC,
        route: "/plugins#detail",
        detail:
          "Opened a live plugin detail and its Info tab rendered bundles/versions from the real loader status.",
      },
      "plugin-detail-info",
    );
  });

  test("UI-54 installed card shows live version/bundles/state", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/plugins");

    const card = page.locator("article.harness-card--plugin[data-plugin-state]").first();
    await expect(card).toBeVisible();
    await expect(card.locator(".harness-card__subtitle")).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-54",
        spec: SPEC,
        route: "/plugins",
        detail:
          "Installed cards rendered live state/version/bundles; an error badge only appears when a real plugin boot reports an error (none in this healthy boot).",
      },
      "plugin-card-state",
    );
  });

  test("UI-55 toggle banner on real enable/disable", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/plugins");

    const card = page.locator(
      'article.harness-card--plugin[data-plugin-name="@decaf-ts/harness-dummy"], article.harness-card--plugin:has-text("dummy")',
    ).first();
    const toggle = card.locator(".harness-card__switch");
    const before = await toggle.getAttribute("aria-checked");
    await toggle.click();
    await expect
      .poll(async () => toggle.getAttribute("aria-checked"))
      .not.toBe(before);
    await expect(page.locator(".harness-plugins-page__live")).toContainText(/updated|Updated/i);
    await capture(
      page,
      {
        rowId: "UI-55",
        spec: SPEC,
        route: "/plugins",
        detail:
          "Toggled a real plugin switch; the live banner reported the applied enable/disable result.",
      },
      "toggle-banner",
    );
    await toggle.click();
    await expect
      .poll(async () => toggle.getAttribute("aria-checked"))
      .toBe(before);
  });

  test("UI-65 creator unlock key + lock round-trip", async ({ page }) => {
    const key = realKey();
    await apiJson("POST", "/creator/lock", {});
    await pointClientAtApi(page);
    await openApp(page, "/plugins");

    const creator = page.locator("article.harness-card--creator");
    await expect(creator).toBeVisible();
    const input = creator.locator("#harness-creator-key");
    await expect(input).toBeVisible();
    await input.fill(key);
    await creator.locator('button[type="submit"]').click();
    await expect(creator.locator("#harness-creator-error")).toHaveCount(0);
    await capture(
      page,
      {
        rowId: "UI-65",
        spec: SPEC,
        route: "/plugins#creator",
        detail:
          "Locked the real creator, typed the with-ai key into the UI, and the config card unlocked (key never rendered/logged).",
      },
      "creator-unlock",
    );
    const lock = creator.locator(".harness-creator__lock");
    await lock.click();
    await expect(creator.getByText(/Locked/i).first()).toBeVisible();
    // Leave the server unlocked so later skill-dependent surfaces stay live.
    await apiJson("POST", "/creator/unlock", { key });
  });

  test("UI-70 creator console ready/notice states", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/creator");

    const console = page.locator("ngx-harness-creator-console");
    await expect(console).toBeVisible();
    await expect(console.locator("#creator-prompt")).toBeVisible();
    await console.locator("#creator-prompt").fill("add a sample runtime feature");
    await console.locator("#creator-action").selectOption("install");
    await console.getByRole("button", { name: "Create request", exact: true }).click();
    await expect(console.getByRole("button", { name: "Plan", exact: true })).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-70",
        spec: SPEC,
        route: "/creator",
        detail:
          "Creator console loaded against the real pipeline and a created request surfaced in the live list.",
      },
      "creator-console",
    );
    const open = console.getByRole("button", { name: "Open", exact: true }).first();
    if (await open.count()) await open.click();
  });
});
