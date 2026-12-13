// SAA-3552: Phase-2 screens set 1 end-to-end guard.
//
// Drives the built Angular client (`dist/client/browser`) through the static
// fixture host and the shared harness REST fixture. Each plugin-contributed
// screen must render while its owning plugin is enabled (asserting the stable
// SAA-3539 testids) and must leave the route entirely — redirect to `/chat`,
// no placeholder — once the plugin is disabled.
//
// Playwright matches the most recently added route first, so the board /
// plugin-detail layers below win over the shared catch-all in
// `harness-api-mock.ts`.

import { expect, test, type Page, type Route } from "@playwright/test";
import { mockHarnessApi, type HarnessApiMock } from "./harness-api-mock";

const BOARD_TASK = {
  id: "task-b1",
  externalId: "SAA-42",
  title: "Ship the board",
  status: "in_progress",
  priority: "high",
  source: "local",
  assignee: "mara",
  description: "Render the drawer assignee and description.",
  order: 0,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
};

const BOARD_VIEW = {
  sources: [],
  columns: [
    {
      id: "in_progress",
      title: "In Progress",
      statuses: ["in_progress"],
      tasks: [BOARD_TASK],
    },
  ],
};

const BOARD_DETAIL = {
  name: "@decaf-ts/harness-board",
  id: "board",
  version: "0.2.1",
  enabled: true,
  trustModel: "process",
  bundles: ["base", "web-app"],
  capabilities: ["panels"],
  readme: "# @decaf-ts/harness-board\n\nAgent board: a kanban surface for delegated agent work.",
  readmeTruncated: false,
  contributions: [],
  versions: [{ version: "0.2.1", current: true }],
};

interface PluginFixture {
  name: string;
  enabled: boolean;
}

interface Phase2Api {
  readonly base: HarnessApiMock;
  readonly boardRequests: Array<{ method: string; path: string; body: unknown }>;
}

function plugin(name: string, enabled: boolean): PluginFixture {
  return { name, enabled };
}

async function installPhase2Api(
  page: Page,
  options: {
    board?: boolean;
    marketplace?: boolean;
    jira?: boolean;
  } = {},
): Promise<Phase2Api> {
  const plugins = [
    plugin("@decaf-ts/harness-board", options.board ?? true),
    plugin(
      "@decaf-ts/harness-extensions-marketplace",
      options.marketplace ?? true,
    ),
    plugin("@decaf-ts/harness-board-jira", options.jira ?? true),
  ].map((entry) => ({
    ...entry,
    version: "0.2.1",
    directory: `/plugins/${entry.name}`,
    bundles: ["base", "web-app"],
    error: null,
  }));

  const base = await mockHarnessApi(page, { plugins });
  const boardRequests: Phase2Api["boardRequests"] = [];

  await page.route("**/harness-api/board**", async (route: Route) => {
    const url = new URL(route.request().url());
    boardRequests.push({
      method: route.request().method(),
      path: url.pathname,
      body: (() => {
        try {
          return route.request().postDataJSON();
        } catch {
          return null;
        }
      })(),
    });
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(BOARD_VIEW),
    });
  });

  await page.route("**/harness-api/tasks**", async (route: Route) => {
    const body = (() => {
      try {
        return route.request().postDataJSON();
      } catch {
        return null;
      }
    })();
    boardRequests.push({
      method: route.request().method(),
      path: new URL(route.request().url()).pathname,
      body,
    });
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        ...BOARD_TASK,
        id: "task-created",
        externalId: undefined,
        title: "New task",
        status: "backlog",
      }),
    });
  });

  await page.route("**/harness-api/plugins/*/detail**", async (route: Route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(BOARD_DETAIL),
    });
  });

  return { base, boardRequests };
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

test.describe("board screen", () => {
  test("renders the toolbar, cards, and drawer while the board plugin is enabled", async ({
    page,
  }) => {
    const api = await installPhase2Api(page, { board: true });
    await openApp(page, "/board");

    await expect(page.locator('[data-testid="board-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="board-project-chip"]')).toBeVisible();
    await expect(page.locator('[data-testid="board-new-task"]')).toBeVisible();
    await expect(page.locator('[data-testid="board-columns"]')).toBeVisible();

    const card = page.locator('[data-testid="board-card-task-b1"]');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("data-task-status", "in_progress");
    await expect(card).toContainText("SAA-42");
    await expect(card).toContainText("Ship the board");

    await card.click();

    await expect(page.locator('[data-testid="board-drawer"]')).toBeVisible();
    await expect(page.locator('[data-testid="board-drawer-assignee"]')).toContainText(
      "mara",
    );
    await expect(page.locator('[data-testid="board-drawer"]')).toContainText(
      "Render the drawer assignee and description.",
    );
    await expect(page.locator('[data-testid="board-action-in_review"]')).toBeVisible();

    const before = api.boardRequests.length;
    await page.locator('[data-testid="board-new-task"]').click();
    await expect
      .poll(() => api.boardRequests.length)
      .toBeGreaterThan(before);

    const create = api.boardRequests.find(
      (request) => request.method === "POST" && request.path.endsWith("/tasks"),
    );
    expect(create?.body).toMatchObject({ status: "backlog" });
  });

  test("removes the board route when the board plugin is disabled", async ({ page }) => {
    await installPhase2Api(page, { board: false, jira: false });
    await openApp(page, "/board");

    await expect(page).toHaveURL(/\/chat(?:\/|$)/);
    expect(new URL(page.url()).pathname.startsWith("/chat")).toBe(true);
    await expect(page.locator('[data-testid="board-page"]')).toHaveCount(0);
  });
});

test.describe("integrations screen", () => {
  test("renders the provider list and mapping panes while a backing plugin is enabled", async ({
    page,
  }) => {
    await installPhase2Api(page, { marketplace: true, jira: false });
    await openApp(page, "/integrations");

    await expect(page.locator('[data-testid="integrations-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="integrations-search"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-jira"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-token-masked"]')).toContainText(
      "9f2a",
    );
    await expect(
      page.locator('[data-testid="integration-status-row-in-progress"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-field-row-title"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-sync-pull-1"]'),
    ).toBeVisible();
  });

  test("removes the integrations route when no backing plugin is enabled", async ({
    page,
  }) => {
    await installPhase2Api(page, { marketplace: false, jira: false });
    await openApp(page, "/integrations");

    await expect(page).toHaveURL(/\/chat(?:\/|$)/);
    expect(new URL(page.url()).pathname.startsWith("/chat")).toBe(true);
    await expect(page.locator('[data-testid="integrations-page"]')).toHaveCount(0);
  });
});

test.describe("extension detail screen", () => {
  test("resolves the short id and renders the plugin readme", async ({ page }) => {
    await installPhase2Api(page, { marketplace: true });
    await openApp(page, "/extensions/board");

    const panel = page.locator("ngx-harness-plugin-detail");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".plugin-detail__title")).toHaveText(
      "@decaf-ts/harness-board",
    );
    await expect(panel).toContainText("Agent board: a kanban surface");
  });

  test("removes the extension detail route when the marketplace is disabled", async ({
    page,
  }) => {
    await installPhase2Api(page, { marketplace: false });
    await openApp(page, "/extensions/board");

    await expect(page).toHaveURL(/\/chat(?:\/|$)/);
    expect(new URL(page.url()).pathname.startsWith("/chat")).toBe(true);
    await expect(page.locator("ngx-harness-extension-detail-page")).toHaveCount(0);
  });
});
