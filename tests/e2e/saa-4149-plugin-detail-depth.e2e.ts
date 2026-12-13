// SAA-4149 — independent visual conformance re-run for the SAA-3982
// plugin-README detail-depth slice: the Permissions / Changelog / Versions /
// Logs tabs on `/plugins` plugin detail.
//
// Drives the frozen built Angular client against deterministic harness REST
// fixtures. Two plugins are seeded: one with a changelog + versions + a load
// error, and one with none of them (honest empty states). It verifies tab
// presence + keyboard reachability + prior tabs, tab content, token contrast in
// light and dark, axe, and duplicate-id/overflow, and captures screenshots.
//
// Verification only. No product source is modified.

import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(
  process.cwd(),
  process.env["HARNESS_SAA4149_SCREENSHOT_DIR"] ??
    "workdocs/screenshots/SAA-4149",
);
const EVIDENCE_DIR = resolve(
  process.cwd(),
  process.env["HARNESS_SAA4149_EVIDENCE_DIR"] ??
    "workdocs/reports/saa-4149-evidence",
);

const TABS = [
  "readme",
  "contributions",
  "info",
  "permissions",
  "changelog",
  "versions",
  "logs",
] as const;
type Tab = (typeof TABS)[number];

const NEW_TABS: Tab[] = ["permissions", "changelog", "versions", "logs"];

const FULL = {
  name: "@decaf-ts/harness-jira-fixture",
  version: "0.4.0",
  directory: "/fixtures/jira",
  bundles: ["base", "web-app"],
  enabled: true,
};
const BARE = {
  name: "@decaf-ts/harness-diagram-fixture",
  version: "0.2.0",
  directory: "/fixtures/diagram",
  bundles: [],
  enabled: true,
};

const LOAD_ERROR =
  "Plugin runtime failed to load: connect ECONNREFUSED for jira-sync worker";

const CHANGELOG = [
  "# Changelog",
  "",
  "## 0.4.0 — 2026-11-30",
  "",
  "- Two-way status sync for board cards",
  "- Push run evidence back as a Jira comment",
  "",
  "## 0.3.1 — 2026-10-12",
  "",
  "- Rotate an expired API token without a restart",
].join("\n");

const CONTRIBUTIONS = [
  {
    kind: "board-source",
    id: "jira.board.source",
    label: "Jira board source",
    description: "Imports matching Jira issues onto the board.",
    location: "board:jira",
  },
  {
    kind: "command",
    id: "acme.jira.sync",
    label: "Sync Jira",
    description: "Pulls matching issues now.",
    location: "command:/jira sync",
  },
  {
    kind: "settings",
    id: "jira.settings",
    label: "Jira settings",
    description: "Configure site, JQL and status mapping.",
    location: "settings:integrations.jira",
  },
  {
    kind: "inspector",
    id: "jira.inspector",
    label: "Jira inspector",
    description: "Shows linked issue and sync state.",
    location: "inspector:right",
  },
];

const CATALOGUE = CONTRIBUTIONS.map((entry) => ({
  surface: entry.kind,
  id: entry.id,
  label: entry.label,
  description: entry.description,
  location: entry.location,
  type: entry.kind,
}));

function fullDetail(): Record<string, unknown> {
  return {
    name: FULL.name,
    id: "jira-fixture",
    version: FULL.version,
    enabled: true,
    trustModel: "process",
    bundles: ["base", "web-app"],
    capabilities: ["board source", "command", "settings", "inspector"],
    description:
      "Import Jira issues into the board as tasks and sync status both ways.",
    readme: "# Jira connector\n\nA fixture plugin that mirrors the Jira mockup.",
    packageReadme:
      "# Jira connector\n\nA fixture plugin that mirrors the Jira mockup.",
    generatedReadme: "# Jira connector\n\n## What this plugin adds\n",
    readmeTruncated: false,
    changelog: CHANGELOG,
    changelogTruncated: false,
    contributions: CONTRIBUTIONS,
    catalogue: CATALOGUE,
    catalogueTruncated: false,
    versions: [
      { version: "0.4.0", current: true },
      { version: "0.3.1", current: false },
      { version: "0.3.0", current: false },
    ],
    error: LOAD_ERROR,
  };
}

