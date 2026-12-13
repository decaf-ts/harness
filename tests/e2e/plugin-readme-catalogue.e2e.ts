// SAA-3621 P9-L: the plugin README tab must render the engine-generated
// contribution catalogue, grouped by surface, with labels/descriptions/
// locations, per-group and total counts, search, empty/no-match/truncated
// states, and the `contributions`/`info` tabs still working.
//
// The spec drives the real built Angular client against the deterministic
// harness REST fixture and mocks `GET /plugins/:id/detail` with a multi-surface
// catalogue (page, panel, tool, skill, controller).

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/phase2-p9l/plugin-readme-catalogue",
);

const PLUGIN = {
  name: "@decaf-ts/harness-catalogue-fixture",
  version: "1.4.0",
  directory: "/plugins/catalogue-fixture",
  bundles: ["base", "web-app"],
  enabled: true,
};

interface CatalogueEntry {
  surface: string;
  id: string;
  label: string;
  description: string;
  location: string;
  type: string;
}

const CATALOGUE: CatalogueEntry[] = [
  {
    surface: "page",
    id: "catalogue.page",
    label: "Catalogue page",
    description: "Opens the catalogue page.",
    location: "/catalogue",
    type: "page",
  },
  {
    surface: "panel",
    id: "catalogue.panel",
    label: "Catalogue panel",
    description: "Shows the catalogue widget.",
    location: "slot:sidebar",
    type: "panel",
  },
  {
    surface: "tool",
    id: "catalogue.tool",
    label: "Catalogue tool",
    description: "Runs a catalogue lookup.",
    location: "tool:catalogue",
    type: "tool",
  },
  {
    surface: "skill",
    id: "catalogue.skill",
    label: "Catalogue skill",
    description: "Guides a catalogue task.",
    location: "skill:catalogue",
    type: "skill",
  },
  {
    surface: "controller",
    id: "CatalogueController",
    label: "CatalogueController",
    description: "Serves catalogue health.",
    location: "CatalogueController",
    type: "controller",
  },
];

function detailBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: PLUGIN.name,
    id: "catalogue-fixture",
    version: PLUGIN.version,
    enabled: true,
    trustModel: "process",
    bundles: ["base", "web-app"],
    capabilities: ["panels", "controllers"],
    description: "A fixture plugin that contributes every catalogue surface.",
    readme: "# Catalogue fixture\n\nA fixture plugin.",
    packageReadme: "# Catalogue fixture\n\nA fixture plugin.",
    generatedReadme: "# Catalogue fixture\n\n## What this plugin adds\n",
    readmeTruncated: false,
    changelogTruncated: false,
    contributions: CATALOGUE.map((entry) => ({
      kind: entry.surface,
      id: entry.id,
      label: entry.label,
      description: entry.description,
      location: entry.location,
    })),
    catalogue: CATALOGUE,
    catalogueTruncated: false,
    versions: [{ version: PLUGIN.version, current: true }],
    ...overrides,
  };
}

async function install(
  page: Page,
  body: Record<string, unknown>,
): Promise<void> {
  await mockHarnessApi(page, {
    plugins: [PLUGIN],
    creatorStatus: { unlocked: false, provider: null, skills: 0, revision: 1, source: null },
    skills: [],
    unlockedSkills: [],
  });
  // Registered after the catch-all so it wins for the detail path.
  await page.route("**/harness-api/plugins/*/detail", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    }),
  );
}

