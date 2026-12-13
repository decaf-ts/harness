// SAA-3622 P9-M — per-plugin enabled / disabled / README catalogue evidence.
//
// The plugin inventory and each plugin's contribution catalogue are read from
// the live `workdocs/screenshots/p9m/live-catalogue.json` produced by
// `tests/integration/server/p9m-catalogue-live.test.ts` (real harness boot,
// real `GET /plugins/:id/detail`). Nothing here is a hand-written per-plugin
// list: the spec iterates whatever plugins the live catalogue contains.
//
// For every plugin it:
//   - captures the installed+enabled plugin card;
//   - opens the README tab and proves both directions against the live
//     catalogue (every catalogue entry rendered with label/description/
//     location, and no rendered entry absent from the catalogue);
//   - toggles the plugin off through the real `/plugins` switch, proves the
//     disabled README is empty with no stale entries, and captures the
//     installed+disabled state.
//
// Enabled per-plugin surface screenshots live in the P6 matrix runner
// (`phase2-plugin-matrix.e2e.ts` -> `workdocs/screenshots/phase2-p6/plugin-matrix/<key>-enabled.png`);
// this spec adds the disabled and README-catalogue frames the matrix does not.

import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(process.cwd(), "workdocs/screenshots/p9m");
const CATALOGUE_FILE = resolve(SCREENSHOT_DIR, "live-catalogue.json");

interface LiveEntry {
  surface: string;
  id: string;
  label: string;
  description: string;
  location: string;
  type: string;
}

interface LivePlugin {
  name: string;
  id: string;
  catalogue: LiveEntry[];
}

interface LiveCatalogue {
  plugins: LivePlugin[];
}

function keyFor(name: string): string {
  return name.replace(/^@decaf-ts\/harness-/, "");
}

