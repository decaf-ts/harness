// SAA-4148 — re-verification of the SAA-3982 plugin README detail-depth slice.
//
// Verifies the four new tabs on `ngx-harness-plugin-detail` (Permissions /
// Changelog / Versions / Logs) render from the existing
// `GET /plugins/:id/detail` payload, that the pre-existing README catalogue
// testids are unchanged, that every new i18n key resolves in en + pt with no
// raw-key leakage, and that axe on `/plugins` with the detail open is clean for
// this slice at 1440x900 + 390x844 in light and dark (0 scoped color-contrast,
// 0 scoped scrollable-region-focusable, no duplicate ids, no overflow).
//
// The 16-route regression sweep is the pre-existing `phase2-screens-set2`
// suite and is executed separately (see the issue evidence).
//
// Verification only. No product source is modified.

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(process.cwd(), "workdocs/screenshots/SAA-4148");
const EVIDENCE_DIR = resolve(process.cwd(), "workdocs/reports/saa-4148-evidence");

const AXE_SCRIPT = (() => {
  const override = process.env["HARNESS_AXE_SCRIPT"];
  if (override) return override;
  const candidates = [
    join(process.cwd(), "..", "for-angular", "node_modules", "axe-core", "axe.min.js"),
    join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
})();

const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

// Any color-contrast / scrollable-region-focusable finding landing on one of
// these selectors is a finding "from this slice".
const SLICE_CLASSES = [
  ".plugin-detail",
  ".plugin-detail__body",
  ".plugin-detail__tab",
  ".plugin-detail__chip",
  ".plugin-detail__versions",
  ".plugin-detail__version-row",
  ".plugin-detail__log",
  ".plugin-detail__note",
  ".plugin-detail__catalogue-list",
];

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
    description: "A fixture plugin that contributes every surface.",
    readme: "# Jira fixture\n\nA fixture plugin.",
    packageReadme: "# Jira fixture\n\nA fixture plugin.",
    generatedReadme: "# Jira fixture\n\n## What this plugin adds\n",
    readmeTruncated: false,
    changelog: [
      "# Changelog",
      "",
      "## 0.4.0 — 2026-11-30",
      "",
      "- Two-way status sync for board cards",
      "- Push run evidence back as a Jira comment",
    ].join("\n"),
    changelogTruncated: false,
    contributions: CONTRIBUTIONS,
    catalogue: CATALOGUE,
    catalogueTruncated: false,
    versions: [
      { version: "0.4.0", current: true },
      { version: "0.3.1", current: false },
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
    description: "A bare fixture plugin.",
    readme: "# Diagram fixture\n",
    packageReadme: "# Diagram fixture\n",
    generatedReadme: "",
    readmeTruncated: false,
    changelogTruncated: false,
    contributions: [],
    catalogue: [],
    catalogueTruncated: false,
    versions: [],
  };
}

async function install(
  page: Page,
  detail: Record<string, unknown>,
  plugin: Record<string, unknown> = FULL,
): Promise<void> {
  await mockHarnessApi(page, {
    plugins: [plugin],
    creatorStatus: { unlocked: false, provider: null, skills: 0, revision: 1, source: null },
    skills: [],
    unlockedSkills: [],
  });
  // Registered after the catch-all so it wins for the detail path.
  await page.route("**/harness-api/plugins/*/detail", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(detail),
    }),
  );
}

async function openDetail(
  page: Page,
  plugin: Record<string, unknown> = FULL,
): Promise<void> {
  await page.goto("/plugins", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
  const card = page.locator(`article[data-plugin-name="${plugin["name"]}"]`);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Details" }).click();
  await expect(page.locator(".plugin-detail")).toBeVisible();
}

async function openTab(page: Page, tab: string): Promise<void> {
  await page.getByTestId(`plugin-tab-${tab}`).click();
  await expect(page.getByTestId(`plugin-tab-${tab}`)).toHaveAttribute(
    "aria-selected",
    "true",
  );
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
    fullPage: false,
  });
}

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{ target: string[]; html?: string; failureSummary?: string }>;
}

async function runAxe(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: AXE_SCRIPT });
  return page.evaluate(
    async ({ tags }) => {
      const { axe } = window as unknown as {
        axe: {
          run: (
            context: Document,
            options: { runOnly: { type: string; values: string[] } },
          ) => Promise<{ violations: AxeViolation[] }>;
        };
      };
      const result = await axe.run(document, {
        runOnly: { type: "tag", values: tags },
      });
      return result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.map((node) => ({
          target: node.target,
          html: node.html,
          failureSummary: node.failureSummary,
        })),
      }));
    },
    { tags: A11Y_TAGS },
  );
}

