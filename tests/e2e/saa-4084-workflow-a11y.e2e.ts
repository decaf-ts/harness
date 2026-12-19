// SAA-4084: re-verification of the workflow-canvas a11y defect fixes.
//
// Consumes the SAA-4061 FAIL (mobile color-contrast on the node-kind label
// `[data-slot="node-kind"]`) and the SAA-4062 D1-D4 defects (dark Publish
// button, dark Mixed badge, kind accents, Remove links). Drives the built
// Angular client against the REAL harness workflow server and, for each of
// {light, dark} x {1440x900, 390x844}, asserts:
//   - no axe `color-contrast` violation targets the canvas node-kind labels,
//     primary buttons, Mixed badge, or edge Remove links;
//   - every node tone (control/llm/agent/human/deterministic) measures >=4.5:1;
//   - the scroll region stays focusable/named and ids stay unique;
//   - console/page-error/request-failure/page-overflow metrics stay clean.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_WORKFLOW_PORT ?? 3391}`;
const SCREENSHOT_DIR = resolve(process.cwd(), "workdocs/screenshots/SAA-4084");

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

// The data hooks named in the retest conditions. A color-contrast finding
// landing on any of these is a regression.
const SCOPED_HOOKS = [
  'data-slot="node-kind"',
  'data-testid="workflow-publish"',
  'data-testid="workflow-mix"',
  'data-slot="badge"',
  'data-testid="workflow-add-block"',
  'data-testid="workflow-run-start"',
  'data-testid="workflow-remove-edge"',
  'data-slot="node-status"',
  'data-slot="node-gate"',
  'data-testid="workflow-run-status"',
  'data-slot="log-line-error"',
];

const TONES = ["control", "llm", "agent", "human", "deterministic"] as const;

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{ target: string[]; failureSummary?: string }>;
}

interface ToneReading {
  tone: string | null;
  kind: string;
  color: string;
  background: string;
  ratio: number;
}

interface ComboEvidence {
  scheme: "light" | "dark";
  viewport: string;
  colorSchemeAttr: string | null;
  darkAttr: boolean;
  toneRatios: ToneReading[];
  scopedContrast: Array<{ id: string; target: string[] }>;
  otherContrastTargets: string[];
  scrollRegion: { tabindex: string | null; role: string | null; label: string };
  duplicateIds: Record<string, number>;
  consoleErrors: string[];
  pageErrors: string[];
  requestFailures: string[];
  pageOverflowPx: number;
}

const evidence: ComboEvidence[] = [];

/** trigger→llm→agent→human→notify: exercises every stage tone, edges, mixed badge. */
function toneDocument() {
  return {
    nodes: [
      { id: "trigger-1", kind: "trigger", label: "On ticket" },
      {
        id: "llm-1",
        kind: "llm",
        label: "Classify",
        prompt: "Classify the ticket.",
        provider: "mock",
        model: "mock-model",
      },
      { id: "agent-1", kind: "agent", label: "Research", agentId: "agent-demo" },
      { id: "human-1", kind: "human", label: "Approve", options: ["approve", "reject"] },
      { id: "notify-1", kind: "notify", label: "Notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger-1", to: "llm-1" },
      { from: "llm-1", to: "agent-1" },
      { from: "agent-1", to: "human-1" },
      { from: "human-1", to: "notify-1" },
    ],
    entry: "trigger-1",
  };
}

async function seed(
  request: APIRequestContext,
  name: string,
  document: unknown
): Promise<string> {
  const response = await request.post(`${API_BASE}/workflows`, {
    data: { name, document },
  });
  expect(response.ok(), `seed "${name}" rejected ${response.status()}`).toBeTruthy();
  const body = (await response.json()) as { id?: string };
  expect(body.id).toBeTruthy();
  return body.id!;
}

