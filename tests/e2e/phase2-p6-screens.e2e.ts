// SAA-3560 P6: missing Phase-2 screens + per-knob screenshots.
//
// Covers the screens/knobs the set1/set2 suites assert but do not screenshot —
// workspaces (light + dark), projects, studio agents, providers (dark), plugin
// detail states, integrations, board, and populated usage/cost. Every screen is
// asserted against a stable testid before the screenshot is captured.

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(process.cwd(), "workdocs/screenshots/phase2-p6/screens");

const NOW = 1_760_000_000_000;
const ISO_NOW = new Date(NOW).toISOString();

const PLUGINS = [
  "board",
  "board-jira",
  "cost",
  "evals",
  "extensions-marketplace",
  "files",
  "projects",
  "providers",
  "runners",
  "studio-agents",
  "studio-workflows",
  "terminal",
  "workspaces",
].map((key) => ({
  name: `@decaf-ts/harness-${key}`,
  version: "0.1.0",
  directory: `/plugins/${key}`,
  bundles: ["base", "web-app"],
  enabled: true,
  error: null,
}));

const CATALOG = {
  catalogRevision: 11,
  panels: [{ id: "provider-settings", label: "Provider settings", component: "panel" }],
  pages: [],
  flow: [],
  theme: [],
  locales: [],
  llmProviders: [
    {
      id: "openai",
      label: "OpenAI",
      models: ["gpt-5-mini", "gpt-4o"],
      defaultModel: "gpt-5-mini",
      order: 1,
    },
    {
      id: "anthropic",
      label: "Anthropic",
      models: ["claude-3-haiku"],
      defaultModel: "claude-3-haiku",
      order: 2,
    },
  ],
  byKind: {
    agentRunner: [
      { id: "native", label: "Native", description: "In-process", capabilities: ["llm"], order: 1 },
      { id: "opencode", label: "opencode", description: "CLI", capabilities: ["cli"], order: 2 },
    ],
    usageWidget: [
      { id: "spend-trend", label: "Spend trend", order: 1 },
      { id: "top-models", label: "Top models", order: 2 },
    ],
  },
};

const COST_ROWS = [
  {
    id: "cost-1",
    projectId: "project-1",
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 1200,
    outputTokens: 3400,
    totalCost: 0.62,
    currency: "USD",
    createdAt: ISO_NOW,
  },
  {
    id: "cost-2",
    projectId: "project-1",
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 800,
    outputTokens: 2100,
    totalCost: 0.41,
    currency: "USD",
    createdAt: ISO_NOW,
  },
  {
    id: "cost-3",
    projectId: "project-2",
    provider: "anthropic",
    model: "claude-3-haiku",
    inputTokens: 400,
    outputTokens: 900,
    totalCost: 0.18,
    currency: "USD",
    createdAt: ISO_NOW,
  },
];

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
  createdAt: NOW,
  updatedAt: NOW,
};

const BOARD_VIEW = {
  sources: [{ id: "local", label: "Local", kind: "local", enabled: true }],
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
  readme:
    "# @decaf-ts/harness-board\n\nAgent board: a kanban surface for delegated agent work.",
  readmeTruncated: false,
  contributions: [
    { kind: "page", id: "board", pluginId: "board" },
    { kind: "boardSource", id: "local", pluginId: "board" },
  ],
  versions: [{ version: "0.2.1", current: true }],
};

const PROJECT = {
  id: "project-1",
  name: "Harness",
  key: "HAR",
  description: "The Phase-2 harness delivery project.",
  defaultBranch: "main",
  visibility: "private",
  createdAt: NOW,
  updatedAt: NOW,
};

const WORKSPACE = {
  workspaceId: "ws-1",
  path: "/workspace",
  title: "harness",
  sessionIds: ["chat-fixture"],
  createdAt: ISO_NOW,
  updatedAt: ISO_NOW,
};

