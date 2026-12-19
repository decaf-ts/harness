// E2E verification for SAA-4362 (DECAF-895): the Session panel "Activities"
// anatomy driven by additive `session-activity` catalog contributions.
//
// Boots the REAL compiled harness server with the deterministic mock LLM
// provider (`harness-mock-server.mjs`), serves the built Angular client with
// `harness-fixture-server.mjs`, intercepts the contribution catalog, opens a
// real chat session, and drives the session panel:
//   - the `Activities` group renders one labelled section per contributor
//   - each section carries its live item count and its items with statuses
//   - the group collapses and expands from its toggle
//   - an empty contributor produces no header/empty card
//   - a catalog with no `session-activity` kind renders no ghost group
//
// Screenshots are written under `harness/workdocs/screenshots/saa-4362/`.

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { test, expect, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_MOCK_PORT ?? 3092}`;

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = resolve(HERE, "../../workdocs/screenshots/saa-4362");
const CATALOG_REVISION = 999999;

interface SessionActivityEntry {
  kind: "session-activity";
  id: string;
  title?: string;
  label?: string;
  order?: number;
  data: {
    sessionId?: string;
    uncounted?: boolean;
    items: Array<{
      id: string;
      status: string;
      text: string;
      detail?: string;
      time?: number | string | null;
    }>;
  };
}

interface Catalog {
  catalogRevision: number;
  panels: unknown[];
  pages: unknown[];
  flow: unknown[];
  theme: unknown[];
  locales: unknown[];
  byKind: Record<string, readonly unknown[]>;
}

function catalogWith(activities: SessionActivityEntry[] | null): Catalog {
  return {
    catalogRevision: CATALOG_REVISION,
    panels: [],
    pages: [],
    flow: [],
    theme: [],
    locales: [],
    byKind: activities ? { "session-activity": activities } : {},
  };
}

const LIVE_CONTRIBUTOR: SessionActivityEntry = {
  kind: "session-activity",
  id: "workspace",
  title: "Workspace indexing",
  order: 10,
  data: {
    items: [
      {
        id: "index",
        status: "running",
        text: "Indexing workspace",
        detail: "step 2 of 5",
        time: "now",
      },
      {
        id: "build",
        status: "done",
        text: "Build image",
      },
    ],
  },
};

const EMPTY_CONTRIBUTOR: SessionActivityEntry = {
  kind: "session-activity",
  id: "idle",
  title: "Idle queue",
  order: 20,
  data: { items: [] },
};

/**
 * Installs the baseline-noise neutralizers the session-panel journey uses (the
 * mock API bundles no plugin UI and the workflow panel probes a controller that
 * is not mounted), then answers the contribution catalog with `catalog`.
 */
async function preparePage(page: Page, catalog: Catalog): Promise<void> {
  await page.route(/\/plugins\/[^/]+\/ui\/index\.js(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "export {};",
    }),
  );
  await page.route(/\/terminal\/interactions(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/plugins/ui-contributions*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(catalog),
    }),
  );
  await page.route("**/sse/catalog/stream*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      headers: { "cache-control": "no-store" },
      body: "",
    }),
  );
  await page.addInitScript((apiBase: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      apiBase;
  }, API_BASE);
}

function collectErrors(page: Page): { console: string[]; page: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) =>
    pageErrors.push(`${error.name}: ${error.message}`),
  );
  return { console: consoleErrors, page: pageErrors };
}

async function openChat(
  page: Page,
  request: import("@playwright/test").APIRequestContext,
): Promise<string> {
  const sessionId = `saa-4362-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const created = await request.post(`${API_BASE}/sessions`, {
    data: { sessionId, title: "Session activities" },
    headers: { "content-type": "application/json" },
  });
  expect(created.ok(), `create session status ${created.status()}`).toBeTruthy();

  const response = await page.goto(`/chat/${sessionId}`, {
    waitUntil: "domcontentloaded",
  });
  expect(response, "navigation response").not.toBeNull();
  expect(response?.ok(), `document status ${response?.status()}`).toBe(true);
  await page.waitForSelector("[data-testid='chat-composer-input'] textarea:visible", {
    timeout: 30_000,
  });
  return sessionId;
}

