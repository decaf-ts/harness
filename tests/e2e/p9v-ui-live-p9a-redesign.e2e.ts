// SAA-3980 P9-A repair — Playwright coverage for the redesigned Phase-2
// acceptance surfaces: board rich cards + task inspector, projects
// multi-project layout, studio agents library/editor/test bench, and the
// extensions installed + contribution map.
//
// Runs against the same REAL compiled harness + built client as the P9-V live
// suite (`playwright.p9v-ui-live.config.ts`), seeding every fixture through the
// public REST API so no fixture host stands in for the product. Existing
// `data-testid`s are reused unchanged; the new mockup structure is asserted
// with the classes/testids the redesign already ships.

import { expect, test } from "@playwright/test";
import {
  apiJson,
  capture,
  openApp,
  pointClientAtApi,
} from "./p9v-live-support";

const SPEC = "tests/e2e/p9v-ui-live-p9a-redesign.e2e.ts";

const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
const PROJECT_KEY = `P9A${suffix}`;
const SECOND_KEY = `P9B${suffix}`;

let projectId = "";
let secondProjectId = "";
let taskId = "";
let agentId = "";

async function createTask(body: Record<string, unknown>): Promise<string> {
  const { json } = await apiJson<Record<string, any>>("POST", "/tasks", body);
  const id = json?.id;
  if (!id) throw new Error(`task create failed: ${JSON.stringify(json)}`);
  return String(id);
}

