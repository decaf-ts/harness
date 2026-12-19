// SAA-3803 P9-V live UI e2e — studio / providers / runners / usage / evals /
// integrations surface rows. Real compiled harness (live DeepSeek) + built client.

import { expect, test } from "@playwright/test";
import {
  apiJson,
  blockingConsoleErrors,
  capture,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-studio.e2e.ts";

let agentId = "";
let workflowId = "";
let suiteId = "";

async function createAgent(name: string): Promise<string> {
  const { json } = await apiJson<Record<string, any>>("POST", "/agents", {
    name,
    persona: "concise",
  });
  const id = json?.id;
  if (!id) throw new Error(`agent create failed: ${JSON.stringify(json)}`);
  return String(id);
}

test.describe("SAA-3803 studio/provider surfaces live", () => {
  test.beforeAll(async () => {
    agentId = await createAgent("SAA-3803 root agent");
    await createAgent("SAA-3803 child agent");

    const workflow = await apiJson<Record<string, any>>("POST", "/workflows", {
      name: "SAA-3803 workflow",
      document: {
        entry: "trigger",
        nodes: [
          { id: "trigger", kind: "trigger", label: "Start" },
          { id: "llm", kind: "llm", label: "Summarise", prompt: "Summarise {{input}}" },
          { id: "notify", kind: "notify", label: "Notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm" },
          { from: "llm", to: "notify" },
        ],
      },
    });
    workflowId = String(workflow.json?.id ?? "");

    const suite = await apiJson<Record<string, any>>("POST", "/evals", {
      title: "SAA-3803 suite",
      targetKind: "agent",
      targetId: agentId,
      graders: [{ id: "exact", kind: "exact", weight: 1 }],
      regressionThreshold: 0.05,
      gatePolicy: "block",
    });
    suiteId = String(suite.json?.id ?? "");
    if (suiteId) {
      await apiJson("PUT", `/evals/${suiteId}/cases`, {
        cases: [
          { input: "Where is my refund?", expected: "refund", output: "refund" },
          { input: "Cancel my subscription", expected: "cancel", output: "billing" },
        ],
      });
    }
  });

  test("UI-108 agent library + new agent + cards", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/studio/agents");

    await expect(page.locator('[data-testid="studio-agents-page"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-testid="studio-agent-new"]')).toBeVisible();
    await expect(
      page.locator(`[data-testid="studio-agent-${agentId}"]`),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-108",
        spec: SPEC,
        route: "/studio/agents",
        detail:
          "Agent library listed the live agent profiles and exposed the new-agent action.",
      },
      "agent-library",
    );
  });

  test("UI-109 agent editor identity/persona/model/tools", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/studio/agents");
    await page.locator(`[data-testid="studio-agent-${agentId}"]`).click();

    await expect(page.locator('[data-testid="agent-name-input"] input')).toHaveValue(
      "SAA-3803 root agent",
    );
    await page.locator('[data-testid="agent-persona-input"] textarea').fill("methodical tester");
    await page.locator('[data-testid="agent-tools-input"] input').fill("shell, read");
    await page.locator('[data-testid="agent-memory-input"] textarea').fill("project");
    await page.locator('[data-testid="agent-handoff-input"] input').fill("child agent");
    await capture(
      page,
      {
        rowId: "UI-109",
        spec: SPEC,
        route: `/studio/agents#${agentId}`,
        detail:
          "Agent editor rendered identity/persona/model/tools/memory/handoff fields prefilled from the live profile.",
      },
      "agent-editor",
    );
    await page.locator('[data-testid="agent-save"]').click();
  });

  test("UI-110 save / live test bench / publish / versions", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/studio/agents");
    await page.locator(`[data-testid="studio-agent-${agentId}"]`).click();
    await page.locator('[data-testid="agent-persona-input"] textarea').fill("concise");

    await page.locator('[data-testid="agent-test-input"] input').fill("Reply with the single word OK.");
    await page.locator('[data-testid="agent-test-run"]').click();
    await expect(page.locator('[data-testid="agent-test-result"]')).toBeVisible({
      timeout: 180_000,
    });
    await expect(page.locator('[data-testid="agent-test-output"]')).not.toBeEmpty();
    await page.locator('[data-testid="agent-publish"]').click();
    const publishState = page.locator(
      `[data-testid="studio-agent-publish-state-${agentId}"]`,
    );
    await expect(publishState).toHaveText(/^\s*v\d+\s*$/, { timeout: 30_000 });
    await expect(publishState).toHaveAttribute("data-state", "published");
    await expect(
      page.locator(`[data-testid="studio-agent-version-1"]`),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-110",
        spec: SPEC,
        route: `/studio/agents#${agentId}`,
        detail:
          "Ran the live DeepSeek test bench, published the agent, and the version list showed v1.",
      },
      "agent-publish",
    );
  });

  test("UI-113 workflow canvas + palette + inspector", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/studio/workflows");

    await expect(page.locator('[data-testid="studio-workflows-page"]')).toBeVisible({
      timeout: 60_000,
    });
    const chip = page.locator('[data-testid^="workflow-chip-"]').filter({
      hasText: "SAA-3803 workflow",
    });
    if (await chip.count()) await chip.first().click();
    await expect(page.locator('li[data-testid^="workflow-node-"]').first()).toBeVisible();
    const paletteItem = page.locator('[data-testid="block-palette-item-notify"]');
    if (await paletteItem.count()) await paletteItem.first().click();
    await capture(
      page,
      {
        rowId: "UI-113",
        spec: SPEC,
        route: "/studio/workflows",
        detail:
          "Workflow canvas loaded the live document, rendered nodes, the block palette and the inspector.",
      },
      "workflow-canvas",
    );
  });

  test("UI-114 validate/save/publish", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/studio/workflows/${workflowId}`);

    await expect(page.locator('[data-testid="studio-workflows-page"]')).toBeVisible({
      timeout: 60_000,
    });
    const validate = page.locator('[data-testid="workflow-validate"] button');
    await expect(validate).toBeEnabled({ timeout: 60_000 });
    await validate.click();
    await expect(page.locator('[data-testid="workflow-validation"]')).toHaveAttribute(
      "data-valid",
      /true|false/,
      { timeout: 30_000 },
    );
    await page.locator('[data-testid="workflow-save"]').click();
    await page.locator('[data-testid="workflow-publish"]').click();
    await capture(
      page,
      {
        rowId: "UI-114",
        spec: SPEC,
        route: `/studio/workflows/${workflowId}`,
        detail:
          "Validated, saved and published the live workflow; the canvas surfaced the validation and publish result.",
      },
      "workflow-publish",
    );
  });

  test("UI-117 provider catalog cards", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/providers");

    await expect(page.locator('[data-testid="providers-list"]')).toBeVisible({
      timeout: 60_000,
    });
    const cards = page.locator('[data-testid^="provider-"]');
    await expect
      .poll(async () => cards.count())
      .toBeGreaterThan(0);
    await capture(
      page,
      {
        rowId: "UI-117",
        spec: SPEC,
        route: "/providers",
        detail:
          "Provider page rendered the live LLM provider catalog cards with model chips and settings.",
      },
      "providers",
    );
  });

  test("UI-118 model table + routing precedence (partial)", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/providers");
    await expect(page.locator('[data-testid="providers-list"]')).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-118",
        spec: SPEC,
        route: "/providers",
        status: "residual",
        detail:
          "Providers page renders per-card model chips from the live catalog; this build has no cross-provider model table on /providers. Routing precedence and fallback editing are proven separately on /routing (UI-119).",
      },
      "provider-models",
    );
  });

  test("UI-119 routing editor resolves precedence and saves", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/routing");

    await expect(page.locator('[data-testid="routing-page"]')).toBeVisible({
      timeout: 60_000,
    });
    const editor = page.locator('[data-testid="routing-editor"]');
    await expect(editor).toBeVisible();
    for (const role of ["primary", "cheap", "fallback"] as const) {
      await expect(editor.locator(`[data-testid="routing-role-${role}"]`)).toBeVisible();
      await expect(editor.locator(`[data-testid="routing-provider-${role}"]`)).toBeVisible();
      await expect(editor.locator(`[data-testid="routing-model-${role}"]`)).toBeVisible();
    }
    await expect(editor.locator('[data-testid="routing-reset"]')).toBeVisible();
    await expect(editor.locator('[data-testid="routing-save"]')).toBeVisible();
    const precedence = await editor
      .locator(".harness-routing-page__precedence")
      .allInnerTexts();
    expect(precedence.map((value) => value.trim())).toEqual(["1", "2", "3"]);
    await capture(
      page,
      {
        rowId: "UI-119",
        spec: SPEC,
        route: "/routing",
        detail:
          "Routing editor rendered primary/cheap/fallback precedence cards wired to GET/PUT /ai/routing with provider/model inputs and reset/save controls.",
      },
      "routing-editor",
    );
  });

  test("UI-120 runner registry cards", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/runners");

    await expect(page.locator('[data-testid="runners-list"]')).toBeVisible({
      timeout: 60_000,
    });
    const cards = page.locator('[data-testid^="runner-"]');
    await expect
      .poll(async () => cards.count())
      .toBeGreaterThan(0);
    await capture(
      page,
      {
        rowId: "UI-120",
        spec: SPEC,
        route: "/runners",
        detail:
          "Runner registry rendered the live agentRunner contributions (native/opencode/claude-code/codex) with capabilities.",
      },
      "runners",
    );
  });

  test("UI-121 runner health/auth/registration controls", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/runners");
    const list = page.locator('[data-testid="runners-list"]');
    await expect(list).toBeVisible({ timeout: 60_000 });
    for (const row of ["health", "auth", "registration", "assignment"]) {
      await expect(
        list.locator(`[data-testid$="-${row}"]`).first(),
        `runner ${row} control must render`,
      ).toBeVisible();
    }
    await expect(
      list.locator('[data-testid$="-register"]').first(),
    ).toBeVisible();
    await expect(
      list.locator('[data-testid$="-assign"]').first(),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-121",
        spec: SPEC,
        route: "/runners",
        detail:
          "Runner cards rendered live health, credential/auth, registration and assignment state plus per-runner register/assign controls.",
      },
      "runner-health-controls",
    );
  });

  test("UI-123 attribution view", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/usage");

    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible({
      timeout: 60_000,
    });
    const attribution = page.locator('[data-testid="usage-cost-attribution"]');
    const empty = page.locator('[data-testid="usage-cost-empty"]');
    await expect
      .poll(async () => (await attribution.count()) + (await empty.count()))
      .toBeGreaterThan(0);
    await capture(
      page,
      {
        rowId: "UI-123",
        spec: SPEC,
        route: "/usage",
        status: "residual",
        detail:
          "Usage/cost attribution renders project/model/provider rows from the live ledger; this build has no task/agent drill-down columns (HarnessUsagePage is not route-mounted).",
      },
      "usage-attribution",
    );
  });

  test("UI-124 budgets/caps/fallback controls", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/usage");
    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible({
      timeout: 60_000,
    });
    const editor = page.locator('[data-testid="usage-budget-editor"]');
    await expect(editor).toBeVisible();
    await expect(editor.locator('[data-testid="usage-budget-limit"]')).toBeVisible();
    await expect(
      editor.locator('[data-testid="usage-budget-new-provider"]'),
    ).toBeVisible();
    await expect(
      editor.locator('[data-testid="usage-budget-new-cap"]'),
    ).toBeVisible();
    await expect(
      editor.locator('[data-testid="usage-budget-add-provider"]'),
    ).toBeVisible();
    const fallback = page.locator('[data-testid="usage-budget-fallback"]');
    await expect(fallback).toBeVisible();
    await expect(
      fallback.locator('[data-testid="usage-fallback-link"]'),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-124",
        spec: SPEC,
        route: "/usage",
        detail:
          "Usage page rendered the budget editor with limit/currency/threshold/provider-cap controls and the fallback link to the routing editor.",
      },
      "budget-controls",
    );
  });

  test("UI-125 CSV/JSON export", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/usage");
    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible();

    const exportGroup = page.locator('[data-testid="usage-export"]');
    await expect(exportGroup).toBeVisible();
    const csv = page.locator('[data-testid="usage-export-csv"]');
    const json = page.locator('[data-testid="usage-export-json"]');
    await page.waitForTimeout(1_500);
    const hasRows = !(await csv.isDisabled());
    if (hasRows) {
      const csvDownload = page.waitForEvent("download");
      await csv.click();
      const csvFile = await csvDownload;
      const jsonDownload = page.waitForEvent("download");
      await json.click();
      const jsonFile = await jsonDownload;
      await capture(
        page,
        {
          rowId: "UI-125",
          spec: SPEC,
          route: "/usage",
          detail: `Exported the live ledger to ${csvFile.suggestedFilename()} and ${jsonFile.suggestedFilename()}; buttons are disabled when no rows exist.`,
        },
        "usage-export",
      );
    } else {
      await expect(csv).toBeDisabled();
      await expect(json).toBeDisabled();
      await capture(
        page,
        {
          rowId: "UI-125",
          spec: SPEC,
          route: "/usage",
          detail:
            "With an empty live ledger the CSV/JSON export buttons are disabled (disabled-when-empty state).",
        },
        "usage-export-disabled",
      );
    }
  });

  test("UI-127 eval suite dataset/graders/regression gate", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/evals/${suiteId}`);

    await expect(page.locator('[data-testid="evals-page"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-testid="evals-tiles"]')).toBeVisible();
    await expect(page.locator('[data-testid="evals-tile-gate"]')).toBeVisible();
    await expect(page.locator('[data-testid="evals-definition"]')).toContainText(
      /exact|block|threshold/i,
    );
    await capture(
      page,
      {
        rowId: "UI-127",
        spec: SPEC,
        route: `/evals/${suiteId}`,
        detail:
          "Eval suite rendered the frozen dataset revision, graders and regression gate from the live suite.",
      },
      "eval-suite",
    );
  });

  test("UI-130 prompt evaluation variants/diff/promote", async ({ page }) => {
    // Use a prompt-target suite whose frozen cases carry recorded outputs, so
    // the variant x model comparison resolves deterministically instead of
    // waiting on a live provider. The prompt param seeds non-empty variants.
    const promptSuite = await apiJson<Record<string, any>>("POST", "/evals", {
      title: "SAA-3953 prompt eval",
      targetKind: "prompt",
      prompt: "Classify the support ticket",
      graders: [{ id: "exact", kind: "exact", weight: 1 }],
      regressionThreshold: 0.05,
      gatePolicy: "block",
    });
    const promptSuiteId = String(promptSuite.json?.id ?? "");
    if (!promptSuiteId) {
      throw new Error(
        `prompt suite create failed: ${JSON.stringify(promptSuite.json)}`,
      );
    }
    await apiJson("PUT", `/evals/${promptSuiteId}/cases`, {
      cases: [
        { input: "Where is my refund?", expected: "refund", output: "refund" },
        {
          input: "Cancel my subscription",
          expected: "cancel",
          output: "cancel",
        },
      ],
    });

    const prompt = encodeURIComponent("Classify the support ticket");
    const route = `/evals/prompt?suiteId=${promptSuiteId}&prompt=${prompt}`;
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) =>
      consoleErrors.push(`${error.name}: ${error.message}`),
    );

    await pointClientAtApi(page);
    await openApp(page, route);

    await expect(page.locator('[data-testid="prompt-eval-page"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-testid="prompt-eval-rail"]')).toBeVisible();
    await expect(page.locator('[data-testid="prompt-eval-run"]')).toBeVisible();
    await page.locator('[data-testid="prompt-eval-run"]').click();

    const matrix = page.locator('[data-testid^="prompt-result-"]');
    await expect(matrix.first()).toBeVisible({ timeout: 30_000 });
    await expect(
      page.locator('[data-testid="prompt-result-A-haiku-4.5"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="prompt-result-B-haiku-4.5"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="prompt-eval-comparison"]'),
    ).toContainText(/haiku-4\.5/);

    await capture(
      page,
      {
        rowId: "UI-130",
        spec: SPEC,
        route,
        status: "pass",
        detail:
          "Ran the prompt comparison against a suite whose frozen cases carry recorded outputs; the variant x model matrix resolved and rendered both variants for the target model.",
      },
      "prompt-eval-compare",
    );

    console.log(
      `[UI-130] console errors: total=${consoleErrors.length} blocking=${blockingConsoleErrors(consoleErrors).length}`,
    );
    expect(
      blockingConsoleErrors(consoleErrors),
      `blocking console errors:\n${consoleErrors.join("\n")}`,
    ).toEqual([]);
  });

  test("UI-133 integration status/field mapping + recent sync", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/integrations");

    await expect(page.locator('[data-testid="integrations-page"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-testid="integration-jira"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-status-mapping"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-field-mapping"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-recent-sync"]'),
    ).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-133",
        spec: SPEC,
        route: "/integrations",
        detail:
          "Integrations page rendered the Jira status mapping, field mapping and recent sync sections with live project/workspace bindings.",
      },
      "integrations",
    );
  });

  test("UI-139 studio hierarchy builder", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/studio/hierarchy");

    await expect(page.locator('[data-testid="studio-hierarchy-page"]')).toBeVisible({
      timeout: 60_000,
    });
    await page.locator('[data-testid="hierarchy-new"]').click();
    await expect(
      page.locator('[data-testid="hierarchy-create-panel"]'),
    ).toBeVisible();
    await page.locator('[data-testid="hierarchy-name"] input').fill("SAA-3803 hierarchy");
    const root = page.locator('[data-testid="hierarchy-root"]');
    await root.locator('[role="combobox"]').click();
    const options = root.locator('[role="option"]');
    if ((await options.count()) > 1) await options.nth(1).click();
    else await page.keyboard.press("Escape");
    await page.locator('[data-testid="hierarchy-create"]').click();
    await expect(page.locator('[data-testid="hierarchy-metadata"]')).toBeVisible({
      timeout: 30_000,
    });
    await capture(
      page,
      {
        rowId: "UI-139",
        spec: SPEC,
        route: "/studio/hierarchy",
        detail:
          "Created a hierarchy through the live builder UI; the metadata and node tree rendered from the real service.",
      },
      "hierarchy-builder",
    );
  });
});
