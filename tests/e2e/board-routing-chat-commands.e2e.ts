// SAA-3699 — Playwright journey for P9-S (SAA-3629) against the REAL harness.
//
// Drives the built Angular client through the board routing drawer and the chat
// slash palette:
//   - open a board task and assign it to a real agent profile (Run with agent)
//   - assign it to a real workflow (Run workflow)
//   - click `Chat about this task` and land on the linked session
//   - type `/` in the composer and see `dummy.echo` with its `dummy` plugin owner
//   - invoke it and see the dispatch result rendered above the composer
//   - verify a command owned by a disabled plugin (`terminal.hidden`) is absent
//
// The API is the real Nest server booted by
// `playwright.board-routing-chat-commands.config.ts`; the static host only serves
// `dist/client/browser` and the client is pointed at the API via
// `HARNESS_API_BASE_URL`.
import { existsSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_ROUTING_PORT ?? 3195}`;
const TASK_TITLE = "SAA-3699 board routing e2e";
const CRITICAL_TASK_TITLE = "SAA-3731 critical routing e2e";
const FAILURE_TASK_TITLE = "SAA-3731 route-error e2e";

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

async function pickOption(host: Locator, label: string): Promise<void> {
  await host.locator('[role="combobox"]').click();
  const option = host.locator('[role="option"]', { hasText: label });
  await expect(option).toHaveCount(1);
  await option.click();
}

test.describe("board routing + chat slash palette (P9-S)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((base) => {
      (globalThis as unknown as Record<string, unknown>)[
        "HARNESS_API_BASE_URL"
      ] = base;
    }, API_BASE);
  });

  test("assigns an agent, runs a workflow, opens the task conversation, and dispatches dummy.echo", async ({
    page,
  }) => {
    await openApp(page, "/board");

    await expect(page.locator('[data-testid="board-page"]')).toBeVisible();
    const card = page
      .locator('[data-testid^="board-card-"]', { hasText: TASK_TITLE })
      .first();
    await expect(card).toBeVisible();
    await card.click();

    const drawer = page.locator('[data-testid="board-drawer"]');
    await expect(drawer).toBeVisible();

    // 1. Run with agent.
    const agentSelect = page.locator(
      '[data-testid="board-drawer-agent-select"]'
    );
    const runAgent = page.locator('[data-testid="board-route-agent"] button');
    await expect(runAgent).toBeDisabled();
    await pickOption(agentSelect, "Routing Reviewer");
    await expect(runAgent).toBeEnabled();
    await runAgent.click();
    await expect(
      page.locator('[data-testid="board-route-status"]')
    ).toContainText("Routing Reviewer");
    await expect(
      page.locator('[data-testid="board-drawer-route-kind"]')
    ).toHaveText(/agent/i);
    await expect(
      page.locator('[data-testid="board-drawer-assignee"]')
    ).toContainText("Routing Reviewer");

    // 2. Run workflow.
    const workflowSelect = page.locator(
      '[data-testid="board-drawer-workflow-select"]'
    );
    const runWorkflow = page.locator('[data-testid="board-route-workflow"] button');
    await expect(runWorkflow).toBeDisabled();
    await pickOption(workflowSelect, "Routing Notify");
    await expect(runWorkflow).toBeEnabled();
    await runWorkflow.click();
    await expect(
      page.locator('[data-testid="board-route-status"]')
    ).toContainText("Routing Notify");

    // 3. Chat about this task -> navigates to the linked session.
    await page.locator('[data-testid="board-route-chat"]').click();
    await page.waitForURL(/\/chat\/[^/?#]+$/, { timeout: 30_000 });
    const sessionId = new URL(page.url()).pathname
      .split("/")
      .filter(Boolean)
      .pop();
    expect(sessionId).toBeTruthy();
    const composer = page.locator(".dcfh-composer-shell textarea");
    await expect(composer).toBeVisible();

    // 4. Slash palette lists dummy.echo with its plugin owner.
    await composer.fill("/");
    const palette = page.locator('[data-testid="chat-slash-palette"]');
    await expect(palette).toBeVisible();

    const echoOption = page.locator(
      '[data-testid="chat-slash-command-dummy.echo"]'
    );
    await expect(echoOption).toBeVisible();
    await expect(echoOption).toContainText("/dummy.echo");
    await expect(echoOption).toContainText(
      "Echo the trailing arguments back from the dummy plugin."
    );
    await expect(echoOption.locator("[data-slot='plugin']")).toHaveText(
      "dummy"
    );

    // A command owned by the disabled terminal plugin must not be listed.
    await expect(
      page.locator('[data-testid="chat-slash-command-terminal.hidden"]')
    ).toHaveCount(0);

    // 5. Invoke the command and see the real dispatch result.
    await echoOption.click();
    const result = page.locator(
      '[data-testid="chat-command-result-dummy.echo"]'
    );
    await expect(result).toBeVisible();
    await expect(result).toContainText('"plugin": "dummy"');
    await expect(
      page.locator('[data-testid="chat-command-error"]')
    ).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------
// SAA-3721 regression coverage for the SAA-3709 repair.
//
//   1. The palette is driven with real `page.keyboard` events against the real
//      composer DOM: ArrowDown/ArrowUp move `aria-selected`, Escape closes it,
//      and Enter dispatches the highlighted command. Nothing calls `.click()` to
//      run the command, so the dead Angular `(keydown.capture)` binding this
//      ticket replaced makes the test fail.
//   2. axe 95-100 is asserted, scoped to the drawer, the slash palette, and the
//      command-result cards in both light and dark themes. Any result below 100
//      names its score and failing rule.
// ---------------------------------------------------------------------------

/** Resolve the axe-core bundle: env override, then the sibling for-angular install. */
function resolveAxeScript(): string {
  const override = process.env["HARNESS_AXE_SCRIPT"];
  if (override) return override;
  const candidates = [
    join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
    join(
      process.cwd(),
      "..",
      "for-angular",
      "node_modules",
      "axe-core",
      "axe.min.js"
    ),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
}

const AXE_SCRIPT = resolveAxeScript();

const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

type ColorScheme = "light" | "dark";

interface AxeNodeSummary {
  target: string[];
  html: string;
  failureSummary?: string;
}

interface AxeViolationSummary {
  id: string;
  impact?: string | null;
  help: string;
  nodes: AxeNodeSummary[];
}

interface AxeIncompleteSummary {
  id: string;
  nodes: string[];
}

interface ScopedAxeRun {
  violations: AxeViolationSummary[];
  passes: string[];
  incomplete: string[];
  incompleteNodes: AxeIncompleteSummary[];
  inapplicable: string[];
}

async function ensureAxe(page: Page): Promise<void> {
  const present = await page.evaluate(
    () => typeof (window as unknown as { axe?: unknown }).axe !== "undefined"
  );
  if (!present) await page.addScriptTag({ path: AXE_SCRIPT });
}

/** Run axe against one scoped element and return rule-level summaries. */
async function runScopedAxe(
  page: Page,
  selector: string
): Promise<ScopedAxeRun> {
  await ensureAxe(page);
  return page.evaluate(
    async ({ selector, tags }) => {
      const scoped = window as unknown as {
        axe: {
          run: (
            context: Element,
            options: { runOnly: { type: string; values: string[] } }
          ) => Promise<{
            violations: AxeViolationSummary[];
            passes: Array<{ id: string }>;
            incomplete: Array<{
              id: string;
              nodes: Array<{ target: string[] }>;
            }>;
            inapplicable: Array<{ id: string }>;
          }>;
        };
      };
      const target = document.querySelector(selector);
      if (!target) throw new Error(`axe target not found: ${selector}`);
      const result = await scoped.axe.run(target, {
        runOnly: { type: "tag", values: tags },
      });
      return {
        violations: result.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact ?? null,
          help: violation.help,
          nodes: violation.nodes.map((node) => ({
            target: node.target,
            html: node.html,
            failureSummary: node.failureSummary,
          })),
        })),
        passes: result.passes.map((rule) => rule.id),
        incomplete: result.incomplete.map((rule) => rule.id),
        incompleteNodes: result.incomplete.map((rule) => ({
          id: rule.id,
          nodes: rule.nodes.map((node) => node.target.join(" ")),
        })),
        inapplicable: result.inapplicable.map((rule) => rule.id),
      };
    },
    { selector, tags: A11Y_TAGS }
  );
}

/**
 * Rule-level pass rate over the rules axe could decide (passes + violations).
 * 100% means every applicable rule passed; sub-100 names the failing rules.
 */
function scoreA11y(run: ScopedAxeRun): number {
  const failing = run.violations.map((violation) => violation.id);
  const applicable = [...run.passes, ...failing];
  if (applicable.length === 0) return 0;
  return Math.round((100 * run.passes.length) / applicable.length);
}

function expectA11yAtLeast95(
  run: ScopedAxeRun,
  label: string,
  scheme: ColorScheme
): void {
  const score = scoreA11y(run);
  const failing = run.violations.map(
    (violation) =>
      `${violation.id} [${violation.impact ?? "n/a"}]: ${violation.help} :: ` +
      violation.nodes.map((node) => node.target.join(" ")).join(", ")
  );
  const summary =
    `A11Y ${label} (${scheme}) score=${score}%` +
    (failing.length ? `; failing: ${failing.join(" | ")}` : "");
  console.log(summary);

  expect(score, summary).toBeGreaterThanOrEqual(95);

  // Report (with the exact element) any node axe could not decide, so a 100%
  // score is never mistaken for "every node was measured".
  const contrastIncomplete = run.incompleteNodes.find(
    (rule) => rule.id === "color-contrast"
  );
  if (contrastIncomplete) {
    console.log(
      `A11Y ${label} (${scheme}) color-contrast incomplete on: ` +
        contrastIncomplete.nodes.join(" | ")
    );
  }
}

/** Cycle the shell theme control until the requested scheme is applied. */
async function setColorScheme(page: Page, scheme: ColorScheme): Promise<void> {
  const body = page.locator("body");
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if ((await body.getAttribute("data-harness-color-scheme")) === scheme)
      return;
    await page.locator('[data-testid="theme-toggle"]').click();
  }
  await expect(body).toHaveAttribute("data-harness-color-scheme", scheme);
}

interface ContrastMeasurement {
  ratio: number;
  foreground: string;
  background: string;
  backgroundFrom: string;
}

/**
 * Resolve a computed CSS colour to 8-bit sRGB through a canvas, which also
 * normalises the `color(srgb …)` / `color-mix()` serialisations axe-core cannot
 * parse (the reason its `color-contrast` rule reports these nodes as
 * `incomplete`). Returns null for fully transparent colours.
 */
async function measureContrast(
  page: Page,
  selector: string
): Promise<ContrastMeasurement> {
  return page.evaluate((targetSelector) => {
    const element = document.querySelector(targetSelector);
    if (!element)
      throw new Error(`contrast target not found: ${targetSelector}`);

    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2d canvas unavailable");

    const sample = (
      value: string
    ): { r: number; g: number; b: number; a: number } | null => {
      context.clearRect(0, 0, 1, 1);
      // Sentinel so an invalid value that leaves fillStyle unchanged is caught.
      context.fillStyle = "rgba(1, 2, 3, 0.5)";
      context.fillStyle = value;
      if (context.fillStyle === "rgba(1, 2, 3, 0.5)") return null;
      context.fillRect(0, 0, 1, 1);
      const data = context.getImageData(0, 0, 1, 1).data;
      return { r: data[0], g: data[1], b: data[2], a: data[3] / 255 };
    };

    const luminance = (color: { r: number; g: number; b: number }): number => {
      const channel = (value: number): number => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return (
        0.2126 * channel(color.r) +
        0.7152 * channel(color.g) +
        0.0722 * channel(color.b)
      );
    };

    const foregroundValue = getComputedStyle(element).color;
    const foreground = sample(foregroundValue);
    if (!foreground) {
      throw new Error(`unparseable foreground colour "${foregroundValue}"`);
    }

    // Walk up collecting painted backgrounds. Theme washes are often
    // translucent (e.g. an 8% dark hover), so composite them from the nearest
    // opaque ancestor before measuring; using the raw RGB of a translucent
    // layer reports a wildly wrong ratio.
    const chain: Array<{
      r: number;
      g: number;
      b: number;
      a: number;
      from: string;
    }> = [];
    let cursor: Element | null = element;
    let opaqueBase: { r: number; g: number; b: number; a: number } | null =
      null;
    while (cursor) {
      const resolved = sample(getComputedStyle(cursor).backgroundColor);
      if (resolved && resolved.a > 0) {
        chain.push({
          ...resolved,
          from: cursor.className?.toString() || cursor.tagName.toLowerCase(),
        });
        if (resolved.a >= 1) {
          opaqueBase = resolved;
          break;
        }
      }
      cursor = cursor.parentElement;
    }
    if (!opaqueBase) {
      // Fall back to the document canvas if nothing painted an opaque layer.
      const bodyColor = sample(getComputedStyle(document.body).backgroundColor);
      if (bodyColor && bodyColor.a >= 1) opaqueBase = bodyColor;
    }
    if (!opaqueBase) {
      throw new Error(`no painted background found for ${targetSelector}`);
    }

    let background = { ...opaqueBase };
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      const layer = chain[index];
      if (layer.a >= 1) {
        background = { r: layer.r, g: layer.g, b: layer.b, a: 1 };
        continue;
      }
      const outAlpha = layer.a + background.a * (1 - layer.a);
      const blend = (top: number, bottom: number): number =>
        (top * layer.a + bottom * background.a * (1 - layer.a)) / outAlpha;
      background = {
        r: blend(layer.r, background.r),
        g: blend(layer.g, background.g),
        b: blend(layer.b, background.b),
        a: outAlpha,
      };
    }
    const backgroundFrom = chain[0]?.from ?? "body";

    const lighter = Math.max(luminance(foreground), luminance(background));
    const darker = Math.min(luminance(foreground), luminance(background));
    return {
      ratio: (lighter + 0.05) / (darker + 0.05),
      foreground: foregroundValue,
      background: `${background.r},${background.g},${background.b}`,
      backgroundFrom,
    };
  }, selector);
}

async function expectContrast(
  page: Page,
  selector: string,
  label: string,
  scheme: ColorScheme
): Promise<void> {
  const measured = await measureContrast(page, selector);
  console.log(
    `CONTRAST ${label} (${scheme}) = ${measured.ratio.toFixed(2)}:1 ` +
      `[fg ${measured.foreground} on bg ${measured.background} from ${measured.backgroundFrom}]`
  );
  expect(
    measured.ratio,
    `${label} (${scheme}) contrast ${measured.ratio.toFixed(2)}:1 is below 4.5:1`
  ).toBeGreaterThanOrEqual(4.5);
}

async function openBoardDrawer(page: Page): Promise<Locator> {
  await openApp(page, "/board");
  await expect(page.locator('[data-testid="board-page"]')).toBeVisible();
  const card = page
    .locator('[data-testid^="board-card-"]', { hasText: TASK_TITLE })
    .first();
  await expect(card).toBeVisible();
  await card.click();
  const drawer = page.locator('[data-testid="board-drawer"]');
  await expect(drawer).toBeVisible();
  return drawer;
}

/**
 * Open the board and the drawer of the first card with the given title.
 * Returns the drawer plus the card's `data-task-id` (used to scope a route stub).
 */
async function openBoardDrawerFor(
  page: Page,
  title: string
): Promise<{ drawer: Locator; taskId: string }> {
  await openApp(page, "/board");
  await expect(page.locator('[data-testid="board-page"]')).toBeVisible();
  const card = page.locator('[data-testid^="board-card-"]', { hasText: title }).first();
  await expect(card).toBeVisible();
  const taskId = (await card.getAttribute("data-task-id")) ?? "";
  await card.click();
  const drawer = page.locator('[data-testid="board-drawer"]');
  await expect(drawer).toBeVisible();
  return { drawer, taskId };
}

/**
 * The four repaired drawer selectors (SAA-3730). axe reports their `color-mix()`
 * surfaces as `incomplete`, so the direct `expectContrast` measurement is
 * authoritative; this guard only proves axe did not also flag them as a
 * `color-contrast` violation.
 */
const REPAIRED_DRAWER_HOOKS = [
  "board-drawer-route-kind",
  "data-route",
  "board-route-status",
  "data-priority",
  "board-route-error",
] as const;

function expectNoRepairedContrastViolation(
  run: ScopedAxeRun,
  label: string,
  scheme: ColorScheme
): void {
  const targets = run.violations
    .filter((violation) => violation.id === "color-contrast")
    .flatMap((violation) =>
      violation.nodes.map((node) => node.target.join(" "))
    );
  const hits = targets.filter((target) =>
    REPAIRED_DRAWER_HOOKS.some((hook) => target.includes(hook))
  );
  expect(
    hits,
    `A11Y ${label} (${scheme}) color-contrast violation on repaired selectors: ${hits.join(" | ")}`
  ).toHaveLength(0);
}

async function openChatPalette(
  page: Page,
  query: string
): Promise<{ composer: Locator; palette: Locator }> {
  await openApp(page, "/chat");
  const composer = page.locator(".dcfh-composer-shell textarea");
  await expect(composer).toBeVisible();
  await composer.focus();
  await page.keyboard.type(query);
  const palette = page.locator('[data-testid="chat-slash-palette"]');
  await expect(palette).toBeVisible();
  return { composer, palette };
}

test.describe("chat slash palette real keyboard (SAA-3721)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((base) => {
      (globalThis as unknown as Record<string, unknown>)[
        "HARNESS_API_BASE_URL"
      ] = base;
    }, API_BASE);
  });

  test("moves with arrows, closes on Escape, and dispatches dummy.echo with Enter", async ({
    page,
  }) => {
    const { composer, palette } = await openChatPalette(page, "/");

    // Wait for the async plugin-command catalog (`GET /commands`) to settle
    // before driving selection. A late catalog swap re-seeds the palette's
    // active index to the first option and would otherwise swallow the first
    // ArrowDown, making this keyboard test race the catalog fetch.
    await expect(
      page.locator('[data-testid="chat-slash-command-dummy.echo"]')
    ).toBeVisible();

    // The focused composer textarea must show a visible focus ring.
    const ring = await composer.evaluate((element) => {
      const style = getComputedStyle(element);
      const form = element.closest(".dcf-chat-composer");
      const formStyle = form ? getComputedStyle(form) : null;
      const visible = (
        outlineStyle: string,
        outlineWidth: string,
        outlineColor: string,
        boxShadow: string
      ): boolean => {
        const hasOutline =
          outlineStyle !== "none" &&
          Number.parseFloat(outlineWidth) > 0 &&
          outlineColor !== "transparent" &&
          outlineColor !== "rgba(0, 0, 0, 0)";
        const hasShadow =
          boxShadow !== "" &&
          boxShadow !== "none" &&
          !/^rgba?\(0, 0, 0, 0\)/.test(boxShadow);
        return hasOutline || hasShadow;
      };
      return {
        focusVisible: element.matches(":focus-visible"),
        ring:
          visible(
            style.outlineStyle,
            style.outlineWidth,
            style.outlineColor,
            style.boxShadow
          ) ||
          (formStyle
            ? visible(
                formStyle.outlineStyle,
                formStyle.outlineWidth,
                formStyle.outlineColor,
                formStyle.boxShadow
              )
            : false),
        outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        boxShadow: style.boxShadow,
        formBoxShadow: formStyle?.boxShadow ?? "none",
      };
    });
    expect(
      ring.focusVisible,
      `composer not :focus-visible: ${JSON.stringify(ring)}`
    ).toBe(true);
    expect(ring.ring, `no visible focus ring: ${JSON.stringify(ring)}`).toBe(
      true
    );

    const activeOption = palette.locator(
      '[role="option"][aria-selected="true"]'
    );
    await expect(activeOption).toHaveCount(1);
    const first = await activeOption.getAttribute("data-command");

    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () =>
        palette
          .locator('[role="option"][aria-selected="true"]')
          .getAttribute("data-command")
      )
      .not.toBe(first);

    await page.keyboard.press("ArrowUp");
    await expect
      .poll(async () =>
        palette
          .locator('[role="option"][aria-selected="true"]')
          .getAttribute("data-command")
      )
      .toBe(first);

    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);

    // Re-open filtered to dummy.echo and dispatch with Enter only.
    await composer.focus();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("/dummy");
    await expect(palette).toBeVisible();
    const echoOption = page.locator(
      '[data-testid="chat-slash-command-dummy.echo"]'
    );
    await expect(echoOption).toBeVisible();
    await expect(echoOption.locator("button")).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Enter");
    await expect(
      page.locator('[data-testid="chat-command-results"]')
    ).toBeVisible();
    const result = page.locator(
      '[data-testid="chat-command-result-dummy.echo"]'
    );
    await expect(result).toBeVisible();
    await expect(result).toContainText('"plugin": "dummy"');
    await expect(
      page.locator('[data-testid="chat-command-error"]')
    ).toHaveCount(0);
  });
});

test.describe("a11y 95-100 for the SAA-3709 surfaces (SAA-3721)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((base) => {
      (globalThis as unknown as Record<string, unknown>)[
        "HARNESS_API_BASE_URL"
      ] = base;
    }, API_BASE);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`board drawer, slash palette, and command results (${scheme})`, async ({
      page,
    }) => {
      const drawer = await openBoardDrawer(page);
      // The seeded high-priority task exercises the repaired priority text and
      // the avatar fill; both live inside the scoped drawer.
      await expect(drawer.locator('[data-priority="high"]')).toBeVisible();
      await expect(drawer.locator('[data-slot="avatar"]')).toBeVisible();
      await setColorScheme(page, scheme);
      expectA11yAtLeast95(
        await runScopedAxe(page, '[data-testid="board-drawer"]'),
        "board-drawer",
        scheme
      );
      // axe reports color-contrast `incomplete` for these color-mix() token
      // surfaces, so assert the measured WCAG AA ratio directly.
      await expectContrast(
        page,
        '[data-testid="board-drawer"] [data-priority="high"]',
        "drawer high-priority label",
        scheme
      );
      await expectContrast(
        page,
        '[data-testid="board-drawer-assignee"] [data-slot="avatar"]',
        "drawer avatar",
        scheme
      );

      const { palette } = await openChatPalette(page, "/dummy");
      await expect(palette).toBeVisible();
      // Navigation reloads the SPA but the chosen theme is persisted.
      await expect(page.locator("body")).toHaveAttribute(
        "data-harness-color-scheme",
        scheme
      );
      expectA11yAtLeast95(
        await runScopedAxe(page, '[data-testid="chat-slash-palette"]'),
        "chat-slash-palette",
        scheme
      );
      await expectContrast(
        page,
        "[data-slot='description']",
        "palette command description",
        scheme
      );
      await expectContrast(
        page,
        "[data-slot='plugin']",
        "palette plugin badge",
        scheme
      );

      await page.keyboard.press("Enter");
      const results = page.locator('[data-testid="chat-command-results"]');
      await expect(results).toBeVisible();
      expectA11yAtLeast95(
        await runScopedAxe(page, '[data-testid="chat-command-results"]'),
        "chat-command-results",
        scheme
      );
      await expectContrast(
        page,
        ".harness-chat-page__command-result-meta",
        "result card meta",
        scheme
      );
      await expectContrast(
        page,
        ".harness-chat-page__command-result-body",
        "result card body",
        scheme
      );
    });
  }
});

// ---------------------------------------------------------------------------
// SAA-3731 regression coverage for the SAA-3730 drawer repair.
//
// The SAA-3721 block above only inspected the *unassigned* drawer. This block
// drives the drawer through every routed state and the route-error state, in
// both themes, and asserts:
//   - scoped axe >= 95 on the agent-routed, workflow-routed, and route-error
//     drawer states;
//   - direct WCAG AA contrast (>= 4.5:1) for the four repaired selectors:
//     `[data-testid="board-drawer-route-kind"]` (agent, workflow, chat variants),
//     `[data-testid="board-route-status"]`,
//     `[data-testid="board-drawer"] [data-priority="critical"]`, and
//     `[data-testid="board-route-error"]`;
//   - none of those four selectors appear in an axe `color-contrast` violation
//     node (axe reports their `color-mix()` surfaces as `incomplete`, so the
//     direct measurement is authoritative).
// ---------------------------------------------------------------------------

test.describe("a11y routed and route-error drawer states (SAA-3731)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((base) => {
      (globalThis as unknown as Record<string, unknown>)[
        "HARNESS_API_BASE_URL"
      ] = base;
    }, API_BASE);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`routed agent/workflow/chat + route-error drawer (${scheme})`, async ({
      page,
    }) => {
      const { drawer } = await openBoardDrawerFor(page, CRITICAL_TASK_TITLE);
      await setColorScheme(page, scheme);
      await expect(
        drawer.locator('[data-priority="critical"]')
      ).toBeVisible();

      // 1. Run with agent -> agent route chip + route status.
      const agentSelect = drawer.locator(
        '[data-testid="board-drawer-agent-select"]'
      );
      const runAgent = drawer.locator('[data-testid="board-route-agent"] button');
      await expect(runAgent).toBeDisabled();
      await pickOption(agentSelect, "Routing Reviewer");
      await expect(runAgent).toBeEnabled();
      await runAgent.click();
      await expect(
        page.locator('[data-testid="board-route-status"]')
      ).toContainText("Routing Reviewer");
      const agentChip = page.locator(
        '[data-testid="board-drawer-route-kind"][data-route="agent"]'
      );
      await expect(agentChip).toBeVisible();

      const agentRun = await runScopedAxe(page, '[data-testid="board-drawer"]');
      expectA11yAtLeast95(agentRun, "board-drawer routed agent", scheme);
      expectNoRepairedContrastViolation(
        agentRun,
        "board-drawer routed agent",
        scheme
      );
      await expectContrast(
        page,
        '[data-testid="board-drawer-route-kind"][data-route="agent"]',
        "route chip agent",
        scheme
      );
      await expectContrast(
        page,
        '[data-testid="board-route-status"]',
        "route status",
        scheme
      );
      await expectContrast(
        page,
        '[data-testid="board-drawer"] [data-priority="critical"]',
        "critical priority",
        scheme
      );

      // 2. Run workflow -> workflow route chip + route status.
      const workflowSelect = page.locator(
        '[data-testid="board-drawer-workflow-select"]'
      );
      const runWorkflow = page.locator('[data-testid="board-route-workflow"] button');
      await expect(runWorkflow).toBeDisabled();
      await pickOption(workflowSelect, "Routing Notify");
      await expect(runWorkflow).toBeEnabled();
      await runWorkflow.click();
      await expect(
        page.locator('[data-testid="board-route-status"]')
      ).toContainText("Routing Notify");
      const workflowChip = page.locator(
        '[data-testid="board-drawer-route-kind"][data-route="workflow"]'
      );
      await expect(workflowChip).toBeVisible();

      const workflowRun = await runScopedAxe(
        page,
        '[data-testid="board-drawer"]'
      );
      expectA11yAtLeast95(workflowRun, "board-drawer routed workflow", scheme);
      expectNoRepairedContrastViolation(
        workflowRun,
        "board-drawer routed workflow",
        scheme
      );
      await expectContrast(
        page,
        '[data-testid="board-drawer-route-kind"][data-route="workflow"]',
        "route chip workflow",
        scheme
      );
      await expectContrast(
        page,
        '[data-testid="board-route-status"]',
        "route status",
        scheme
      );

      // 3. Route-error state: stub the failure task's route POST with the real
      //    422 body the server returns, then assert the error drawer.
      const { drawer: failureDrawer, taskId: failureTaskId } =
        await openBoardDrawerFor(page, FAILURE_TASK_TITLE);
      await expect(page.locator("body")).toHaveAttribute(
        "data-harness-color-scheme",
        scheme
      );
      expect(
        failureTaskId,
        "route-error task id missing on its board card"
      ).toBeTruthy();
      await page.route(`**/tasks/${failureTaskId}/route`, async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({
            status: 422,
            error: "Error",
            timestamp: "2026-12-11T00:00:00.000Z",
            path: `/tasks/${failureTaskId}/route`,
            method: "POST",
          }),
        });
      });
      await pickOption(
        failureDrawer.locator('[data-testid="board-drawer-agent-select"]'),
        "Routing Reviewer"
      );
      await failureDrawer.locator('[data-testid="board-route-agent"] button').click();
      const routeError = page.locator('[data-testid="board-route-error"]');
      await expect(routeError).toBeVisible();
      await expect(routeError).toContainText("could not be processed");

      const errorRun = await runScopedAxe(page, '[data-testid="board-drawer"]');
      expectA11yAtLeast95(errorRun, "board-drawer route-error", scheme);
      expectNoRepairedContrastViolation(
        errorRun,
        "board-drawer route-error",
        scheme
      );
      await expectContrast(
        page,
        '[data-testid="board-route-error"]',
        "route error",
        scheme
      );
      await page.unroute(`**/tasks/${failureTaskId}/route`);

      // 4. Chat route chip: routing the critical task to chat navigates to the
      //    new session, so return to the board and reopen the task.
      const { drawer: criticalDrawer } = await openBoardDrawerFor(
        page,
        CRITICAL_TASK_TITLE
      );
      await expect(page.locator("body")).toHaveAttribute(
        "data-harness-color-scheme",
        scheme
      );
      await criticalDrawer.locator('[data-testid="board-route-chat"]').click();
      await page.waitForURL(/\/chat\/[^/?#]+$/, { timeout: 30_000 });
      await openBoardDrawerFor(page, CRITICAL_TASK_TITLE);
      await expect(page.locator("body")).toHaveAttribute(
        "data-harness-color-scheme",
        scheme
      );
      const chatChip = page.locator(
        '[data-testid="board-drawer-route-kind"][data-route="chat"]'
      );
      await expect(chatChip).toBeVisible();
      await expectContrast(
        page,
        '[data-testid="board-drawer-route-kind"][data-route="chat"]',
        "route chip chat",
        scheme
      );
    });
  }
});