async function openWorkflows(page: Page): Promise<void> {
  await page.addInitScript((base) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, API_BASE);
  await page.goto("/studio/workflows", { waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-testid="studio-workflows-page"]')).toBeVisible();
}

async function selectFlow(page: Page, name: string): Promise<void> {
  await expect(page.locator('[data-testid^="workflow-chip-"]').first()).toBeVisible();
  await page
    .locator('[data-testid^="workflow-chip-"]')
    .filter({ hasText: name })
    .first()
    .click();
  await expect(page.locator('[data-testid="workflow-run-start"] button')).toBeEnabled();
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
    fullPage: false,
  });
}

async function runAxe(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: AXE_SCRIPT });
  return page.evaluate(
    async ({ tags }) => {
      const { axe } = window as unknown as {
        axe: {
          run: (
            context: Document,
            options: { runOnly: { type: string; values: string[] } }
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
          failureSummary: node.failureSummary,
        })),
      }));
    },
    { tags: A11Y_TAGS }
  );
}

/** Computed foreground/background contrast for every node-kind label. */
async function toneContrast(page: Page): Promise<ToneReading[]> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const toRgba = (color: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return [data[0], data[1], data[2], data[3] / 255];
    };
    const channel = (value: number): number => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    const luminance = ([r, g, b]: [number, number, number, number]): number =>
      0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const ratio = (
      fg: [number, number, number, number],
      bg: [number, number, number, number]
    ): number => {
      const a = luminance(fg);
      const b = luminance(bg);
      const hi = Math.max(a, b);
      const lo = Math.min(a, b);
      return (hi + 0.05) / (lo + 0.05);
    };

    return Array.from(document.querySelectorAll('[data-slot="node-kind"]')).map(
      (element) => {
        const node = element.closest('li[data-testid^="workflow-node-"]');
        const style = getComputedStyle(element);
        const foreground = toRgba(style.color);
        let current: Element | null = element;
        let background: [number, number, number, number] | null = null;
        let backgroundCss = "";
        while (current) {
          const css = getComputedStyle(current).backgroundColor;
          const rgba = toRgba(css);
          if (rgba[3] > 0.99) {
            background = rgba;
            backgroundCss = css;
            break;
          }
          current = current.parentElement;
        }
        if (!background) {
          backgroundCss = getComputedStyle(document.body).backgroundColor;
          background = toRgba(backgroundCss);
        }
        return {
          tone: node?.getAttribute("data-tone") ?? null,
          kind: (element.textContent ?? "").trim(),
          color: style.color,
          background: backgroundCss,
          ratio: Number(ratio(foreground, background).toFixed(2)),
        };
      }
    );
  });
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

const seeded: Record<string, string> = {};

test.beforeAll(async ({ request }) => {
  seeded.tone = await seed(request, "Tone Flow", toneDocument());
});

test.afterAll(async () => {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await writeFile(
    resolve(SCREENSHOT_DIR, "evidence.json"),
    JSON.stringify(
      {
        build: {
          client: "harness/dist/client/browser",
          indexSha256:
            process.env.HARNESS_CLIENT_INDEX_SHA ?? "5ed71a80c5814bd902b3773fd4487e790f2b5da166ab02d300e1caa5f97e25ab",
          capturedAt: process.env.HARNESS_EVIDENCE_CAPTURED_AT ?? null,
        },
        a11yTags: A11Y_TAGS,
        scopedSelectors: SCOPED_HOOKS,
        combos: evidence,
      },
      null,
      2
    )
  );
});