async function openPanel(page: Page): Promise<void> {
  const toggle = page.getByRole("button", {
    name: "Session panel",
    exact: true,
  });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".harness-session-panel")).toBeVisible();
}

test.describe("session panel activities", () => {
  test.beforeAll(() => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("renders contributor sections, live counts, items, and collapse", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await preparePage(
      page,
      catalogWith([LIVE_CONTRIBUTOR, EMPTY_CONTRIBUTOR]),
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await openChat(page, request);
    await openPanel(page);

    const panel = page.locator(".harness-session-panel");
    const group = page.locator('[data-testid="session-activities"]');
    await expect(group).toBeVisible({ timeout: 30_000 });
    await expect(group).toHaveAttribute("aria-label", "Activities");

    const groupToggle = page.locator(
      '[data-testid="session-activities-toggle"]',
    );
    await expect(groupToggle).toContainText("Activities");
    await expect(groupToggle).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.locator('[data-testid="session-activities-count"]'),
    ).toHaveText("2");

    const workspaceSection = page.locator(
      '[data-testid="session-activity-local:workspace"]',
    );
    await expect(workspaceSection).toBeVisible();
    await expect(workspaceSection).toContainText("Workspace indexing");
    await expect(
      page.locator('[data-testid="session-activity-count-local:workspace"]'),
    ).toHaveText("2");

    const running = page.locator(
      '[data-testid="session-activity-item-local:workspace-index"]',
    );
    await expect(running).toHaveAttribute("data-status", "running");
    await expect(running).toContainText("Indexing workspace");
    await expect(running).toContainText("step 2 of 5");
    await expect(running).toContainText("Running");

    const done = page.locator(
      '[data-testid="session-activity-item-local:workspace-build"]',
    );
    await expect(done).toHaveAttribute("data-status", "done");
    await expect(done).toContainText("Build image");
    await expect(done).toContainText("Done");

    // The empty contributor produces no header and no empty card.
    await expect(
      page.locator('[data-testid="session-activity-local:idle"]'),
    ).toHaveCount(0);
    await expect(panel).not.toContainText("Idle queue");

    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "session-activities-expanded.png"),
      animations: "disabled",
    });

    // Collapse removes the sections but keeps the Activities group header.
    await groupToggle.click();
    await expect(groupToggle).toHaveAttribute("aria-expanded", "false");
    await expect(workspaceSection).toHaveCount(0);
    await expect(group).toBeVisible();
    await expect(group).toContainText("Activities");
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "session-activities-collapsed.png"),
      animations: "disabled",
    });

    // Expand restores every section and item.
    await groupToggle.click();
    await expect(groupToggle).toHaveAttribute("aria-expanded", "true");
    await expect(workspaceSection).toBeVisible();
    await expect(running).toBeVisible();
    await expect(done).toBeVisible();

    await page.waitForTimeout(500);
    expect(errors.page, `page errors:\n${errors.page.join("\n")}`).toEqual([]);
    expect(
      errors.console,
      `console errors:\n${errors.console.join("\n")}`,
    ).toEqual([]);
  });

  test("renders no ghost Activities group when the catalog has no session-activity kind", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await preparePage(page, catalogWith(null));

    await page.setViewportSize({ width: 1440, height: 900 });
    await openChat(page, request);
    await openPanel(page);

    const panel = page.locator(".harness-session-panel");
    await expect(panel).toBeVisible();
    await expect(panel.locator('[data-stat="turns"]')).toBeVisible();
    await expect(
      panel.locator('[data-testid="session-activities"]'),
    ).toHaveCount(0);
    await expect(panel).not.toContainText("Activities");
    await expect(
      panel.locator('[data-testid^="session-activity-"]'),
    ).toHaveCount(0);

    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "session-activities-absent.png"),
      animations: "disabled",
    });

    await page.waitForTimeout(500);
    expect(errors.page, `page errors:\n${errors.page.join("\n")}`).toEqual([]);
    expect(
      errors.console,
      `console errors:\n${errors.console.join("\n")}`,
    ).toEqual([]);
  });
});
