// SAA-3631 workflow live-run end-to-end guard.
//
// Drives the built Angular client against the REAL harness server
// (`harness-workflow-live-server.mjs`): the Nest workflow controller, the
// WorkflowService executor, the persisted run-event log, and the
// `/workflows/runs/:runId/stream` SSE bridge. No REST fixtures are used.
//
// The six states require the run to be observable while it is still executing,
// so the offline mock LLM provider is paced from the block prompt by the server
// script (`__DELAY_<ms>__` holds the block open, `__FAIL__` makes it throw).
// Everything else — start (`wait:false`), SSE frames, cancel, history replay —
// is the production path.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${process.env.HARNESS_WORKFLOW_PORT ?? 3093}`;

const FLOWS = {
  idle: "Idle Flow",
  running: "Slow Flow",
  cancelled: "Cancel Flow",
  completed: "Complete Flow",
  failed: "Fail Flow",
} as const;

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

async function seedWorkflow(
  request: APIRequestContext,
  name: string,
  prompt: string
): Promise<void> {
  const response = await request.post(`${API_BASE}/workflows`, {
    data: { name, document: documentFor(prompt) },
  });
  expect(
    response.ok(),
    `seed workflow "${name}" rejected with ${response.status()}`
  ).toBeTruthy();
  const body = (await response.json()) as { id?: string };
  expect(body.id).toBeTruthy();
}

async function openWorkflows(page: Page): Promise<void> {
  await page.addInitScript((base) => {
    (
      globalThis as unknown as Record<string, unknown>
    )["HARNESS_API_BASE_URL"] = base;
  }, API_BASE);
  await page.goto("/studio/workflows", { waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-testid="workflow-run-start"]')).toBeVisible();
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

async function startRun(page: Page, input = ""): Promise<void> {
  if (input) {
    await page.locator('[data-testid="workflow-run-input"] input').fill(input);
  }
  await page.locator('[data-testid="workflow-run-start"]').click();
}

function runDetail(page: Page) {
  return page.locator('[data-testid="workflow-run-detail"]');
}

test.beforeAll(async ({ request }) => {
  await seedWorkflow(request, FLOWS.idle, "idle, never runs");
  await seedWorkflow(request, FLOWS.running, "__DELAY_12000__ running slowly");
  await seedWorkflow(request, FLOWS.cancelled, "__DELAY_12000__ cancel me");
  await seedWorkflow(request, FLOWS.completed, "complete this run");
  await seedWorkflow(request, FLOWS.failed, "__FAIL__ explode on purpose");
});

test.describe.serial("workflow live run", () => {
  test("idle: the canvas offers Start with no active run detail", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, FLOWS.idle);

    await expect(runDetail(page)).toHaveCount(0);
    await expect(page.locator('[data-testid="workflow-runs-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-run-live"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="workflow-run-start"] button')).toBeEnabled();
  });

  test("running: per-block status changes and the live run chrome render", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, FLOWS.running);
    await startRun(page);

    await expect(runDetail(page)).toHaveAttribute("data-status", "running");
    await expect(page.locator('[data-testid="workflow-run-status"]')).toHaveAttribute(
      "data-status",
      "running"
    );
    await expect(page.locator('[data-testid="workflow-run-live"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-run-id"]')).not.toBeEmpty();
    await expect(page.locator('[data-testid="workflow-run-elapsed"]')).toBeVisible();

    await expect(page.locator('[data-testid="workflow-block-trigger-1"]')).toHaveAttribute(
      "data-status",
      "succeeded"
    );
    await expect(page.locator('[data-testid="workflow-block-llm-1"]')).toHaveAttribute(
      "data-status",
      "running"
    );

    // Stop the run so the paced block does not outlive the test.
    await page.locator('[data-testid="workflow-run-cancel"]').click();
    await expect(runDetail(page)).toHaveAttribute("data-status", "cancelled");
  });

  test("cancelled: clicking Cancel mid-run reaches a terminal cancelled state", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, FLOWS.cancelled);
    await startRun(page);

    await expect(page.locator('[data-testid="workflow-block-llm-1"]')).toHaveAttribute(
      "data-status",
      "running"
    );
    await page.locator('[data-testid="workflow-run-cancel"]').click();

    await expect(runDetail(page)).toHaveAttribute("data-status", "cancelled");
    await expect(page.locator('[data-testid="workflow-run-status"]')).toHaveAttribute(
      "data-status",
      "cancelled"
    );
    await expect(page.locator('[data-testid="workflow-run-live"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="workflow-run-cancel"]')).toHaveCount(0);
  });

  test("completed: a finished run shows its streamed block output", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, FLOWS.completed);
    await startRun(page, "alpha-unique");

    await expect(runDetail(page)).toHaveAttribute("data-status", "succeeded");
    await expect(page.locator('[data-testid="workflow-block-llm-1"]')).toHaveAttribute(
      "data-status",
      "succeeded"
    );
    await expect(page.locator('[data-testid="workflow-log-output-llm-1"]')).toContainText(
      "Mock response: alpha-unique"
    );
    await expect(page.locator('[data-testid="workflow-run-live"]')).toHaveCount(0);
  });

  test("failed: a block error reaches a terminal failed state", async ({ page }) => {
    await openWorkflows(page);
    await selectFlow(page, FLOWS.failed);
    await startRun(page);

    await expect(runDetail(page)).toHaveAttribute("data-status", "failed");
    await expect(page.locator('[data-testid="workflow-run-status"]')).toHaveAttribute(
      "data-status",
      "failed"
    );
    await expect(page.locator('[data-testid="workflow-run-error"]')).toContainText(
      "workflow block failed on purpose"
    );
    await expect(page.locator('[data-testid="workflow-run-live"]')).toHaveCount(0);
  });

  test("history: past runs are listed and re-open their blocks and logs", async ({
    page,
  }) => {
    await openWorkflows(page);
    await selectFlow(page, FLOWS.completed);
    await page.locator('[data-testid="workflow-runs-reload"]').click();

    const runChips = page.locator('[data-testid="workflow-runs"] [data-testid^="workflow-run-"]');
    await expect(runChips.first()).toBeVisible();
    const succeededChip = runChips.filter({ hasText: "succeeded" }).first();
    await expect(succeededChip).toBeVisible();
    await expect(succeededChip).toContainText("USD");

    const runId = (await succeededChip
      .locator('[data-slot="run-chip-id"]')
      .textContent())!;
    await succeededChip.click();

    await expect(runDetail(page)).toHaveAttribute("data-status", "succeeded");
    await expect(page.locator('[data-testid="workflow-run-id"]')).toHaveText(runId);
    await expect(page.locator('[data-testid="workflow-block-llm-1"]')).toHaveAttribute(
      "data-status",
      "succeeded"
    );
    await expect(page.locator('[data-testid="workflow-run-logs"]')).toBeVisible();
  });
});
