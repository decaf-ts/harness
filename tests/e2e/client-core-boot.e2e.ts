// Verification for SAA-2697: the unchanged Angular boot must render the shell
// with zero console/page errors against the deterministic fixture host.
import { test, expect, type Page } from "@playwright/test";

const PORT = Number(process.env["HARNESS_FIXTURE_PORT"] ?? 4280);
const API_BASE = `http://127.0.0.1:${PORT}`;

async function installBootstrapFlags(page: Page): Promise<void> {
  await page.addInitScript((baseUrl: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = baseUrl;
  }, API_BASE);
}

test("built client boots the harness shell with zero console errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(`${error.name}: ${error.message}`);
  });

  await installBootstrapFlags(page);
  const response = await page.goto("/chat", { waitUntil: "domcontentloaded" });

  expect(response, "navigation response").not.toBeNull();
  expect(response?.ok(), `document status ${response?.status()}`).toBe(true);

  await expect(page.locator("ngx-harness-root")).toBeVisible();
  await expect(page.locator('[data-testid="harness-shell"]')).toBeVisible();
  await expect(page.locator('[data-testid="context-sidebar"]')).toBeVisible();
  await expect(page.locator("#harness-language-toggle")).toBeVisible();
  await expect(page.locator(".harness-context__sessions")).toBeVisible();

  // The fixture SSE stream stays open, so `networkidle` never settles; give the
  // deferred session/plugin/catalog work a bounded window to surface errors.
  await page.waitForTimeout(1500);

  expect(
    pageErrors,
    `page errors:\n${pageErrors.map((entry) => `- ${entry}`).join("\n")}`,
  ).toEqual([]);
  expect(
    consoleErrors,
    `console errors:\n${consoleErrors.map((entry) => `- ${entry}`).join("\n")}`,
  ).toEqual([]);
});