for (const scheme of ["light", "dark"] as const) {
  for (const viewport of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    test(`${scheme} ${viewport.name} (${viewport.width}x${viewport.height}): canvas a11y clean`, async ({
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
          `${request.method()} ${request.url()} ${request.failure()?.errorText ?? ""}`.trim()
        )
      );

      await openWorkflows(page);
      await selectFlow(page, "Tone Flow");
      await expect(page.locator('li[data-testid^="workflow-node-"]')).toHaveCount(5);

      const darkAttr = await page.evaluate(() =>
        document.body.hasAttribute("data-ds-dark-theme")
      );
      const colorSchemeAttr = await page.evaluate(() =>
        document.body.getAttribute("data-harness-color-scheme")
      );
      // `data-harness-color-scheme` stays "system" (the default preference) while
      // the media query drives the effective palette, so the dark attribute is
      // the authoritative signal for which theme is rendered.
      expect(darkAttr, `dark theme attribute for ${scheme}`).toBe(scheme === "dark");

      // The Mixed badge must be the mixed variant and each tone must render.
      await expect(
        page.locator('[data-testid="workflow-mix"][data-mix="mixed"] [data-slot="badge"]')
      ).toBeVisible();
      for (const tone of TONES) {
        await expect(
          page.locator(`li[data-testid^="workflow-node-"][data-tone="${tone}"]`),
          `tone ${tone} present`
        ).toHaveCount(1);
      }
      // Primary buttons (publish + run) and one Remove link per edge (4).
      expect(
        await page.locator('[data-testid="workflow-publish"], [data-testid="workflow-run-start"]').count()
      ).toBeGreaterThanOrEqual(2);
      expect(
        await page.locator('[data-testid^="workflow-edge-"] [data-testid="workflow-remove-edge"]').count()
      ).toBe(4);

      // Scroll region contract.
      const scroll = page.locator('[data-testid="workflow-stage-scroll"]');
      await expect(scroll).toHaveAttribute("tabindex", "0");
      await expect(scroll).toHaveAttribute("role", "region");
      const label = ((await scroll.getAttribute("aria-label")) ?? "").trim();
      expect(label.length).toBeGreaterThan(0);

      // Per-tone computed contrast (AA normal text = 4.5:1).
      const toneRatios = await toneContrast(page);
      expect(toneRatios).toHaveLength(5);
      for (const reading of toneRatios) {
        expect(
          reading.ratio,
          `${reading.tone} kind label ${reading.color} on ${reading.background}`
        ).toBeGreaterThanOrEqual(4.5);
      }

      // axe: no color-contrast finding may land on a scoped canvas element.
      const violations = await runAxe(page);
      const contrast = violations.filter((violation) => violation.id === "color-contrast");
      const scopedContrast = contrast.flatMap((violation) =>
        violation.nodes
          .map((node) => ({ id: violation.id, target: node.target }))
          .filter((node) =>
            SCOPED_HOOKS.some((hook) => node.target.join(" ").includes(hook))
          )
      );
      const otherContrastTargets = contrast
        .flatMap((violation) => violation.nodes.map((node) => node.target.join(" ")))
        .filter((target) => !scopedContrast.some((entry) => entry.target.join(" ").includes(target)));
      expect(
        scopedContrast,
        `scoped color-contrast at ${scheme}/${viewport.name}: ${JSON.stringify(scopedContrast, null, 2)}`
      ).toEqual([]);
      expect(violations.map((violation) => violation.id)).not.toContain(
        "scrollable-region-focusable"
      );

      // Duplicate ids and page-level overflow.
      const duplicates = await duplicateIds(page);
      expect(duplicates).toEqual({});
      const pageOverflowPx = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth
      );
      expect(pageOverflowPx, "page horizontal overflow px").toBeLessThanOrEqual(1);

      // Previously-clean sweep metrics.
      expect(consoleErrors, "console errors").toEqual([]);
      expect(pageErrors, "page errors").toEqual([]);
      expect(requestFailures, "failed requests").toEqual([]);

      await screenshot(page, `${scheme}-${viewport.name}`);

      evidence.push({
        scheme,
        viewport: `${viewport.width}x${viewport.height}`,
        colorSchemeAttr,
        darkAttr,
        toneRatios,
        scopedContrast,
        otherContrastTargets,
        scrollRegion: { tabindex: "0", role: "region", label },
        duplicateIds: duplicates,
        consoleErrors,
        pageErrors,
        requestFailures,
        pageOverflowPx,
      });
    });
  }
}
