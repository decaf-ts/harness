// SAA-4061: Studio Workflows spatial-canvas re-verification.
//
// Drives the built Angular client (`dist/client/browser`) against the REAL
// harness server (workflow controller + executor + SSE bridge). It verifies the
// five scoped targets: spatial canvas (absolute cards, ports, SVG bezier wires,
// legend) on both workflow routes; the live run/gate/cost state painted inline
// on the nodes; axe on desktop and 390x844; the focusable/named scroll region;
// duplicate-id cleanliness; and validate/save/publish/run/resume regressions.

import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_WORKFLOW_PORT ?? 3093}`;
const SCREENSHOT_DIR = resolve(process.cwd(), "workdocs/screenshots/SAA-4061");

const AXE_SCRIPT = (() => {
  const override = process.env["HARNESS_AXE_SCRIPT"];
  if (override) return override;
  const candidates = [
    join(process.cwd(), "..", "for-angular", "node_modules", "axe-core", "axe.min.js"),
    join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
})();

const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];

// The B6 data hooks and root class that identify the workflow canvas in an axe target.
const CANVAS_TARGET =
  /\[data-slot=|\[data-testid="(?:workflow-|studio-workflows-page)|dcf-harness-workflow-canvas|\[data-mix=|\[data-block-kind=/u;

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{ target: string[]; failureSummary?: string }>;
}

interface RunView {
  id: string;
  status: string;
  costByBlock?: Record<string, { totalCost: number; currency: string }>;
}

function documentFor(prompt: string) {
  return {
    nodes: [
      { id: "trigger-1", kind: "trigger", label: "Start" },
      {
        id: "llm-1",
        kind: "llm",
        label: "Answer",
        prompt,
        provider: "mock",
        model: "mock-model",
      },
      { id: "notify-1", kind: "notify", label: "Notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger-1", to: "llm-1" },
      { from: "llm-1", to: "notify-1" },
    ],
    entry: "trigger-1",
  };
}

/** A four-node chain: trigger → llm → human gate → notify. */
function canvasDocument() {
  return {
    nodes: [
      { id: "trigger-1", kind: "trigger", label: "On ticket" },
      {
        id: "llm-1",
        kind: "llm",
        label: "Classify",
        prompt: "Classify the support ticket.",
        provider: "mock",
        model: "mock-model",
      },
      { id: "human-1", kind: "human", label: "Approve", options: ["approve", "reject"] },
      { id: "notify-1", kind: "notify", label: "Escalate", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger-1", to: "llm-1" },
      { from: "llm-1", to: "human-1" },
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
  expect(
    response.ok(),
    `seed workflow "${name}" rejected with ${response.status()}`
  ).toBeTruthy();
  const body = (await response.json()) as { id?: string };
  expect(body.id).toBeTruthy();
  return body.id!;
}

async function openWorkflows(page: Page, path = "/studio/workflows"): Promise<void> {
  await page.addInitScript((base) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, API_BASE);
  await page.goto(path, { waitUntil: "domcontentloaded" });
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

async function runAxe(page: Page, selector?: string): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: AXE_SCRIPT });
  return page.evaluate(
    async ({ tags, scope }) => {
      const { axe } = window as unknown as {
        axe: {
          run: (
            context: Document | Element,
            options: { runOnly: { type: string; values: string[] } }
          ) => Promise<{ violations: AxeViolation[] }>;
        };
      };
      const context = scope ? document.querySelector(scope) ?? document : document;
      const result = await axe.run(context, {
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
    { tags: A11Y_TAGS, scope: selector }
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
    for (const [id, count] of seen) {
      if (count > 1) duplicates[id] = count;
    }
    return duplicates;
  });
}

async function startRun(page: Page, input = ""): Promise<void> {
  if (input) await page.locator('[data-testid="workflow-run-input"] input').fill(input);
  await page.locator('[data-testid="workflow-run-start"]').click();
}

function runDetail(page: Page) {
  return page.locator('[data-testid="workflow-run-detail"]');
}

const seeded: Record<string, string> = {};

test.beforeAll(async ({ request }) => {
  seeded.canvas = await seed(request, "Canvas Flow", canvasDocument());
  seeded.running = await seed(request, "Slow Flow", documentFor("__DELAY_12000__ slow"));
  seeded.completed = await seed(request, "Complete Flow", documentFor("complete this run"));
  seeded.failed = await seed(request, "Fail Flow", documentFor("__FAIL__ explode"));
  seeded.gate = await seed(
    request,
    "Gate Flow",
    {
      nodes: [
        { id: "trigger-1", kind: "trigger", label: "Start" },
        { id: "human-1", kind: "human", label: "Review", options: ["approve", "reject"] },
        { id: "notify-1", kind: "notify", label: "Notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger-1", to: "human-1" },
        { from: "human-1", to: "notify-1" },
      ],
      entry: "trigger-1",
    }
  );
});

test.describe("SAA-4061 spatial workflow canvas", () => {
  test("1. /studio/workflows renders absolutely-positioned cards, ports, SVG bezier wires and a legend", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, "Canvas Flow");

    const nodes = page.locator('li[data-testid^="workflow-node-"]');
    await expect(nodes).toHaveCount(4);

    // Every node is an absolutely-positioned card with an inline left/top.
    const geometry = await nodes.evaluateAll((elements) =>
      elements.map((element) => {
        const style = getComputedStyle(element);
        return {
          position: style.position,
          left: element.getAttribute("style") ?? "",
        };
      })
    );
    expect(geometry.every((entry) => entry.position === "absolute")).toBe(true);
    const lefts = await nodes.evaluateAll((elements) =>
      elements.map((element) => Math.round(element.getBoundingClientRect().left))
    );
    // A four-deep chain must occupy four distinct columns, not one stacked list.
    expect(new Set(lefts).size).toBe(4);

    // In/out ports: trigger, llm and human have out; llm, human and notify have in.
    await expect(page.locator('[data-slot="port-out"]')).toHaveCount(3);
    await expect(page.locator('[data-slot="port-in"]')).toHaveCount(3);

    // One SVG with a cubic-bezier path per edge, hidden from assistive tech.
    const svg = page.locator('[data-testid="workflow-stage-scroll"] svg');
    await expect(svg).toHaveCount(1);
    await expect(svg).toHaveAttribute("aria-hidden", "true");
    const wires = page.locator('[data-testid="workflow-stage-scroll"] svg path');
    await expect(wires).toHaveCount(3);
    const paths = await wires.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("d") ?? "")
    );
    for (const path of paths) {
      expect(path).toMatch(/^M .+ C .+/);
    }

    // Block-type legend with one swatch per tone.
    await expect(page.locator('[data-testid="workflow-stage-legend"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-stage-legend"] [data-slot="swatch"]')).toHaveCount(5);

    await screenshot(page, "workflow-canvas-desktop");
  });

  test("2. /studio/workflows/:workflowId deep-links and selects the requested workflow", async ({
    page,
  }) => {
    await openWorkflows(page, `/studio/workflows/${seeded.canvas}`);

    await expect(page.locator('li[data-testid^="workflow-node-"]')).toHaveCount(4);
    await expect(
      page.locator('[data-testid="workflow-name-input"] input').first()
    ).toHaveValue("Canvas Flow");
    await expect(
      page.locator('[data-testid^="workflow-chip-"][data-selected="true"]')
    ).toContainText("Canvas Flow");
    await expect(page.locator('[data-testid="workflow-stage-scroll"] svg')).toHaveCount(1);
    await screenshot(page, "workflow-canvas-deeplink");
  });

  test("3. axe desktop (1440x900) is clean; the scroll region is focusable, a named region, and ids are unique", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, "Canvas Flow");
    await expect(page.locator('li[data-testid^="workflow-node-"]')).toHaveCount(4);

    const scroll = page.locator('[data-testid="workflow-stage-scroll"]');
    await expect(scroll).toHaveAttribute("tabindex", "0");
    await expect(scroll).toHaveAttribute("role", "region");
    const label = await scroll.getAttribute("aria-label");
    expect((label ?? "").trim().length).toBeGreaterThan(0);

    // axe evaluates the page: no finding may target the workflow canvas itself,
    // and the canvas scroll region must never trip scrollable-region-focusable.
    // (Global shell landmark findings are proven pre-existing by test 3b.)
    const violations = await runAxe(page);
    const canvasNodes = violations.flatMap((violation) =>
      violation.nodes.filter((node) => CANVAS_TARGET.test(node.target.join(" ")))
    );
    expect(
      canvasNodes,
      `axe findings targeting the workflow canvas: ${JSON.stringify(canvasNodes, null, 2)}`
    ).toEqual([]);
    expect(violations.map((violation) => violation.id)).not.toContain(
      "scrollable-region-focusable"
    );

    const duplicates = await duplicateIds(page);
    expect(duplicates).toEqual({});
  });

  test("4. axe mobile (390x844) is clean and the scroll region stays focusable and named", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openWorkflows(page);
    await selectFlow(page, "Canvas Flow");
    await expect(page.locator('li[data-testid^="workflow-node-"]')).toHaveCount(4);

    const scroll = page.locator('[data-testid="workflow-stage-scroll"]');
    await expect(scroll).toHaveAttribute("tabindex", "0");
    await expect(scroll).toHaveAttribute("role", "region");
    expect(((await scroll.getAttribute("aria-label")) ?? "").trim().length).toBeGreaterThan(0);

    const violations = await runAxe(page);
    const canvasNodes = violations.flatMap((violation) =>
      violation.nodes.filter((node) => CANVAS_TARGET.test(node.target.join(" ")))
    );
    expect(
      canvasNodes,
      `axe findings targeting the workflow canvas at 390x844: ${JSON.stringify(canvasNodes, null, 2)}`
    ).toEqual([]);
    expect(violations.map((violation) => violation.id)).not.toContain(
      "scrollable-region-focusable"
    );

    expect(await duplicateIds(page)).toEqual({});
    await screenshot(page, "workflow-canvas-mobile");
  });

  test("3b. the document-level shell landmark findings are pre-existing, not from the canvas", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, "Canvas Flow");
    const onWorkflows = (await runAxe(page)).map((violation) => violation.id).sort();

    // A core (non-plugin) route uses the same shell chrome with no canvas.
    await page.goto("/chat", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("harness-shell")).toBeVisible();
    const onChat = (await runAxe(page)).map((violation) => violation.id).sort();

    // The duplicate-banner / non-top-level-banner shell findings are global:
    // they appear identically on the core chat route without any canvas.
    for (const id of ["landmark-no-duplicate-banner", "landmark-banner-is-top-level"]) {
      expect(onChat).toContain(id);
      expect(onWorkflows).toContain(id);
    }
    // And the canvas-specific scroll rule is never among them.
    expect(onWorkflows).not.toContain("scrollable-region-focusable");
    expect(onChat).not.toContain("scrollable-region-focusable");
  });

  test("5. a live run paints running/succeeded status pills on the canvas nodes", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, "Slow Flow");
    await startRun(page);

    await expect(runDetail(page)).toHaveAttribute("data-status", "running");
    await expect(
      page.locator('li[data-testid^="workflow-node-"][data-block-kind="trigger"] [data-slot="node-status"]')
    ).toHaveAttribute("data-status", "succeeded");
    await expect(
      page.locator('li[data-testid^="workflow-node-"][data-block-kind="llm"] [data-slot="node-status"]')
    ).toHaveAttribute("data-status", "running");
    await screenshot(page, "workflow-canvas-live-running");

    await page.locator('[data-testid="workflow-run-cancel"]').click();
    await expect(runDetail(page)).toHaveAttribute("data-status", "cancelled");
  });

  test("6. a human gate holds its node with a gate pill and clears it on resume", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, "Gate Flow");
    await startRun(page);

    const humanNode = page.locator('li[data-testid^="workflow-node-"][data-block-kind="human"]');
    await expect(humanNode).toHaveAttribute("data-state", "held");
    const gatePill = humanNode.locator('[data-slot="node-gate"]');
    await expect(gatePill).toBeVisible();
    expect((await gatePill.textContent())?.trim().length).toBeGreaterThan(0);
    await screenshot(page, "workflow-canvas-gate-held");

    await page.locator('[data-testid="workflow-run-resume-approve"]').click();
    await expect(runDetail(page)).toHaveAttribute("data-status", "succeeded");
    await expect(humanNode.locator('[data-slot="node-gate"]')).toHaveCount(0);
    await expect(humanNode).not.toHaveAttribute("data-state", "held");
    await expect(humanNode.locator('[data-slot="node-status"]')).toHaveAttribute(
      "data-status",
      "succeeded"
    );
  });

  test("7. a failing block paints a failed status pill", async ({ page }) => {
    await openWorkflows(page);
    await selectFlow(page, "Fail Flow");
    await startRun(page);

    await expect(runDetail(page)).toHaveAttribute("data-status", "failed");
    await expect(
      page.locator('li[data-testid^="workflow-node-"][data-block-kind="llm"] [data-slot="node-status"]')
    ).toHaveAttribute("data-status", "failed");
    await screenshot(page, "workflow-canvas-failed");
  });

  test("8. per-block cost renders on the node when the run records it", async ({
    page,
    request,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, "Complete Flow");
    await startRun(page, "priced-run");

    await expect(runDetail(page)).toHaveAttribute("data-status", "succeeded");
    const runId = (await page.locator('[data-testid="workflow-run-id"]').textContent())?.trim();
    expect(runId).toBeTruthy();

    const response = await request.get(`${API_BASE}/workflows/runs/${runId}`);
    expect(response.ok()).toBeTruthy();
    const run = (await response.json()) as RunView;
    const recorded = run.costByBlock?.["llm-1"];

    const llmIo = page.locator('li[data-testid^="workflow-node-"][data-block-kind="llm"] [data-slot="node-io"]');
    if (recorded) {
      // The run recorded a priced block, so the node paints `totalCost currency`.
      await expect(llmIo).toContainText(String(recorded.totalCost));
      await expect(llmIo).toContainText(recorded.currency);
      await screenshot(page, "workflow-canvas-cost");
    } else {
      // No recorded cost for the block: the node must not fabricate one.
      await expect(llmIo).not.toContainText("USD");
    }
  });

  test("9. validate, save and publish still work from the canvas header", async ({ page }) => {
    await openWorkflows(page);
    await selectFlow(page, "Canvas Flow");

    await page.locator('[data-testid="workflow-validate"]').click();
    await expect(page.locator('[data-testid="workflow-validation"]')).toHaveAttribute(
      "data-valid",
      "true"
    );

    await page.locator('[data-testid="workflow-publish"]').click();
    await expect(page.locator('[data-testid="workflow-status"]')).toContainText("Published v");

    await page.locator('[data-testid="workflow-new"]').click();
    await page
      .locator('[data-testid="workflow-name-input"] input')
      .first()
      .fill("Fresh flow");
    await page.locator('[data-testid="workflow-save"]').click();
    await expect(page.locator('[data-testid="workflow-status"]')).toContainText("Saved");
  });
});