function bareDetail(): Record<string, unknown> {
  return {
    name: BARE.name,
    id: "diagram-fixture",
    version: BARE.version,
    enabled: true,
    trustModel: "sandbox",
    bundles: [],
    capabilities: [],
    description: "A minimal diagram plugin with no extra metadata.",
    readme: "# Diagram\n\nA minimal fixture plugin.",
    packageReadme: "# Diagram\n\nA minimal fixture plugin.",
    generatedReadme: "",
    readmeTruncated: false,
    changelogTruncated: false,
    contributions: [],
    catalogue: [],
    catalogueTruncated: false,
    versions: [],
  };
}

async function install(page: Page): Promise<void> {
  await mockHarnessApi(page, {
    plugins: [FULL, BARE],
    creatorStatus: {
      unlocked: false,
      provider: null,
      skills: 0,
      revision: 1,
      source: null,
    },
    skills: [],
    unlockedSkills: [],
  });
  await page.route("**/harness-api/plugins/*/detail", (route) => {
    const name = decodeURIComponent(
      new URL(route.request().url()).pathname.split("/").slice(-2)[0],
    );
    const body = name === BARE.name ? bareDetail() : fullDetail();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
}

async function openDetail(page: Page, name: string): Promise<void> {
  await page.goto("/plugins", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
  if (await page.locator(".plugin-detail").isVisible().catch(() => false)) {
    await page.locator(".plugin-detail__close").click();
  }
  const card = page.locator(`article[data-plugin-name="${name}"]`);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Details" }).click();
  await expect(page.locator(".plugin-detail")).toBeVisible();
  await expect(page.getByTestId("plugin-tab-permissions")).toBeVisible();
  // Wait for translations to resolve (raw i18n keys are not shown).
  await expect(page.getByTestId("plugin-tab-permissions")).toHaveText(
    /Permissions/,
  );
}

async function activate(page: Page, tab: Tab): Promise<void> {
  const el = page.getByTestId(`plugin-tab-${tab}`);
  await el.click();
  await expect(el).toHaveAttribute("aria-selected", "true");
}

async function screenshot(
  page: Page,
  name: string,
  fullPage = true,
): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
    fullPage,
  });
}

// --- axe -------------------------------------------------------------------

const AXE_SCRIPT = (() => {
  const override = process.env["HARNESS_AXE_SCRIPT"];
  if (override) return override;
  const candidates = [
    join(process.cwd(), "..", "for-angular", "node_modules", "axe-core", "axe.min.js"),
    join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
})();

interface AxeViolation {
  id: string;
  impact?: string | null;
  nodes: Array<{ target: string[]; html: string }>;
}

async function runAxe(
  page: Page,
): Promise<{ violations: AxeViolation[]; incomplete: AxeViolation[] }> {
  const present = await page.evaluate(() => Boolean((window as unknown as Record<string, unknown>)["axe"]));
  if (!present) await page.addScriptTag({ path: AXE_SCRIPT });
  return page.evaluate(async () => {
    const map = (rows: Array<{
      id: string;
      impact?: string | null;
      nodes: Array<{ target: string[]; html: string }>;
    }>) =>
      rows.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.map((node) => ({
          target: node.target,
          html: node.html,
        })),
      }));
    const { axe } = window as unknown as {
      axe: {
        run: (
          context: Document,
          options: { runOnly: { type: string; values: string[] } },
        ) => Promise<{
          violations: Array<{
            id: string;
            impact?: string | null;
            nodes: Array<{ target: string[]; html: string }>;
          }>;
          incomplete: Array<{
            id: string;
            impact?: string | null;
            nodes: Array<{ target: string[]; html: string }>;
          }>;
        }>;
      };
    };
    const result = await axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return {
      violations: map(result.violations),
      incomplete: map(result.incomplete),
    };
  });
}

/** Whether an axe violation targets the plugin detail panel. */
function inPluginDetail(violation: AxeViolation): boolean {
  return violation.nodes.some((node) =>
    node.target.some((target) => target.includes("plugin-detail")),
  );
}

// --- contrast --------------------------------------------------------------

interface ContrastSample {
  selector: string;
  text?: string;
  color?: string;
  background?: string;
  ratio?: number | null;
  fontSize?: string;
  fontWeight?: string;
  largeText?: boolean;
  required?: number;
  pass?: boolean;
  missing?: boolean;
}