async function openDetail(page: Page): Promise<void> {
  await page.goto("/plugins", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
  const card = page.locator(`article[data-plugin-name="${PLUGIN.name}"]`);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Details" }).click();
  await expect(page.getByTestId("plugin-readme-catalogue")).toBeVisible();
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

test("README tab renders every catalogue surface with label, description, location and counts", async ({
  page,
}) => {
  await install(page, detailBody());
  await openDetail(page);

  const summary = page.getByTestId("plugin-catalogue-summary");
  await expect(summary).toContainText(`${CATALOGUE.length} contributions`);
  await expect(summary).toContainText(`5 surfaces`);

  for (const entry of CATALOGUE) {
    const group = page.locator(
      `[data-testid="plugin-catalogue-group"][data-surface="${entry.surface}"]`,
    );
    await expect(group).toHaveCount(1);
    // Group is labelled by surface and shows its own count.
    await expect(group.locator(".plugin-detail__catalogue-group-title")).toContainText(
      "1",
    );
    const item = page.locator(
      `[data-testid="plugin-catalogue-entry"][data-surface="${entry.surface}"][data-contribution-id="${entry.id}"]`,
    );
    await expect(item).toHaveCount(1);
    await expect(item).toContainText(entry.label);
    await expect(item).toContainText(entry.description);
    await expect(item).toContainText(entry.location);
  }

  await screenshot(page, "catalogue-multi-surface");

  // Contributions and info tabs still work and do not disturb the catalogue.
  await page.getByTestId("plugin-tab-contributions").click();
  await expect(page.locator(".plugin-detail__contribution")).toHaveCount(
    CATALOGUE.length,
  );
  await page.getByTestId("plugin-tab-info").click();
  await expect(page.locator(".plugin-detail__info")).toContainText("panels");
  await page.getByTestId("plugin-tab-readme").click();
  await expect(page.getByTestId("plugin-readme-catalogue")).toBeVisible();
  await expect(page.getByTestId("plugin-catalogue-summary")).toContainText(
    `${CATALOGUE.length} contributions`,
  );
});

test("search filters by label, description, location and id and shows the no-match state", async ({
  page,
}) => {
  await install(page, detailBody());
  await openDetail(page);

  const search = page.getByTestId("plugin-catalogue-search");
  const entries = page.locator('[data-testid="plugin-catalogue-entry"]');

  await search.fill("catalogue page");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Catalogue page");

  await search.fill("widget");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toHaveAttribute(
    "data-contribution-id",
    "catalogue.panel",
  );

  await search.fill("slot:sidebar");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toHaveAttribute(
    "data-contribution-id",
    "catalogue.panel",
  );

  await search.fill("catalogue.tool");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toHaveAttribute(
    "data-contribution-id",
    "catalogue.tool",
  );

  await search.fill("no-such-contribution");
  await expect(page.getByTestId("plugin-catalogue-no-matches")).toBeVisible();
  await expect(entries).toHaveCount(0);

  await search.fill("");
  await expect(entries).toHaveCount(CATALOGUE.length);
  await screenshot(page, "catalogue-search-cleared");
});

test("a disabled plugin's empty catalogue shows the empty state and no stale entries", async ({
  page,
}) => {
  await install(
    page,
    detailBody({
      enabled: false,
      catalogue: [],
      contributions: [],
      generatedReadme: "",
      readme: "# Catalogue fixture\n",
    }),
  );
  await openDetail(page);

  await expect(page.getByTestId("plugin-catalogue-empty")).toBeVisible();
  await expect(page.locator('[data-testid="plugin-catalogue-entry"]')).toHaveCount(
    0,
  );
  await expect(page.getByTestId("plugin-catalogue-summary")).toHaveCount(0);
  await screenshot(page, "catalogue-empty-disabled");
});

test("truncation is flagged instead of silently dropping entries", async ({
  page,
}) => {
  await install(
    page,
    detailBody({
      catalogue: CATALOGUE,
      catalogueTruncated: true,
    }),
  );
  await openDetail(page);

  await expect(page.getByTestId("plugin-catalogue-truncated")).toBeVisible();
  await expect(page.getByTestId("plugin-catalogue-truncated")).toContainText(
    "truncated",
  );
  await screenshot(page, "catalogue-truncated");
});

test("a long catalogue scrolls inside a bounded region without a false truncation note", async ({
  page,
}) => {
  const long: CatalogueEntry[] = [];
  for (let index = 0; index < 60; index += 1) {
    long.push({
      surface: "tool",
      id: `catalogue.tool.${index}`,
      label: `Catalogue tool ${index}`,
      description: `Runs catalogue lookup ${index}.`,
      location: `tool:catalogue-${index}`,
      type: "tool",
    });
  }
  await install(
    page,
    detailBody({
      catalogue: long,
      catalogueTruncated: false,
      contributions: long.map((entry) => ({
        kind: entry.surface,
        id: entry.id,
        label: entry.label,
        description: entry.description,
        location: entry.location,
      })),
    }),
  );
  await openDetail(page);

  await expect(
    page.locator('[data-testid="plugin-catalogue-entry"]'),
  ).toHaveCount(long.length);

  const list = page.locator(".plugin-detail__catalogue-list");
  await expect(list).toBeVisible();
  const geometry = await list.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return {
      maxHeight: style.maxHeight,
      overflowY: style.overflowY,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    };
  });
  expect(geometry.maxHeight).not.toBe("none");
  expect(geometry.overflowY).toBe("auto");
  expect(geometry.scrollHeight).toBeGreaterThan(geometry.clientHeight);

  // The list is bounded and, without the truncation flag, the note stays off.
  await expect(page.getByTestId("plugin-catalogue-truncated")).toHaveCount(0);
  await screenshot(page, "catalogue-long-scroll-bounded");
});