const DIRECTORY = {
  path: "",
  depth: 1,
  entries: [
    { name: "src", path: "src", type: "directory" },
    { name: "README.md", path: "README.md", type: "file" },
  ],
  truncated: false,
};

const FILE_TEXT = {
  path: "README.md",
  offset: 0,
  limit: 400,
  lines: 4,
  text: "# Harness\n\nThe Phase-2 workspace editor renders bounded UTF-8 text.\n",
  eof: true,
  truncated: false,
};

const AGENT = {
  id: "agent-support",
  name: "Support agent",
  description: "Classifies and answers support tickets.",
  persona: "You are the support agent.",
  provider: "openai",
  model: "gpt-5-mini",
  tools: ["board"],
  revision: 2,
  publishedRevision: 1,
  createdAt: NOW,
  updatedAt: NOW,
};

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

async function installScreensApi(page: Page): Promise<void> {
  await mockHarnessApi(page, { plugins: PLUGINS });

  await page.route("**/harness-api/plugins/ui-contributions**", (route) =>
    json(route, 200, CATALOG),
  );
  await page.route("**/harness-api/ai/cost**", (route) => json(route, 200, COST_ROWS));
  await page.route("**/harness-api/ai/providers**", (route) =>
    json(route, 200, CATALOG.llmProviders),
  );
  await page.route("**/harness-api/ai/routing**", (route) =>
    json(route, 200, { configured: true, plan: { primary: "openai:gpt-5-mini" } }),
  );
  await page.route("**/harness-api/board**", (route) => json(route, 200, BOARD_VIEW));
  await page.route("**/harness-api/board/sources**", (route) => json(route, 200, BOARD_VIEW.sources));
  await page.route("**/harness-api/tasks**", (route) =>
    json(route, route.request().method() === "POST" ? 201 : 200, route.request().method() === "POST" ? { ...BOARD_TASK, id: "task-created", status: "backlog" } : [BOARD_TASK]),
  );
  await page.route("**/harness-api/projects**", (route) => json(route, 200, [PROJECT]));
  await page.route("**/harness-api/projects/**", (route) => json(route, 200, PROJECT));
  await page.route("**/harness-api/workspaces", (route) => json(route, 200, [WORKSPACE]));
  await page.route("**/harness-api/workspaces/*/files/list**", (route) =>
    json(route, 200, DIRECTORY),
  );
  await page.route("**/harness-api/workspaces/*/files/read**", (route) =>
    json(route, 200, FILE_TEXT),
  );
  await page.route("**/harness-api/agents", (route) =>
    json(route, route.request().method() === "POST" ? 201 : 200, [AGENT]),
  );
  await page.route("**/harness-api/agents/*/versions", (route) => json(route, 200, []));
  await page.route("**/harness-api/agents/*/test", (route) => json(route, 200, {}));
  await page.route("**/harness-api/agents/**", (route) => json(route, 200, AGENT));
  await page.route("**/harness-api/plugins/*/detail**", (route) =>
    json(route, 200, BOARD_DETAIL),
  );
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
  });
}

test.describe("workspaces screen", () => {
  test("renders the workspace list, editor and a bounded file read (light)", async ({
    page,
  }) => {
    await installScreensApi(page);
    await openApp(page, "/workspaces");

    await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible();
    await expect(page.locator(".harness-workspaces__workspace-title")).toContainText(
      "harness",
    );
    await expect(page.locator(".harness-workspaces__list")).toBeVisible();

    const readme = page
      .locator(".harness-workspaces__entry", { hasText: "README.md" })
      .first();
    await expect(readme).toBeVisible();
    await readme.click();

    await expect(page.locator(".harness-workspaces__editor-surface")).toContainText(
      "Phase-2 workspace editor",
    );
    await screenshot(page, "workspaces-light");
  });

  test("captures the dark variant of the workspace screen", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await installScreensApi(page);
    await openApp(page, "/workspaces");

    await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-ds-dark-theme", "");
    await screenshot(page, "workspaces-dark");
  });
});