async function measure(
  page: Page,
  selector: string,
): Promise<ContrastSample> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return { selector: sel, missing: true };
    const parse = (value: string) => {
      const m = value.match(/rgba?\(([^)]+)\)/i);
      if (!m) return null;
      const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
      return {
        r: parts[0],
        g: parts[1],
        b: parts[2],
        a: parts.length > 3 ? parts[3] : 1,
      };
    };
    const over = (
      fg: { r: number; g: number; b: number; a: number },
      bg: { r: number; g: number; b: number; a: number },
    ) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });
    const lum = (c: { r: number; g: number; b: number }) => {
      const ch = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
    };
    const contrast = (
      a: { r: number; g: number; b: number },
      b: { r: number; g: number; b: number },
    ) => {
      const l1 = lum(a);
      const l2 = lum(b);
      const hi = Math.max(l1, l2);
      const lo = Math.min(l1, l2);
      return (hi + 0.05) / (lo + 0.05);
    };
    const resolveBg = (node: HTMLElement | null) => {
      const stack: Array<{ r: number; g: number; b: number; a: number }> = [];
      let cur: HTMLElement | null = node;
      while (cur) {
        const c = parse(getComputedStyle(cur).backgroundColor);
        if (c && c.a > 0) stack.push(c);
        cur = cur.parentElement;
      }
      let base = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = stack.length - 1; i >= 0; i -= 1) base = over(stack[i], base);
      return base;
    };

    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    const bg = resolveBg(el);
    if (!fg) {
      return {
        selector: sel,
        text: (el.textContent ?? "").trim().slice(0, 90),
        color: cs.color,
        background: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
        ratio: null,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
      };
    }
    const fgResolved = fg.a < 1 ? over(fg, bg) : fg;
    const ratio = contrast(fgResolved, bg);
    const fontPx = parseFloat(cs.fontSize);
    const weight = Number(cs.fontWeight) || 400;
    const largeText = fontPx >= 24 || (fontPx >= 18.66 && weight >= 700);
    const required = largeText ? 3 : 4.5;
    return {
      selector: sel,
      text: (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 90),
      color: cs.color,
      background: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
      ratio: Math.round(ratio * 100) / 100,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      largeText,
      required,
      pass: ratio >= required,
    };
  }, selector);
}

async function measureMany(
  page: Page,
  selectors: string[],
): Promise<ContrastSample[]> {
  const out: ContrastSample[] = [];
  for (const selector of selectors) out.push(await measure(page, selector));
  return out;
}

const TAB_MEASUREMENTS: Record<Tab, string[]> = {
  readme: ["#plugin-catalogue-title", '[data-testid="plugin-tab-permissions"]'],
  contributions: ['[data-testid="plugin-tab-contributions"]', ".plugin-detail__contribution-id"],
  info: ['[data-testid="plugin-tab-info"]', ".plugin-detail__chip"],
  permissions: [
    '[data-testid="plugin-tab-permissions"]',
    '[data-testid="plugin-tab-changelog"]',
    '[data-testid="plugin-permission-trust"]',
    '[data-testid="plugin-permission-capability"]',
    '[data-testid="plugin-permission-surface"]',
    '[data-testid="plugin-permission-note"]',
  ],
  changelog: ['[data-testid="plugin-tab-changelog"]', '[data-testid="plugin-changelog"] h1', '[data-testid="plugin-changelog"] h2', '[data-testid="plugin-changelog"] li'],
  versions: ['[data-testid="plugin-tab-versions"]', ".plugin-detail__version", ".plugin-detail__version-current", '[data-testid="plugin-versions"] + .plugin-detail__info dd'],
  logs: ['[data-testid="plugin-tab-logs"]', '[data-testid="plugin-logs"]'],
};

const BARE_TAB_MEASUREMENTS: Record<string, string[]> = {
  permissions: [
    '[data-testid="plugin-tab-permissions"]',
    '[data-testid="plugin-permission-trust"]',
    '[data-testid="plugin-permission-note"]',
  ],
  changelog: ['[data-testid="plugin-changelog-empty"]'],
  versions: ['[data-testid="plugin-versions-empty"]'],
  logs: ['[data-testid="plugin-logs-empty"]'],
};

async function duplicateIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const el of Array.from(document.querySelectorAll("[id]"))) {
      const id = el.getAttribute("id");
      if (!id) continue;
      if (seen.has(id)) duplicates.add(id);
      else seen.add(id);
    }
    return [...duplicates];
  });
}

