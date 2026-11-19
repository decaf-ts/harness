// Playwright coverage for the harness plugins page "Plugin configuration"
// section, which renders the decorated `FilesSettings` and
// `WorkflowPreferences` plugin models through `ngx-decaf-model-renderer`.
//
// The deterministic harness API fixture lives in `harness-api-mock.ts`; the
// client itself is served by `harness-fixture-server.mjs` through the shared
// `playwright.i18n.config.ts` runner.

import { test, expect, type Page } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

async function openPlugins(page: Page): Promise<void> {
  await page.goto("/plugins", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-plugins-page__header--secondary", {
    timeout: 30_000,
  });
}

function filesCard(page: Page) {
  return page.locator("article.harness-card--config", { hasText: "File mentions" }).first();
}

function workflowCard(page: Page) {
  return page.locator("article.harness-card--config", {
    hasText: "Workflow preferences",
  }).first();
}

test.describe("plugin configuration cards", () => {
  test("renders the FilesSettings decorated fields through the model renderer", async ({
    page,
  }) => {
    await mockHarnessApi(page);
    await openPlugins(page);

    await expect(page.locator("h2", { hasText: "Plugin configuration" })).toBeVisible();

    const card = filesCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator("h3")).toHaveText("File mentions");

    const labels = [
      "Path mentions",
      "Ignored files",
      "Ignore list configured",
      "Workspace ignore rules",
      "Ignore pasted mentions",
      "Updated at",
    ];
    for (const label of labels) {
      await expect(card.getByLabel(label, { exact: true })).toBeVisible();
    }

    // The `id` field is hidden for every operation by the decorator metadata,
    // so its label must not leak into the card.
    await expect(card.getByLabel("Files settings id")).toHaveCount(0);

    // Decorated values render, not just the labels.
    await expect(card.getByLabel("Ignored files")).toHaveValue(/Thumbs\.db/);
  });

  test("renders the WorkflowPreferences decorated fields through the model renderer", async ({
    page,
  }) => {
    await mockHarnessApi(page);
    await openPlugins(page);

    const card = workflowCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator("h3")).toHaveText("Workflow preferences");

    for (const label of ["Poteto default", "Budget", "Updated at"]) {
      await expect(card.getByLabel(label, { exact: true })).toBeVisible();
    }
    await expect(card.getByLabel("Budget")).toHaveValue("500k");
    await expect(card.getByLabel("Poteto default")).toHaveValue("true");
    await expect(card.getByLabel("Workflow preferences id")).toHaveCount(0);
  });

  test("omits a card when its plugin settings route is missing", async ({ page }) => {
    await mockHarnessApi(page, { filesSettings: null });
    await openPlugins(page);

    await expect(filesCard(page)).toHaveCount(0);
    await expect(workflowCard(page)).toBeVisible();
    await expect(page.locator(".harness-plugins-page__error")).toHaveCount(0);
    await expect(page.locator(".harness-plugins-page__empty")).toBeVisible();
  });

  test("renders the configuration section copy and model labels in Portuguese", async ({
    page,
  }) => {
    await mockHarnessApi(page);
    await openPlugins(page);

    await page.locator("#harness-language-toggle").click();
    await expect(page.locator("#harness-language-toggle")).toContainText("English");

    await expect(page.locator("h2", { hasText: "Configuração das extensões" })).toBeVisible();

    const files = page
      .locator("article.harness-card--config", { hasText: "Menções a ficheiros" })
      .first();
    await expect(files).toBeVisible();
    await expect(files.locator("h3")).toHaveText("Menções a ficheiros");
    await expect(files.getByLabel("Menções de caminho", { exact: true })).toBeVisible();
    await expect(files.getByLabel("Ficheiros ignorados", { exact: true })).toBeVisible();

    const workflow = page
      .locator("article.harness-card--config", {
        hasText: "Preferências de fluxo de trabalho",
      })
      .first();
    await expect(workflow).toBeVisible();
    await expect(workflow.locator("h3")).toHaveText("Preferências de fluxo de trabalho");
    await expect(workflow.getByLabel("Poteto predefinido", { exact: true })).toBeVisible();
    await expect(workflow.getByLabel("Orçamento", { exact: true })).toBeVisible();
  });
});