function scopedTargets(
  violations: AxeViolation[],
  id: string,
): Array<{ violation: string; target: string }> {
  return violations
    .filter((violation) => violation.id === id)
    .flatMap((violation) =>
      violation.nodes
        .map((node) => node.target.join(" "))
        .filter((target) => SLICE_CLASSES.some((selector) => target.includes(selector)))
        .map((target) => ({ violation: id, target })),
    );
}

async function duplicateIds(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const seen = new Map<string, number>();
    for (const element of Array.from(document.querySelectorAll("[id]"))) {
      const id = element.id;
      if (!id) continue;
      seen.set(id, (seen.get(id) ?? 0) + 1);
    }
    const duplicates: Record<string, number> = {};
    for (const [id, count] of seen) if (count > 1) duplicates[id] = count;
    return duplicates;
  });
}

async function assertNoRawKeys(page: Page, where: string): Promise<void> {
  const raw = await page.evaluate(() => {
    const scope = document.querySelector(".plugin-detail");
    const text = scope ? (scope.textContent ?? "") : "";
    return /harness\.plugins\.detail\.[a-zA-Z]/.test(text);
  });
  expect(raw, `raw i18n key leaked into the detail panel (${where})`).toBe(false);
}

// ---------------------------------------------------------------------------
// 1. Tab presence + pre-existing testids unchanged
// ---------------------------------------------------------------------------

test("existing README/Contributions/Info testids are unchanged and the four new tabs are present", async ({
  page,
}) => {
  await install(page, fullDetail());
  await openDetail(page);

  for (const tab of ["readme", "contributions", "info", "permissions", "changelog", "versions", "logs"]) {
    await expect(page.getByTestId(`plugin-tab-${tab}`)).toBeVisible();
  }
  // Pre-existing catalogue selectors still resolve.
  await expect(page.getByTestId("plugin-readme-catalogue")).toBeVisible();
  await expect(page.getByTestId("plugin-catalogue-summary")).toBeVisible();
  await expect(page.getByTestId("plugin-catalogue-group")).toHaveCount(4);
  await expect(page.getByTestId("plugin-catalogue-entry")).toHaveCount(
    CATALOGUE.length,
  );

  await openTab(page, "contributions");
  await expect(page.locator(".plugin-detail__contribution")).toHaveCount(
    CONTRIBUTIONS.length,
  );
  await openTab(page, "info");
  await expect(page.locator(".plugin-detail__info")).toContainText("Capabilities");
  await expect(page.locator(".plugin-detail__info")).toContainText("board source");
  await openTab(page, "readme");
  await expect(page.getByTestId("plugin-readme-catalogue")).toBeVisible();

  await screenshot(page, "tabs-present");
});

// ---------------------------------------------------------------------------
// 2. Permissions tab
// ---------------------------------------------------------------------------

test("Permissions tab renders trust, capability chips, surface chips and the containment note", async ({
  page,
}) => {
  await install(page, fullDetail());
  await openDetail(page);
  await openTab(page, "permissions");

  await expect(page.getByTestId("plugin-permissions")).toBeVisible();
  await expect(page.getByTestId("plugin-permission-trust")).toHaveText("process");
  await expect(page.getByTestId("plugin-permission-capability")).toHaveText([
    "board source",
    "command",
    "settings",
    "inspector",
  ]);
  const surfaces = await page
    .getByTestId("plugin-permission-surface")
    .allTextContents();
  expect(surfaces.sort()).toEqual(
    ["board-source", "command", "inspector", "settings"].sort(),
  );
  await expect(page.getByTestId("plugin-permission-note")).toBeVisible();
  await expect(page.getByTestId("plugin-permission-note")).toContainText(
    "containment",
  );
  await expect(page.getByTestId("plugin-permission-capabilities-empty")).toHaveCount(0);
  await expect(page.getByTestId("plugin-permission-surfaces-empty")).toHaveCount(0);

  await screenshot(page, "permissions-full");
});

