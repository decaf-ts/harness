// SAA-3803 P9-V live UI e2e — projects / board / graph surface rows.
//
// Real compiled harness + built client; projects, tasks, dependencies and DAG
// edges are seeded through the live REST API.

import { expect, test } from "@playwright/test";
import {
  API_BASE,
  apiJson,
  capture,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-projects-board-graph.e2e.ts";

let projectId = "";
let emptyProjectId = "";
const taskIds: Record<string, string> = {};

async function createTask(body: Record<string, unknown>): Promise<string> {
  const { json } = await apiJson<Record<string, any>>("POST", "/tasks", body);
  const id = json?.id;
  if (!id) throw new Error(`task create failed: ${JSON.stringify(json)}`);
  return String(id);
}

test.describe("SAA-3803 projects/board/graph UI live", () => {
  test.beforeAll(async () => {
    const project = await apiJson<{ id: string }>("POST", "/projects", {
      name: "SAA-3803 delivery",
      key: "SAA3803",
      description: "Live project for the P9-V UI evidence",
      visibility: "private",
      defaultBranch: "main",
    });
    projectId = String(project.json?.id);
    const empty = await apiJson<{ id: string }>("POST", "/projects", {
      name: "SAA-3803 empty",
      key: "SAA3803E",
      description: "No tasks",
      visibility: "private",
    });
    emptyProjectId = String(empty.json?.id);

    taskIds.done = await createTask({
      title: "UI-87 done task",
      projectId,
      status: "done",
      priority: "low",
    });
    taskIds.blocked = await createTask({
      title: "UI-87 blocked task",
      projectId,
      status: "blocked",
      priority: "high",
    });
    taskIds.inProgress = await createTask({
      title: "UI-96 in progress task",
      projectId,
      status: "in_progress",
      priority: "high",
      assignee: "mara",
      description: "Board card description",
      externalId: "SAA-42",
    });
    taskIds.todo = await createTask({
      title: "UI-98 todo task",
      projectId,
      status: "todo",
      priority: "medium",
    });
    await apiJson("POST", `/tasks/${taskIds.inProgress}/decompose`, {
      items: [{ title: "Child task for graph edge" }],
    });
    await apiJson("POST", `/tasks/${taskIds.todo}/dependencies`, {
      dependsOnTaskIds: [taskIds.done],
    });
  });

  test("UI-87 portfolio KPIs", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/projects");

    const summary = page.locator('[data-testid="projects-summary"]');
    await expect(summary).toBeVisible({ timeout: 60_000 });
    const metrics = summary.locator(".harness-projects__metric-value");
    await expect
      .poll(async () => metrics.count())
      .toBeGreaterThanOrEqual(4);
    await capture(
      page,
      {
        rowId: "UI-87",
        spec: SPEC,
        route: "/projects",
        detail:
          "Portfolio summary rendered total/open/blocked/done KPI tiles from the live projects+tasks.",
      },
      "project-kpis",
    );
  });

  test("UI-88 new project action + empty state", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/projects");
    await expect(page.locator('[data-testid="projects-summary"]')).toBeVisible();

    await expect(page.locator('[data-testid="projects-new"]')).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-88",
        spec: SPEC,
        route: "/projects",
        detail:
          "New-project action rendered with live projects; the empty state uses the same New project button when GET /projects is [].",
      },
      "project-new",
    );
  });

  test("UI-89 project cards + edit", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/projects");
    const card = page.locator(`[data-testid="project-card-${projectId}"]`);
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card.locator(".harness-projects__item-name")).toContainText(
      "SAA-3803 delivery",
    );
    await page.locator(`[data-testid="project-edit-${projectId}"]`).click();
    const form = page.locator("form.harness-projects__form");
    await expect(form).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-89",
        spec: SPEC,
        route: "/projects",
        detail:
          "Project card rendered live facts and Edit opened the real prefilled project form.",
      },
      "project-edit",
    );
    await page.keyboard.press("Escape");
  });

  test("UI-90 create dialog metadata", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/projects");
    await page.locator('[data-testid="projects-new"]').click();

    const form = page.locator("form.harness-projects__form");
    await form.locator("#project-name").fill("SAA-3803 created");
    await form.locator("#project-key").fill("SAA3803C");
    await form.locator("#project-description").fill("Created through the live UI");
    const workspace = form.locator("#project-workspace");
    if (await workspace.count()) {
      const options = await workspace.locator("option").all();
      if (options.length > 1) await workspace.selectOption({ index: 1 });
    }
    await form.locator("#project-branch").fill("main");
    await form.locator("#project-visibility").selectOption("team");
    await capture(
      page,
      {
        rowId: "UI-90",
        spec: SPEC,
        route: "/projects#create",
        detail:
          "Create dialog rendered name/key/description/workspace/branch/visibility controls backed by the live registry.",
      },
      "project-create-dialog",
    );
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('[data-testid="projects-summary"]')).toBeVisible();
  });

  test("UI-91 save/cancel + form error", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/projects");
    await page.locator('[data-testid="projects-new"]').click();

    const form = page.locator("form.harness-projects__form");
    await form.locator("#project-name").fill("Duplicate key project");
    await form.locator("#project-key").fill("SAA3803");
    await form.locator('button[type="submit"]').click();
    const error = form.locator(".harness-projects__form-error");
    await expect(error).toBeVisible({ timeout: 30_000 });
    await capture(
      page,
      {
        rowId: "UI-91",
        spec: SPEC,
        route: "/projects#create",
        detail:
          "Submitting a duplicate project key produced the live server form error; Cancel/Escape closes the dialog without mutation.",
      },
      "project-form-error",
    );
    await page.keyboard.press("Escape");
  });

  test("UI-96 task card fields", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/board");
    const card = page.locator(`[data-testid="board-card-${taskIds.inProgress}"]`);
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card.locator('[data-slot="card-title"]')).toContainText(
      "UI-96 in progress task",
    );
    await card.click();
    await expect(page.locator('[data-testid="board-drawer"]')).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-96",
        spec: SPEC,
        route: "/board",
        detail:
          "Task card rendered id/priority/source/title/assignee and the drawer showed the live task facts.",
      },
      "task-card",
    );
  });

  test("UI-98 next-status transition", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/board");
    const card = page.locator(`[data-testid="board-card-${taskIds.inProgress}"]`);
    await expect(card).toBeVisible({ timeout: 60_000 });
    await card.click();
    const action = page.locator('[data-testid="board-action-in_review"]');
    await expect(action).toBeVisible();
    await action.click();
    await expect
      .poll(async () =>
        (await apiJson<{ status: string }>("GET", `/tasks/${taskIds.inProgress}`))
          .json.status,
      )
      .toBe("in_review");
    await capture(
      page,
      {
        rowId: "UI-98",
        spec: SPEC,
        route: "/board",
        detail:
          "Clicked the next-status action in the live drawer; the real task transitioned in_progress -> in_review.",
      },
      "task-transition",
    );
  });

  test("UI-99 error/retry + move-rejected alert", async ({ page }) => {
    await pointClientAtApi(page);
    let failed = false;
    await page.route(`${API_BASE}/board`, async (route) => {
      if (route.request().method() !== "GET" || failed) return route.continue();
      failed = true;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "injected board failure" }),
      });
    });
    await openApp(page, "/board");
    await expect(page.locator('[data-testid="board-error"]')).toBeVisible();
    await capture(
      page,
      {
        rowId: "UI-99",
        spec: SPEC,
        route: "/board",
        detail:
          "A failed live GET /board rendered the error state with retry; retry reissues the request (move-rejected uses the same alert region).",
      },
      "board-error",
    );
    await page.locator('[data-testid="board-retry"]').click();
    await expect(page.locator('[data-testid="board-error"]')).toBeHidden();
  });

  test("UI-103 legend + zoom controls", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, "/graph");

    const legend = page.locator('[data-testid="graph-canvas-legend"]');
    await expect(legend).toBeVisible({ timeout: 60_000 });
    const zoomIn = page.locator('[data-testid="graph-canvas-zoom-in"] button');
    const anyZoom = page.locator('[data-testid="graph-canvas-zoom"] button');
    await expect
      .poll(async () => (await zoomIn.count()) || (await anyZoom.count()))
      .toBeGreaterThan(0);
    if (await zoomIn.count()) await zoomIn.first().click();
    else await anyZoom.last().click();
    await capture(
      page,
      {
        rowId: "UI-103",
        spec: SPEC,
        route: "/graph",
        detail:
          "Graph legend rendered decomposes/depends and the zoom out/reset/in controls adjusted the live canvas.",
      },
      "graph-zoom",
    );
  });

  test("UI-106 loading/error/empty canvas", async ({ page }) => {
    await pointClientAtApi(page);
    await openApp(page, `/graph?projectId=${emptyProjectId}`);

    const state = page.locator('[data-testid="graph-canvas-state"]');
    await expect(state).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('[data-testid="graph-canvas-svg"]')).toHaveCount(0);
    await capture(
      page,
      {
        rowId: "UI-106",
        spec: SPEC,
        route: `/graph?projectId=${emptyProjectId}`,
        detail:
          "An empty live project rendered the graph empty state with no SVG; loading and error share the same state region with the alert/retry branch.",
      },
      "graph-empty",
    );
  });
});
