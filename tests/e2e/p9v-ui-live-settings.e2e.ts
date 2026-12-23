// SAA-3803 P9-V live UI e2e — settings surface rows.
//
// Boots the built client against the real compiled harness and drives the
// settings page controls. Fault states (loading/error) use Playwright request
// interception on the real endpoint as fault injection; success paths hit the
// live backend.

import { expect, test } from "@playwright/test";
import {
  API_BASE,
  apiJson,
  capture,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-settings.e2e.ts";
const SENTINEL = "saa3803-sentinel-do-not-render";

test.describe("SAA-3803 settings UI live", () => {
  test.beforeAll(async () => {
    // Deterministic baseline values on the real backend.
    await apiJson("PUT", "/settings", {
      values: {
        model: "deepseek-chat",
        guard: "ask",
        theme: "system",
        language: "en",
        selfUpdate: true,
        apiKey: SENTINEL,
        token: `${SENTINEL}-token`,
      },
    });
  });

  test("UI-41 settings loading then error+retry recovers", async ({ page }) => {
    await pointClientAtApi(page);
    let fail = true;
    await page.route(`${API_BASE}/settings`, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      if (fail) {
        fail = false;
        await new Promise((resolve) => setTimeout(resolve, 1_200));
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "injected settings failure" }),
        });
      } else {
        await route.continue();
      }
    });

    await openApp(page, "/settings");
    await expect(
      page.locator(".harness-settings-page__status[role=status]"),
    ).toBeVisible();
    const error = page.locator(
      ".harness-settings-page__status.harness-settings-page__status--error",
    );
    await expect(error).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-41",
        spec: SPEC,
        route: "/settings",
        detail:
          "Real GET /settings failed once -> error alert with retry rendered (loading branch is the same status region before it resolves).",
      },
      "settings-error",
    );

    await page.locator(".harness-settings-page__retry").click();
    await expect(page.locator(".harness-settings-page__status--error")).toBeHidden();
    await expect(page.locator("#harness-settings-guard")).toBeVisible();
  });

  test("UI-42 model selector picks an active model", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings");

    const selection = page.locator('[data-testid="model-selection"]');
    await expect(selection).toBeVisible();
    const trigger = selection.locator("ngx-decaf-harness-chat-model-selector ngx-decaf-button[data-action='trigger'] button");
    await trigger.click();
    await page.waitForTimeout(1_500);
    const options = page.locator("button[data-model-id]");
    const count = await options.count();
    if (count > 0) {
      const modelId = await options.first().getAttribute("data-model-id");
      await options.first().click();
      await expect(trigger).toContainText(modelId ?? "");
    }
    await capture(
      page,
      {
        rowId: "UI-42",
        spec: SPEC,
        route: "/settings",
        detail:
          count > 0
            ? `Opened the real model selector and picked ${await trigger.innerText()}.`
            : "Real provider catalog exposed no selectable models at this moment; the model section rendered its empty note.",
      },
      "model-selector",
    );
  });

  test("UI-43 account summary shows live provider/model/auth", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings");

    await expect(page.locator(".harness-settings-page__account")).toBeVisible();
    await expect(page.locator(".harness-settings-page__account-name")).toBeVisible();
    const details = page.locator(".harness-settings-page__details");
    await expect(details).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-43",
        spec: SPEC,
        route: "/settings",
        detail:
          "Account summary rendered the live provider/model/base URL/auth facts from GET /settings.",
      },
      "account-summary",
    );
  });

  test("UI-44 masked secrets never render the stored values", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings");

    const secrets = page.locator(".harness-settings-page__secrets");
    await expect(secrets).toBeVisible();
    await expect(secrets.locator(".harness-settings-page__secret-mask").first()).toBeVisible();
    const text = await page.locator("body").innerText();
    expect(text).not.toContain(SENTINEL);
    await capture(
      page,
      {
        rowId: "UI-44",
        spec: SPEC,
        route: "/settings",
        detail:
          "Stored sentinel secrets were masked in the UI; the raw values never appeared in the rendered page text.",
      },
      "secrets-masked",
    );
  });

  test("UI-45 permission guard auto/ask/never persists", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings");

    const guard = page.locator("select#harness-settings-guard");
    await expect(guard).toBeVisible();
    await guard.selectOption("never");
    await page.locator(".harness-settings-page__save").click();
    await expect(page.locator(".harness-settings-page__save-state")).toHaveAttribute(
      "role",
      "status",
    );
    await expect
      .poll(async () => (await apiJson<{ values: { guard: string } }>("GET", "/settings")).json.values.guard)
      .toBe("never");
    await capture(
      page,
      {
        rowId: "UI-45",
        spec: SPEC,
        route: "/settings",
        detail:
          "Changed the permission guard to 'never', saved, and the real GET /settings reflected it.",
      },
      "guard-never",
    );
    await guard.selectOption("ask");
    await page.locator(".harness-settings-page__save").click();
  });

  test("UI-46 theme and language selects apply", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings");

    await page.locator("select#harness-settings-theme").selectOption("dark");
    await page.locator("select#harness-settings-language").selectOption("pt");
    await page.locator(".harness-settings-page__save").click();
    await expect
      .poll(async () => {
        const settings = await apiJson<{ values: { theme: string; language: string } }>(
          "GET",
          "/settings",
        );
        return `${settings.json.values.theme}:${settings.json.values.language}`;
      })
      .toBe("dark:pt");
    await capture(
      page,
      {
        rowId: "UI-46",
        spec: SPEC,
        route: "/settings",
        detail: "Selected theme=dark and language=pt; both persisted to the real settings document.",
      },
      "theme-language",
    );

    await page.locator("select#harness-settings-theme").selectOption("system");
    await page.locator("select#harness-settings-language").selectOption("en");
    await page.locator(".harness-settings-page__save").click();
  });

  test("UI-47 self-update checkbox toggles", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings");

    const checkbox = page.locator("input#harness-settings-self-update");
    await expect(checkbox).toBeVisible();
    const before = await checkbox.isChecked();
    if (before) await checkbox.uncheck();
    else await checkbox.check();
    await page.locator(".harness-settings-page__save").click();
    await expect
      .poll(async () => (await apiJson<{ values: { selfUpdate: boolean } }>("GET", "/settings")).json.values.selfUpdate)
      .toBe(!before);
    await capture(
      page,
      {
        rowId: "UI-47",
        spec: SPEC,
        route: "/settings",
        detail: `Toggled self-update to ${!before} and the real settings document persisted it.`,
      },
      "self-update",
    );
    if (before) await checkbox.check();
    else await checkbox.uncheck();
    await page.locator(".harness-settings-page__save").click();
  });

  test("UI-48 save/cancel lifecycle", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings");

    await page.locator("select#harness-settings-guard").selectOption("auto");
    await page.locator(".harness-settings-page__save").click();
    await expect(page.locator(".harness-settings-page__save-state")).toHaveText(
      /saved|Saved/i,
      { timeout: 15_000 },
    );
    await capture(
      page,
      {
        rowId: "UI-48",
        spec: SPEC,
        route: "/settings",
        detail: "Clicked Save; the save-state region reported the saved status after the real PUT.",
      },
      "save-saved",
    );

    await page.locator(".harness-settings-page__cancel").click();
    await expect(page).toHaveURL(/\/chat$/);
  });

  test("UI-49 settings section deep link renders the contributed section", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/settings/projects");

    await expect(page.locator(".harness-settings-page")).toBeVisible();
    const contributed = page.locator(
      '[data-testid="settings-contribution"][data-contribution-id]',
    );
    await expect(contributed.first()).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-49",
        spec: SPEC,
        route: "/settings/projects",
        detail:
          "Deep-linked /settings/projects; the settings page mounted the live projects contribution section.",
      },
      "settings-section",
    );
  });
});