test("Permissions tab shows both honest empty states when nothing is declared", async ({
  page,
}) => {
  await install(page, bareDetail(), BARE);
  await openDetail(page, BARE);
  await openTab(page, "permissions");

  await expect(page.getByTestId("plugin-permission-trust")).toHaveText("sandbox");
  await expect(page.getByTestId("plugin-permission-capabilities-empty")).toBeVisible();
  await expect(page.getByTestId("plugin-permission-surfaces-empty")).toBeVisible();
  await expect(page.getByTestId("plugin-permission-capability")).toHaveCount(0);
  await expect(page.getByTestId("plugin-permission-surface")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 3. Changelog tab
// ---------------------------------------------------------------------------

test("Changelog tab renders the markdown changelog or the empty state", async ({
  page,
}) => {
  await install(page, fullDetail());
  await openDetail(page);
  await openTab(page, "changelog");
  await expect(page.getByTestId("plugin-changelog")).toBeVisible();
  await expect(page.getByTestId("plugin-changelog")).toContainText(
    "Two-way status sync for board cards",
  );
  await expect(page.getByTestId("plugin-changelog-empty")).toHaveCount(0);

  await install(page, bareDetail(), BARE);
  await openDetail(page, BARE);
  await openTab(page, "changelog");
  await expect(page.getByTestId("plugin-changelog-empty")).toBeVisible();
  await expect(page.getByTestId("plugin-changelog")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 4. Versions tab
// ---------------------------------------------------------------------------

test("Versions tab renders version rows with data-current plus trust/bundles, or the empty state", async ({
  page,
}) => {
  await install(page, fullDetail());
  await openDetail(page);
  await openTab(page, "versions");

  await expect(page.getByTestId("plugin-versions")).toBeVisible();
  const rows = page.getByTestId("plugin-version");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-current", "true");
  await expect(rows.nth(0)).toContainText("0.4.0");
  await expect(rows.nth(1)).toHaveAttribute("data-current", "false");
  await expect(rows.nth(1)).toContainText("0.3.1");
  await expect(page.locator(".plugin-detail__info")).toContainText("process");
  await expect(page.locator(".plugin-detail__info")).toContainText("base");
  await expect(page.getByTestId("plugin-versions-empty")).toHaveCount(0);

  await screenshot(page, "versions-full");

  await install(page, bareDetail(), BARE);
  await openDetail(page, BARE);
  await openTab(page, "versions");
  await expect(page.getByTestId("plugin-versions-empty")).toBeVisible();
  await expect(page.getByTestId("plugin-version")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 5. Logs tab
// ---------------------------------------------------------------------------

test("Logs tab shows the load error when present and never fabricates a log stream", async ({
  page,
}) => {
  await install(page, fullDetail());
  await openDetail(page);
  await openTab(page, "logs");
  await expect(page.getByTestId("plugin-logs")).toBeVisible();
  await expect(page.getByTestId("plugin-logs")).toHaveText(LOAD_ERROR);
  await expect(page.getByTestId("plugin-logs-empty")).toHaveCount(0);

  await install(page, bareDetail(), BARE);
  await openDetail(page, BARE);
  await openTab(page, "logs");
  await expect(page.getByTestId("plugin-logs-empty")).toBeVisible();
  await expect(page.getByTestId("plugin-logs-empty")).toContainText(
    "No runtime logs captured",
  );
  await expect(page.getByTestId("plugin-logs")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 6. i18n en + pt, no raw-key leakage
// ---------------------------------------------------------------------------

const NEW_KEYS = [
  "harness.plugins.detail.tabs.permissions",
  "harness.plugins.detail.tabs.changelog",
  "harness.plugins.detail.tabs.versions",
  "harness.plugins.detail.tabs.logs",
  "harness.plugins.detail.permissionTrust",
  "harness.plugins.detail.permissionCapabilities",
  "harness.plugins.detail.permissionSurfaces",
  "harness.plugins.detail.permissionNote",
  "harness.plugins.detail.noCapabilities",
  "harness.plugins.detail.noContributions",
  "harness.plugins.detail.changelogEmpty",
  "harness.plugins.detail.versionsEmpty",
  "harness.plugins.detail.logsEmpty",
  "harness.plugins.detail.current",
  "harness.plugins.detail.bundles",
];

function flatten(source: unknown, prefix = ""): Record<string, unknown> {
  if (!source || typeof source !== "object") return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(out, flatten(value, path));
    } else {
      out[path] = value;
    }
  }
  return out;
}

test("every new i18n key exists in en and pt and neither leaks a raw key", async ({
  page,
}) => {
  const buildRoot = join(process.cwd(), "dist/client/browser/assets/i18n");
  const en = flatten(JSON.parse(await readFile(join(buildRoot, "en.json"), "utf8")));
  const pt = flatten(JSON.parse(await readFile(join(buildRoot, "pt.json"), "utf8")));
  for (const key of NEW_KEYS) {
    expect(typeof en[key], `en // ${key}`).toBe("string");
    expect((en[key] as string).length, `en // ${key}`).toBeGreaterThan(0);
    expect(typeof pt[key], `pt // ${key}`).toBe("string");
    expect((pt[key] as string).length, `pt // ${key}`).toBeGreaterThan(0);
  }

  await install(page, fullDetail());
  await openDetail(page);
  // en labels render (not keys).
  await expect(page.getByTestId("plugin-tab-permissions")).toHaveText("Permissions");
  await openTab(page, "permissions");
  await assertNoRawKeys(page, "en/permissions");
  await openTab(page, "changelog");
  await assertNoRawKeys(page, "en/changelog");
  await openTab(page, "versions");
  await assertNoRawKeys(page, "en/versions");
  await openTab(page, "logs");
  await assertNoRawKeys(page, "en/logs");

  // Switch to pt through the shell control and re-check the labels.
  await page.locator("#harness-language-toggle").click();
  await expect(page.getByTestId("plugin-tab-permissions")).toHaveText("Permissões");
  await expect(page.getByTestId("plugin-tab-changelog")).toHaveText("Registo de alterações");
  await expect(page.getByTestId("plugin-tab-versions")).toHaveText("Versões");
  await expect(page.getByTestId("plugin-tab-logs")).toHaveText("Registos");
  await assertNoRawKeys(page, "pt");
  await screenshot(page, "i18n-pt");
});

// ---------------------------------------------------------------------------
// 7. axe on /plugins with the detail panel open — 2 viewports x 2 schemes
// ---------------------------------------------------------------------------

interface ComboEvidence {
  scheme: "light" | "dark";
  viewport: string;
  darkAttr: boolean;
  tabScopes: string[];
  scopedContrast: Array<{ violation: string; target: string }>;
  scopedScrollable: Array<{ violation: string; target: string }>;
  otherContrastTargets: string[];
  duplicateIds: Record<string, number>;
  consoleErrors: string[];
  pageErrors: string[];
  requestFailures: string[];
  pageOverflowPx: number;
}

const evidence: ComboEvidence[] = [];

test.afterAll(async () => {
  await mkdir(EVIDENCE_DIR, { recursive: true });
  await writeFile(
    resolve(EVIDENCE_DIR, "axe-evidence.json"),
    JSON.stringify(
      {
        build: {
          client: "harness/dist/client/browser",
          indexSha256:
            "78b20513d00d004715f1d171ee0aa81a8101dabe19f5b1a07c67a01d8b14c7a3",
          mainSha256:
            "c52ccdf63d97ce82cae08c4b7c00c5ffa06ba2f16775feb52bfbcf1df145d9f7",
        },
        a11yTags: A11Y_TAGS,
        sliceSelectors: SLICE_CLASSES,
        combos: evidence,
      },
      null,
      2,
    ),
  );
});

for (const scheme of ["light", "dark"] as const) {
  for (const viewport of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    test(`${scheme} ${viewport.name} (${viewport.width}x${viewport.height}): plugin detail a11y clean`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      const requestFailures: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      page.on("pageerror", (error) => pageErrors.push(String(error)));
      page.on("requestfailed", (request) =>
        requestFailures.push(
          `${request.method()} ${request.url()} ${request.failure()?.errorText ?? ""}`.trim(),
        ),
      );

      await install(page, fullDetail());
      await openDetail(page);
      const darkAttr = await page.evaluate(() =>
        document.body.hasAttribute("data-ds-dark-theme"),
      );
      expect(darkAttr, `dark theme attribute for ${scheme}`).toBe(scheme === "dark");

      const scopedContrast: Array<{ violation: string; target: string }> = [];
      const scopedScrollable: Array<{ violation: string; target: string }> = [];
      const otherContrastTargets: string[] = [];
      const tabScopes = ["readme", "permissions", "changelog", "versions", "logs"];
      for (const tab of tabScopes) {
        await openTab(page, tab);
        const violations = await runAxe(page);
        scopedContrast.push(...scopedTargets(violations, "color-contrast"));
        scopedScrollable.push(...scopedTargets(violations, "scrollable-region-focusable"));
        otherContrastTargets.push(
          ...violations
            .filter((violation) => violation.id === "color-contrast")
            .flatMap((violation) => violation.nodes.map((node) => node.target.join(" ")))
            .filter((target) => !SLICE_CLASSES.some((selector) => target.includes(selector))),
        );
      }

      expect(
        scopedContrast,
        `scoped color-contrast ${scheme}/${viewport.name}: ${JSON.stringify(scopedContrast, null, 2)}`,
      ).toEqual([]);
      expect(
        scopedScrollable,
        `scoped scrollable-region-focusable ${scheme}/${viewport.name}: ${JSON.stringify(scopedScrollable, null, 2)}`,
      ).toEqual([]);

      const duplicates = await duplicateIds(page);
      expect(duplicates).toEqual({});
      const pageOverflowPx = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(pageOverflowPx, "page horizontal overflow px").toBeLessThanOrEqual(1);

      expect(consoleErrors, "console errors").toEqual([]);
      expect(pageErrors, "page errors").toEqual([]);
      expect(requestFailures, "failed requests").toEqual([]);

      await screenshot(page, `axe-${scheme}-${viewport.name}`);

      evidence.push({
        scheme,
        viewport: `${viewport.width}x${viewport.height}`,
        darkAttr,
        tabScopes,
        scopedContrast,
        scopedScrollable,
        otherContrastTargets,
        duplicateIds: duplicates,
        consoleErrors,
        pageErrors,
        requestFailures,
        pageOverflowPx,
      });
    });
  }
}