test.describe("projects screen", () => {
  test("renders the portfolio summary and the project card", async ({ page }) => {
    await installScreensApi(page);
    await openApp(page, "/projects");

    await expect(page.locator("ngx-decaf-harness-projects-page")).toBeVisible();
    await expect(page.locator('[data-testid="projects-summary"]')).toBeVisible();
    await expect(page.locator(".harness-projects__list")).toContainText("Harness");
    await screenshot(page, "projects");
  });
});

test.describe("studio agents screen", () => {
  test("renders the agent library and new-agent affordance", async ({ page }) => {
    await installScreensApi(page);
    await openApp(page, "/studio/agents");

    await expect(page.locator('[data-testid="studio-agents-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="studio-agent-new"]')).toBeVisible();
    await expect(page.locator("body")).toContainText("Support agent");
    await screenshot(page, "studio-agents");
  });
});

test.describe("providers dark", () => {
  test("captures the provider catalog in dark mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await installScreensApi(page);
    await openApp(page, "/providers");

    await expect(page.locator('[data-testid="providers-list"]')).toBeVisible();
    await expect(page.locator('[data-testid="provider-openai"]')).toContainText(
      "gpt-5-mini",
    );
    await expect(page.locator("body")).toHaveAttribute("data-ds-dark-theme", "");
    await screenshot(page, "providers-dark");
  });
});

test.describe("plugin detail states", () => {
  test("screenshots readme, contributions and info tabs", async ({ page }) => {
    await installScreensApi(page);
    await openApp(page, "/extensions/board");

    const panel = page.locator("ngx-harness-plugin-detail");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".plugin-detail__title")).toHaveText(
      "@decaf-ts/harness-board",
    );
    await expect(page.locator('[data-testid="plugin-tab-readme"]')).toBeVisible();
    await screenshot(page, "plugin-readme");

    await page.locator('[data-testid="plugin-tab-contributions"]').click();
    await screenshot(page, "plugin-contributions");

    await page.locator('[data-testid="plugin-tab-info"]').click();
    await screenshot(page, "plugin-info");
  });
});

test.describe("integrations screen", () => {
  test("renders the Jira connection, scope and mappings", async ({ page }) => {
    await installScreensApi(page);
    await openApp(page, "/integrations");

    await expect(page.locator('[data-testid="integrations-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-jira"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-token-masked"]')).toContainText(
      "9f2a",
    );
    await expect(page.locator('[data-testid="integration-status-mapping"]')).toBeVisible();
    await screenshot(page, "integrations");
  });
});

test.describe("board screen", () => {
  test("renders columns, card, and drawer, and captures the screen", async ({ page }) => {
    await installScreensApi(page);
    await openApp(page, "/board");

    await expect(page.locator('[data-testid="board-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="board-columns"]')).toBeVisible();
    const card = page.locator('[data-testid="board-card-task-b1"]');
    await expect(card).toContainText("SAA-42");
    await card.click();
    await expect(page.locator('[data-testid="board-drawer"]')).toBeVisible();
    await expect(page.locator('[data-testid="board-drawer-assignee"]')).toContainText(
      "mara",
    );
    await screenshot(page, "board");
  });
});

test.describe("usage and cost populated", () => {
  test("renders populated cost rows and attribution, and captures the screen", async ({
    page,
  }) => {
    await installScreensApi(page);
    await openApp(page, "/usage");

    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="usage-cost-calls"]')).toContainText("3");
    await expect(page.locator('[data-testid="usage-cost-attribution"]')).toContainText(
      "project-1",
    );
    await expect(
      page.locator('[data-testid="usage-cost-row-project-1-openai-gpt-5-mini"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="usage-cost-empty"]')).toHaveCount(0);
    await screenshot(page, "usage-cost");
  });
});