async function overflowsHorizontally(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
}

async function waitForColorScheme(
  page: Page,
  scheme: "light" | "dark",
): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  if (scheme === "dark") {
    await page
      .waitForFunction(
        () => document.body.hasAttribute("data-ds-dark-theme"),
        undefined,
        { timeout: 5_000 },
      )
      .catch(async () => {
        // Theme service may not have started before the attribute query; reload.
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector(".harness-shell", { timeout: 30_000 });
        await page.waitForFunction(
          () => document.body.hasAttribute("data-ds-dark-theme"),
          undefined,
          { timeout: 10_000 },
        );
      });
  } else {
    await page
      .waitForFunction(
        () => !document.body.hasAttribute("data-ds-dark-theme"),
        undefined,
        { timeout: 5_000 },
      )
      .catch(() => undefined);
  }
}

const axeEvidence: Record<string, AxeViolation[]> = {};
const contrastEvidence: Record<string, ContrastSample[]> = {};

test.describe("SAA-4149 plugin detail depth", () => {
  test("tabs present, prior tabs still work, key keyboard reachable", async ({
    page,
  }) => {
    await install(page);
    await openDetail(page, FULL.name);

    for (const tab of TABS) {
      await expect(page.getByTestId(`plugin-tab-${tab}`)).toBeVisible();
    }

    // Prior tabs still work.
    await activate(page, "readme");
    await expect(page.getByTestId("plugin-readme-catalogue")).toBeVisible();
    await activate(page, "contributions");
    await expect(page.locator(".plugin-detail__contribution")).toHaveCount(
      CONTRIBUTIONS.length,
    );
    await activate(page, "info");
    await expect(page.locator(".plugin-detail__info")).toContainText(
      "board source",
    );
    await activate(page, "readme");

    // Keyboard: a forward Tab walk must reach every tab, each with a visible
    // focus ring, and Enter on the focused tab must activate it.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const reached: Array<{ tab: string; ring: string }> = [];
    for (let i = 0; i < 260 && reached.length < TABS.length; i += 1) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return null;
        const style = getComputedStyle(el);
        return {
          testId: el.getAttribute("data-testid") ?? "",
          ring:
            style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0
              ? `${style.outlineStyle} ${style.outlineWidth}`
              : "",
        };
      });
      if (!focused?.testId?.startsWith("plugin-tab-")) continue;
      const tab = focused.testId.replace("plugin-tab-", "") as Tab;
      if (!TABS.includes(tab)) continue;
      if (reached.some((entry) => entry.tab === tab)) continue;
      // Enter activates the focused tab.
      await page.keyboard.press("Enter");
      await expect(page.getByTestId(`plugin-tab-${tab}`)).toHaveAttribute(
        "aria-selected",
        "true",
      );
      reached.push({ tab, ring: focused.ring });
    }

    expect(reached.length).toBe(TABS.length);
    expect([...reached.map((entry) => entry.tab)].sort()).toEqual(
      [...TABS].sort(),
    );
    expect(reached.every((entry) => entry.ring.length > 0)).toBe(true);
    await mkdir(EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(EVIDENCE_DIR, "keyboard.json"),
      JSON.stringify({ reached }, null, 2),
    );

    await screenshot(page, "full-keyboard-readme-1440-light");
  });

  test("permissions, changelog, versions and logs render seeded depth", async ({
    page,
  }) => {
    await install(page);
    await openDetail(page, FULL.name);

    // Permissions
    await activate(page, "permissions");
    await expect(page.getByTestId("plugin-permission-trust")).toHaveText(
      "process",
    );
    await expect(page.getByTestId("plugin-permission-capability")).toHaveCount(4);
    await expect(
      page.getByTestId("plugin-permission-capability").first(),
    ).toHaveText("board source");
    const surfaces = page.getByTestId("plugin-permission-surface");
    await expect(surfaces).toHaveCount(4);
    expect(new Set(await surfaces.allTextContents()).size).toBe(4);
    await expect(page.getByTestId("plugin-permission-note")).toContainText(
      "containment",
    );

    // Changelog renders the plugin changelog markdown.
    await activate(page, "changelog");
    const changelog = page.getByTestId("plugin-changelog");
    await expect(changelog).toBeVisible();
    await expect(changelog.locator("h1")).toHaveText("Changelog");
    await expect(changelog.locator("h2")).toHaveCount(2);
    await expect(changelog).toContainText("Two-way status sync");
    await expect(changelog).toContainText("Rotate an expired API token");
    await expect(page.getByTestId("plugin-changelog-empty")).toHaveCount(0);

    // Versions: list, current marker, install details.
    await activate(page, "versions");
    const rows = page.getByTestId("plugin-version");
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toHaveAttribute("data-current", "true");
    await expect(rows.first()).toContainText("0.4.0");
    await expect(rows.first()).toContainText("current");
    await expect(
      page.locator('[data-testid="plugin-version"][data-current="false"]'),
    ).toHaveCount(2);
    const versionInfo = page.locator(
      '[data-testid="plugin-versions"] + .plugin-detail__info',
    );
    await expect(versionInfo).toContainText("process");
    await expect(versionInfo).toContainText("base");
    await expect(versionInfo).toContainText("web-app");
    await expect(page.getByTestId("plugin-versions-empty")).toHaveCount(0);

    // Logs: the load error text verbatim, no fabricated log lines/timings.
    await activate(page, "logs");
    const logs = page.getByTestId("plugin-logs");
    await expect(logs).toHaveText(LOAD_ERROR);
    await expect(page.getByTestId("plugin-logs-empty")).toHaveCount(0);
    const logsText = (await logs.textContent()) ?? "";
    expect(logsText).not.toMatch(/\b\d{2}:\d{2}:\d{2}\b/);
  });

  test("a plugin without changelog/versions/logs shows honest empty states", async ({
    page,
  }) => {
    await install(page);
    await openDetail(page, BARE.name);

    await activate(page, "permissions");
    await expect(page.getByTestId("plugin-permission-trust")).toHaveText(
      "sandbox",
    );
    await expect(
      page.getByTestId("plugin-permission-capabilities-empty"),
    ).toBeVisible();
    await expect(
      page.getByTestId("plugin-permission-surfaces-empty"),
    ).toBeVisible();
    await expect(page.getByTestId("plugin-permission-note")).toContainText(
      "containment",
    );

    await activate(page, "changelog");
    await expect(page.getByTestId("plugin-changelog-empty")).toHaveText(
      "This plugin ships no changelog.",
    );
    await expect(page.getByTestId("plugin-changelog")).toHaveCount(0);

    await activate(page, "versions");
    await expect(page.getByTestId("plugin-versions-empty")).toHaveText(
      "No version history is available.",
    );
    await expect(page.getByTestId("plugin-version")).toHaveCount(0);

    await activate(page, "logs");
    await expect(page.getByTestId("plugin-logs-empty")).toHaveText(
      "No runtime logs captured for this plugin.",
    );
    await expect(page.getByTestId("plugin-logs")).toHaveCount(0);
  });

  test("light + dark conformance: screenshots, contrast, axe, dup-id/overflow", async ({
    page,
  }) => {
    await install(page);

    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) =>
      consoleErrors.push(`pageerror: ${error.message}`),
    );
    page.on("requestfailed", (request) => {
      if (!request.url().includes("/harness-api/")) return;
      const errorText = request.failure()?.errorText ?? "failed";
      if (errorText.includes("ERR_ABORTED")) return;
      failedRequests.push(`${request.method()} ${request.url()} — ${errorText}`);
    });

    const viewports = [
      { name: "1440", width: 1440, height: 900 },
      { name: "390", width: 390, height: 844 },
    ] as const;
    const schemes = ["light", "dark"] as const;

    const dupOverflow: Record<string, unknown> = {};
    const incompleteEvidence: Record<string, AxeViolation[]> = {};

    for (const vp of viewports) {
      for (const scheme of schemes) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await waitForColorScheme(page, scheme);
        await openDetail(page, FULL.name);
        if (scheme === "dark") {
          await expect(async () => {
            expect(
              await page.evaluate(() =>
                document.body.hasAttribute("data-ds-dark-theme"),
              ),
            ).toBe(true);
          }).toPass({ timeout: 10_000 });
        }

        const tabsToShoot: Tab[] = [...TABS];
        for (const tab of tabsToShoot) {
          await activate(page, tab);
          const key = `${tab}-${vp.name}-${scheme}`;
          await screenshot(page, `full-${key}`);
          const result = await runAxe(page);
          axeEvidence[key] = result.violations;
          incompleteEvidence[key] = result.incomplete;
          contrastEvidence[`full-${key}`] = await measureMany(
            page,
            TAB_MEASUREMENTS[tab],
          );
          await mkdir(EVIDENCE_DIR, { recursive: true });
          await writeFile(
            resolve(EVIDENCE_DIR, `axe-full-${key}.json`),
            JSON.stringify(result, null, 2),
          );
        }

        dupOverflow[`full-${vp.name}-${scheme}`] = {
          duplicates: await duplicateIds(page),
          overflow: await overflowsHorizontally(page),
        };

        // Bare plugin empty states at 1440 and 390, both themes.
        await waitForColorScheme(page, scheme);
        await openDetail(page, BARE.name);
        for (const tab of NEW_TABS) {
          await activate(page, tab);
          const key = `${tab}-${vp.name}-${scheme}`;
          await screenshot(page, `bare-${key}`);
          if (vp.name === "1440") {
            const result = await runAxe(page);
            axeEvidence[`bare-${key}`] = result.violations;
            incompleteEvidence[`bare-${key}`] = result.incomplete;
            await writeFile(
              resolve(EVIDENCE_DIR, `axe-bare-${key}.json`),
              JSON.stringify(result, null, 2),
            );
          }
          contrastEvidence[`bare-${key}`] = await measureMany(
            page,
            BARE_TAB_MEASUREMENTS[tab],
          );
        }
        dupOverflow[`bare-${vp.name}-${scheme}`] = {
          duplicates: await duplicateIds(page),
          overflow: await overflowsHorizontally(page),
        };
      }
    }

    await writeFile(
      resolve(EVIDENCE_DIR, "contrast.json"),
      JSON.stringify(contrastEvidence, null, 2),
    );
    await writeFile(
      resolve(EVIDENCE_DIR, "dup-overflow.json"),
      JSON.stringify(dupOverflow, null, 2),
    );
    await writeFile(
      resolve(EVIDENCE_DIR, "console.json"),
      JSON.stringify({ consoleErrors, failedRequests }, null, 2),
    );

    const contrastFailures: string[] = [];
    for (const [key, samples] of Object.entries(contrastEvidence)) {
      for (const sample of samples) {
        if (sample.missing) {
          contrastFailures.push(`${key}: missing ${sample.selector}`);
          continue;
        }
        if (sample.ratio !== null && sample.pass === false) {
          contrastFailures.push(
            `${key}: ${sample.selector} ${sample.ratio}:1 < ${sample.required}:1`,
          );
        }
      }
    }

    const detailViolations = Object.entries(axeEvidence).flatMap(
      ([key, violations]) =>
        violations
          .filter(inPluginDetail)
          .map((violation) => `${key}: ${violation.id}`),
    );
    const detailIncomplete = Object.entries(incompleteEvidence).flatMap(
      ([key, findings]) =>
        findings
          .filter((finding) => finding.id === "color-contrast")
          .filter(inPluginDetail)
          .map((finding) => `${key}: ${finding.id} (needs review)`),
    );

    const dupFailures: string[] = [];
    const overflowFailures: string[] = [];
    for (const [key, value] of Object.entries(dupOverflow)) {
      const entry = value as { duplicates: string[]; overflow: boolean };
      if (entry.duplicates.length) {
        dupFailures.push(`${key}: ${entry.duplicates.join(", ")}`);
      }
      if (entry.overflow) overflowFailures.push(`${key}: horizontal overflow`);
    }

    // axe reports `color-contrast` as *incomplete* (not a violation) for
    // surfaces whose effective background it cannot resolve through the
    // theme's layered/alpha backgrounds. That is a known axe limitation that
    // affects the whole themed app (not just this panel), so the manual
    // alpha-composited ratio above is the authoritative contrast gate. The
    // incomplete list is still written to evidence for transparency.
    const gate = {
      contrastFailures,
      axePanelViolations: detailViolations,
      dupFailures,
      overflowFailures,
      consoleErrors,
      failedRequests,
    };
    await writeFile(
      resolve(EVIDENCE_DIR, "verdict.json"),
      JSON.stringify(
        { ...gate, axePanelIncompleteAdvisory: detailIncomplete },
        null,
        2,
      ),
    );

    expect(gate).toEqual({
      contrastFailures: [],
      axePanelViolations: [],
      dupFailures: [],
      overflowFailures: [],
      consoleErrors: [],
      failedRequests: [],
    });
  });
});