async function screenshot(page: Page, state: string, key: string): Promise<void> {
  const dir = resolve(SCREENSHOT_DIR, state);
  await mkdir(dir, { recursive: true });
  await page.screenshot({
    path: resolve(dir, `${key}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

test("every live plugin: enabled card, README catalogue both directions, disabled empty", async ({
  page,
}) => {
  const raw = await readFile(CATALOGUE_FILE, "utf8");
  const live = JSON.parse(raw) as LiveCatalogue;
  expect(live.plugins.length).toBeGreaterThan(0);

  const byKey = new Map<string, LivePlugin>();
  for (const plugin of live.plugins) byKey.set(plugin.name, plugin);
  // The mock clones the plugin list, so the detail route tracks the toggled
  // plugins itself instead of reading the (separate) mock-owned array.
  const disabled = new Set<string>();

  // Installed plugins, all enabled. The harness-api mock mutates this array on
  // the real enable/disable endpoints, so the detail route reads the same
  // source of truth the toggle changes.
  const plugins = live.plugins.map((plugin) => ({
    name: plugin.name,
    id: plugin.id,
    version: "0.1.0",
    directory: `/plugins/${plugin.id}`,
    bundles: [],
    enabled: true,
  }));

  await mockHarnessApi(page, {
    plugins,
    creatorStatus: { unlocked: false, provider: null, skills: 0, revision: 1, source: null },
    skills: [],
    unlockedSkills: [],
  });

  await page.route("**/harness-api/plugins/*/detail", (route: Route) => {
    const url = new URL(route.request().url());
    const segment = decodeURIComponent(url.pathname.split("/").slice(-2)[0]);
    const status = plugins.find((entry) => entry.name === segment || entry.id === segment);
    if (!status) {
      return route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ status: 404 }),
      });
    }
    const plugin = byKey.get(status.name)!;
    const enabled = status.enabled && !disabled.has(status.name);
    const catalogue = enabled ? plugin.catalogue : [];
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "cache-control": "no-store" },
      body: JSON.stringify({
        name: status.name,
        id: status.id,
        version: status.version,
        enabled,
        trustModel: "process",
        bundles: [],
        capabilities: [],
        readme: `# ${status.name}\n`,
        packageReadme: `# ${status.name}\n`,
        generatedReadme: enabled ? "## What this plugin adds\n" : "",
        readmeTruncated: false,
        changelogTruncated: false,
        contributions: catalogue.map((entry) => ({
          kind: entry.surface,
          id: entry.id,
          label: entry.label,
          description: entry.description,
          location: entry.location,
        })),
        catalogue,
        catalogueTruncated: false,
        versions: [{ version: status.version, current: true }],
      }),
    });
  });

  for (const plugin of live.plugins) {
    const key = keyFor(plugin.name);
    const card = page.locator(`article[data-plugin-name="${plugin.name}"]`);

    await openApp(page, "/plugins");
    await expect(card, `${plugin.name} card must render`).toBeVisible();
    await expect(card, `${plugin.name} must start enabled`).toHaveAttribute(
      "data-plugin-state",
      "active",
    );
    await screenshot(page, "enabled", key);

    await card.getByRole("button", { name: "Details" }).click();
    await expect(page.getByTestId("plugin-readme-catalogue")).toBeVisible();
    await expect(
      page.getByTestId("plugin-catalogue-summary"),
    ).toContainText(`${plugin.catalogue.length} contributions`);

    const rendered = page.locator('[data-testid="plugin-catalogue-entry"]');
    await expect(
      rendered,
      `${plugin.name} must render exactly its ${plugin.catalogue.length} catalogue entries`,
    ).toHaveCount(plugin.catalogue.length);

    for (const entry of plugin.catalogue) {
      const row = page.locator(
        `[data-testid="plugin-catalogue-entry"][data-surface="${entry.surface}"][data-contribution-id="${entry.id}"]`,
      );
      await expect(row, `${plugin.name} ${entry.surface}:${entry.id} must render`).toHaveCount(1);
      await expect(row, `${plugin.name} ${entry.id} label`).toContainText(entry.label);
      await expect(row, `${plugin.name} ${entry.id} description`).toContainText(
        entry.description,
      );
      await expect(row, `${plugin.name} ${entry.id} location`).toContainText(
        entry.location,
      );
    }

    // Reverse: nothing rendered that the live catalogue does not contain.
    const renderedKeys = await rendered.evaluateAll((nodes) =>
      nodes.map((node) => ({
        surface: node.getAttribute("data-surface") ?? "",
        id: node.getAttribute("data-contribution-id") ?? "",
      })),
    );
    const catalogueKeys = new Set(plugin.catalogue.map((entry) => `${entry.surface}:${entry.id}`));
    for (const entry of renderedKeys) {
      expect(
        catalogueKeys.has(`${entry.surface}:${entry.id}`),
        `${plugin.name} rendered stale entry ${entry.surface}:${entry.id}`,
      ).toBe(true);
    }
    expect(renderedKeys.length).toBe(plugin.catalogue.length);

    await screenshot(page, "readme", key);

    // Disable through the real switch and prove the disabled README is empty.
    await openApp(page, "/plugins");
    const toggle = card.getByRole("switch");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(card).toHaveAttribute("data-plugin-state", "inactive");
    disabled.add(plugin.name);
    await screenshot(page, "disabled", key);

    // A full reload drops the Angular service's cached enabled detail so the
    // disabled fetch (catalogue: []) is exercised instead of the stale view.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 30_000 });
    await card.getByRole("button", { name: "Details" }).click();
    await expect(page.getByTestId("plugin-catalogue-empty")).toBeVisible();
    await expect(page.locator('[data-testid="plugin-catalogue-entry"]')).toHaveCount(0);
  }
});

test("every live plugin: not installed leaves zero references outside /plugins", async ({
  page,
}) => {
  const raw = await readFile(CATALOGUE_FILE, "utf8");
  const live = JSON.parse(raw) as LiveCatalogue;

  const allActive = live.plugins.map((plugin) => ({
    name: plugin.name,
    id: plugin.id,
    version: "0.1.0",
    directory: `/plugins/${plugin.id}`,
    bundles: [] as string[],
    enabled: true,
  }));

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  for (const plugin of live.plugins) {
    const key = keyFor(plugin.name);
    await page.unroute("**/harness-api/**");
    await mockHarnessApi(page, {
      plugins: allActive.filter((entry) => entry.name !== plugin.name),
      creatorStatus: { unlocked: false, provider: null, skills: 0, revision: 1, source: null },
      skills: [],
      unlockedSkills: [],
    });

    const contributionIds = new Set(plugin.catalogue.map((entry) => entry.id));
    for (const host of ["/chat", "/plugin-demo", "/settings"]) {
      await openApp(page, host);
      const mounted = await page
        .locator("[data-contribution-id]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-contribution-id") ?? ""),
        );
      const leaked = mounted.filter((id) => contributionIds.has(id));
      expect(
        leaked,
        `${plugin.name} contributions must not render on ${host} while not installed`,
      ).toEqual([]);
      expect(pageErrors, `no page errors while ${plugin.name} is not installed`).toEqual([]);
    }

    await openApp(page, "/plugins");
    await expect(
      page.locator(`article[data-plugin-name="${plugin.name}"]`),
      `${plugin.name} must be absent from the installed list`,
    ).toHaveCount(0);
    await screenshot(page, "not-installed", key);
  }
});