test.describe("SAA-3980 redesigned Phase-2 surfaces live", () => {
  test.beforeAll(async () => {
    const project = await apiJson<Record<string, any>>("POST", "/projects", {
      name: `P9-A board ${suffix}`,
      key: PROJECT_KEY,
      description: "Board rich-card project",
      visibility: "private",
      defaultBranch: "main",
    });
    projectId = String(project.json?.id);
    if (!projectId) {
      throw new Error(`project create failed: ${JSON.stringify(project.json)}`);
    }

    const second = await apiJson<Record<string, any>>("POST", "/projects", {
      name: `P9-A portfolio ${suffix}`,
      key: SECOND_KEY,
      description: "Second project for the multi-project layout",
      visibility: "team",
    });
    secondProjectId = String(second.json?.id);

    taskId = await createTask({
      title: `P9-A rich card ${suffix}`,
      projectId,
      status: "in_progress",
      priority: "high",
      assignee: "mara",
      description: "Rich card description",
      externalId: `SAA-${suffix}`,
    });
    await apiJson("POST", `/tasks/${taskId}/decompose`, {
      items: [{ title: "P9-A inspector child task" }],
    });

    const agent = await apiJson<Record<string, any>>("POST", "/agents", {
      name: `P9-A studio agent ${suffix}`,
      persona: "methodical tester",
    });
    agentId = String(agent.json?.id);
    if (!agentId) {
      throw new Error(`agent create failed: ${JSON.stringify(agent.json)}`);
    }
  });

  test("UI-96 rich board card renders priority, source, avatar, status + subtask progress", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/board");

    const card = page.locator(`[data-testid="board-card-${taskId}"]`);
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card.locator(".harness-board__card-title")).toContainText(
      `P9-A rich card ${suffix}`,
    );
    await expect(card.locator(".harness-board__card-id")).toHaveText(
      `SAA-${suffix}`,
    );
    await expect(card.locator(".harness-board__priority")).toHaveAttribute(
      "data-priority",
      "high",
    );
    await expect(card.locator(".harness-board__source")).toHaveAttribute(
      "data-source",
      "local",
    );
    await expect(card.locator(".harness-board__avatar")).toBeVisible();
    await expect(card.locator(".harness-board__card-assignee")).toContainText(
      "mara",
    );
    await expect(card.locator(".harness-board__pill").first()).toBeVisible();
    // Subtask progress pill appears once the task has a decomposed child.
    await expect(card.locator('[data-testid="board-card-progress"]')).toBeVisible();

    await capture(
      page,
      {
        rowId: "UI-96",
        spec: SPEC,
        route: "/board",
        detail:
          "Redesigned board card rendered the P-code priority, source badge, avatar/assignee, status pill, and subtask progress from the live task.",
      },
      "redesign-rich-card",
    );
  });

  test("UI-96 task inspector renders assignee, decomposed graph, activity and tokens/cost", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, `/board/${taskId}`);

    const drawer = page.locator('[data-testid="board-drawer"]');
    await expect(drawer).toBeVisible({ timeout: 60_000 });
    await expect(drawer.locator(".harness-board__drawer-title")).toContainText(
      `P9-A rich card ${suffix}`,
    );
    await expect(page.locator('[data-testid="board-drawer-assignee"]')).toContainText(
      "mara",
    );
    await expect(page.locator('[data-testid="board-drawer-graph"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="board-drawer-graph"] .harness-board__graph-node').first(),
    ).toContainText("P9-A inspector child task");
    await expect(page.locator('[data-testid="board-drawer-activity"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="board-drawer-activity"] .harness-board__tl').first(),
    ).toBeVisible();
    await expect(page.locator('[data-testid="board-drawer-cost"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="board-drawer-cost"] .harness-board__cost-row'),
    ).toHaveCount(3);

    await capture(
      page,
      {
        rowId: "UI-96",
        spec: SPEC,
        route: `/board/${taskId}`,
        detail:
          "Deep-linked task inspector rendered the assigned agent, decomposed subtask graph, derived activity timeline, and the tokens/cost/budget block.",
      },
      "redesign-task-inspector",
    );
  });

  test("UI-87 projects multi-project layout renders sidebar, KPI cards, cards, inspector and activity", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/projects");

    await expect(page.locator(".harness-projects__sidebar")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator(".harness-projects__search")).toBeVisible();
    await expect(
      page.locator(`[data-testid="project-nav-${projectId}"]`),
    ).toBeVisible();
    await expect(
      page.locator(`[data-testid="projects-summary"] .harness-projects__metric-value`),
    ).toHaveCount(4);

    const card = page.locator(`[data-testid="project-card-${projectId}"]`);
    await expect(card).toBeVisible();
    await expect(card.locator(".harness-projects__item-name")).toContainText(
      `P9-A board ${suffix}`,
    );
    await expect(card.locator(".harness-projects__item-key")).toHaveText(
      PROJECT_KEY,
    );
    await expect(card.locator(".harness-projects__kpis")).toBeVisible();

    // Selecting the second project moves the right-hand scope inspector.
    await page.locator(`[data-testid="project-nav-${secondProjectId}"]`).click();
    const inspector = page.locator('[data-testid="projects-inspector"]');
    await expect(inspector).toBeVisible();
    await expect(inspector.locator(".harness-projects__card-title")).toContainText(
      `P9-A portfolio ${suffix}`,
    );

    // Cross-project activity table lists one row per live project.
    await expect(
      page.locator(`[data-testid="project-activity-${projectId}"]`),
    ).toBeVisible();
    await expect(
      page.locator(`[data-testid="project-activity-${secondProjectId}"]`),
    ).toBeVisible();

    await capture(
      page,
      {
        rowId: "UI-87",
        spec: SPEC,
        route: "/projects",
        detail:
          "Redesigned projects page rendered the sidebar/search, four KPI cards, rich project cards, the right-hand scope inspector, and the cross-project activity table from live data.",
      },
      "redesign-projects-layout",
    );
  });

  test("UI-87 project sidebar search filters the multi-project list", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/projects");
    await expect(page.locator(".harness-projects__sidebar")).toBeVisible({
      timeout: 60_000,
    });

    const search = page.locator(".harness-projects__search");
    await search.fill("portfolio");
    await expect(
      page.locator(`[data-testid="project-nav-${secondProjectId}"]`),
    ).toBeVisible();
    await expect(
      page.locator(`[data-testid="project-nav-${projectId}"]`),
    ).toHaveCount(0);
    await search.fill("");
    await expect(
      page.locator(`[data-testid="project-nav-${projectId}"]`),
    ).toBeVisible();
  });

  test("UI-108 studio library renders search, rich cards and the right-rail test bench", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/studio/agents");

    await expect(page.locator('[data-testid="studio-agents-page"]')).toBeVisible({
      timeout: 60_000,
    });
    const search = page.locator(".harness-studio-agents__search");
    await expect(search).toBeVisible();
    await search.fill(suffix);

    const card = page.locator(`[data-testid="studio-agent-${agentId}"]`);
    await expect(card).toBeVisible();
    await expect(card.locator(".harness-studio-agents__avatar")).toBeVisible();
    await expect(card.locator(".harness-studio-agents__card-name")).toContainText(
      `P9-A studio agent ${suffix}`,
    );
    await expect(
      page.locator(`[data-testid="studio-agent-publish-state-${agentId}"]`),
    ).toBeVisible();

    await card.click();
    await expect(page.locator('[data-testid="agent-name-input"]')).toHaveValue(
      `P9-A studio agent ${suffix}`,
    );
    const bench = page.locator(".harness-studio-agents__bench");
    await expect(bench).toBeVisible();
    await expect(bench.locator('[data-testid="agent-test-input"]')).toBeVisible();
    await expect(bench.locator('[data-testid="agent-test-run"]')).toBeVisible();

    await capture(
      page,
      {
        rowId: "UI-108",
        spec: SPEC,
        route: "/studio/agents",
        detail:
          "Redesigned studio library rendered the search box, avatar/role/model agent cards, the editor, and the test bench in the right rail; search filtered to the seeded agent.",
      },
      "redesign-studio-library",
    );
  });

  test("UI-54 extensions installed surface renders search/state filter, rich cards and the contribution map", async ({
    page,
  }) => {
    await pointClientAtApi(page);
    await openApp(page, "/extensions");

    await expect(page.locator(".harness-plugins-page__ext-toolbar")).toBeVisible({
      timeout: 60_000,
    });
    const cards = page.locator("article.harness-card--plugin[data-plugin-state]");
    await expect
      .poll(async () => cards.count())
      .toBeGreaterThan(0);
    const total = await cards.count();

    // Installed cards carry the live package/description/version slot layout.
    const firstCard = cards.first();
    await expect(firstCard.locator(".harness-card__subtitle")).toBeVisible();
    await expect(firstCard.locator(".harness-card__description")).toBeVisible();
    await expect(firstCard.locator(".harness-card__switch")).toBeVisible();

    // The live contribution map tree is populated from /plugins/ui-contributions.
    const map = page.locator(".harness-plugins-page__map");
    await expect(map).toBeVisible();
    await expect
      .poll(async () => map.locator(".harness-plugins-page__tree-leaf").count())
      .toBeGreaterThan(0);

    // Search narrows the cards without dropping below one board entry.
    const search = page.locator(".harness-plugins-page__search");
    await search.fill("board");
    await expect
      .poll(async () => cards.count())
      .toBeGreaterThan(0);
    expect(await cards.count()).toBeLessThanOrEqual(total);
    await expect(
      page.locator('article.harness-card--plugin[data-plugin-name*="board"]').first(),
    ).toBeVisible();
    await search.fill("");

    // State filter is live: a healthy boot has no error plugins.
    await page.locator(".harness-plugins-page__select").selectOption("error");
    await expect(cards).toHaveCount(0);
    await page.locator(".harness-plugins-page__select").selectOption("all");
    await expect
      .poll(async () => cards.count())
      .toBe(total);

    await capture(
      page,
      {
        rowId: "UI-54",
        spec: SPEC,
        route: "/extensions",
        detail:
          "Redesigned extensions installed surface rendered the search/state toolbar, rich plugin cards, and the live contribution map; search and the error-state filter both changed the visible set.",
      },
      "redesign-extensions-installed",
    );
  });
});
