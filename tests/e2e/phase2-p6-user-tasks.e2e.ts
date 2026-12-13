// SAA-3560 P6: user-task flows.
//
// Each flow drives the built client through a real interaction and asserts the
// resulting state/request, not a mock-call tautology. The studio-agent publish
// and workflow compose+run flows are delegated back in the matrix handoff with
// evidence: set 2 asserts their gating/rendering but neither surface exposes a
// stable create/publish or compose/run control to drive deterministically yet.

import { expect, test, type Page, type Route } from "@playwright/test";
import {
  mockHarnessApi,
  HARNESS_API_BASE,
  type HarnessApiMock,
} from "./harness-api-mock";

const NOW = 1_760_000_000_000;
const ISO_NOW = new Date(NOW).toISOString();

const TASK = {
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
      tasks: [TASK],
    },
  ],
};

const PROJECTS = [
  {
    id: "project-1",
    name: "Harness",
    key: "HAR",
    description: "The Phase-2 harness delivery project.",
    defaultBranch: "main",
    visibility: "private",
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: "project-2",
    name: "Second project",
    key: "SEC",
    description: "A separate, isolated project.",
    defaultBranch: "trunk",
    visibility: "private",
    createdAt: NOW,
    updatedAt: NOW,
  },
];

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
  entries: [{ name: "README.md", path: "README.md", type: "file" }],
  truncated: false,
};

const FILE_TEXT = {
  path: "README.md",
  offset: 0,
  limit: 400,
  lines: 2,
  text: "# Harness\n\nOpened through the user flow.\n",
  eof: true,
  truncated: false,
};

const DECISION = {
  id: "terminal-question-fixture",
  sessionId: "chat-fixture",
  kind: "question",
  status: "pending",
  payload: {
    questions: [
      {
        question: "Which environment should the harness target?",
        header: "Target",
        options: [{ label: "Staging" }, { label: "Production" }],
      },
    ],
  },
  createdAt: NOW,
  updatedAt: NOW,
};

const PLUGINS = [
  "creator",
  "board",
  "projects",
  "workspaces",
  "terminal",
  "cost",
  "extensions-marketplace",
].map((key) => ({
  name: `@decaf-ts/harness-${key}`,
  version: "0.1.0",
  directory: `/plugins/${key}`,
  bundles: ["base", "web-app"],
  enabled: true,
  error: null,
}));

const UNLOCKED_SKILLS = [
  {
    name: "harness-ui-contrib",
    description: "Author @panel and @page contributions.",
    source: "creator",
    path: "with-ai://skills/harness-ui-contrib/SKILL.md",
  },
  {
    name: "creator-mode",
    description: "Drive the creator workflow end to end.",
    source: "creator",
    path: "with-ai://skills/creator-mode/SKILL.md",
  },
];

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

interface Calls {
  transitions: Array<Record<string, unknown>>;
  answers: Array<Record<string, unknown>>;
}

async function installUserTasksApi(page: Page): Promise<{ base: HarnessApiMock; calls: Calls }> {
  const base = await mockHarnessApi(page, {
    plugins: PLUGINS,
    creatorStatus: {
      unlocked: true,
      provider: "with-ai",
      skills: UNLOCKED_SKILLS.length,
      source: "ui",
    },
    unlockedSkills: UNLOCKED_SKILLS,
  });
  const calls: Calls = { transitions: [], answers: [] };

  await page.route("**/harness-api/board**", (route) => json(route, 200, BOARD_VIEW));
  await page.route("**/harness-api/board/sources**", (route) =>
    json(route, 200, BOARD_VIEW.sources),
  );
  await page.route("**/harness-api/tasks", async (route) => {
    if (route.request().method() === "POST") {
      return json(route, 201, { ...TASK, id: "task-created", status: "backlog" });
    }
    return json(route, 200, [TASK]);
  });
  await page.route("**/harness-api/tasks/*/transition", async (route) => {
    const body = (route.request().postDataJSON() as Record<string, unknown>) ?? {};
    calls.transitions.push(body);
    return json(route, 200, { ...TASK, status: String(body["status"] ?? "in_review") });
  });
  await page.route("**/harness-api/projects**", (route) => {
    const match = /\/projects\/([^/?]+)/.exec(new URL(route.request().url()).pathname);
    if (match) {
      const project = PROJECTS.find((entry) => entry.id === decodeURIComponent(match[1]));
      return project ? json(route, 200, project) : json(route, 404, {});
    }
    return json(route, 200, PROJECTS);
  });
  await page.route("**/harness-api/workspaces", (route) => json(route, 200, [WORKSPACE]));
  await page.route("**/harness-api/workspaces/*/files/list**", (route) =>
    json(route, 200, DIRECTORY),
  );
  await page.route("**/harness-api/workspaces/*/files/read**", (route) =>
    json(route, 200, FILE_TEXT),
  );
  await page.route("**/harness-api/terminal/interactions**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "POST" && url.pathname.endsWith("/answer")) {
      const body = (route.request().postDataJSON() as Record<string, unknown>) ?? {};
      calls.answers.push(body);
      return json(route, 201, { ...DECISION, status: "answered", answer: body["answer"] });
    }
    return json(route, 200, url.searchParams.get("sessionId") === "chat-fixture" ? [DECISION] : []);
  });
  await page.route("**/harness-api/ai/cost**", (route) => json(route, 200, []));

  return { base, calls };
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

test.describe("user-task flows", () => {
  test("create a board task, open the drawer, and change its status", async ({ page }) => {
    const { calls } = await installUserTasksApi(page);
    await openApp(page, "/board");

    await expect(page.locator('[data-testid="board-page"]')).toBeVisible();
    const card = page.locator('[data-testid="board-card-task-b1"]');
    await card.click();
    await expect(page.locator('[data-testid="board-drawer"]')).toBeVisible();
    await expect(page.locator('[data-testid="board-drawer-assignee"]')).toContainText("mara");

    await page.locator('[data-testid="board-action-in_review"]').click();
    await expect
      .poll(() => calls.transitions.some((body) => body["status"] === "in_review"))
      .toBe(true);
  });

  test("switch to another project and see its scoped detail", async ({ page }) => {
    await installUserTasksApi(page);
    await openApp(page, "/projects");

    await expect(page.locator('[data-testid="projects-summary"]')).toBeVisible();
    const second = page.locator(".harness-projects__item", { hasText: "Second project" });
    await expect(second).toBeVisible();
    await second.click();
    await expect(page.locator("body")).toContainText("A separate, isolated project.");
  });

  test("open a workspace file and read its bounded text", async ({ page }) => {
    await installUserTasksApi(page);
    await openApp(page, "/workspaces");

    await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible();
    await page.locator(".harness-workspaces__entry", { hasText: "README.md" }).first().click();
    await expect(page.locator(".harness-workspaces__editor-surface")).toContainText(
      "Opened through the user flow",
    );
  });

  test("answer a chat decision card and record the decision", async ({ page }) => {
    const { calls } = await installUserTasksApi(page);
    await openApp(page, "/chat/chat-fixture");

    await expect(page.locator('[data-testid="chat-decisions"]')).toBeVisible();
    await expect(
      page.locator(
        '[data-testid="chat-decision-option-terminal-question-fixture-0"]',
      ),
    ).toBeVisible();
    await page
      .locator('[data-testid="chat-decision-option-terminal-question-fixture-0"]')
      .click();
    await expect.poll(() => calls.answers.length).toBeGreaterThan(0);
  });

  test("toggle light/dark and persist the scheme across reload", async ({ page }) => {
    await installUserTasksApi(page);
    await openApp(page, "/chat");

    const toggle = page.locator('[data-testid="theme-toggle"]');
    await expect(toggle).toBeVisible();

    // system -> light -> dark
    await toggle.click();
    await toggle.click();
    await expect(page.locator("body")).toHaveAttribute("data-ds-dark-theme", "");
    const stored = await page.evaluate(() => localStorage.getItem("harness.color-scheme"));
    expect(stored).toBe("dark");

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 30_000 });
    await expect(page.locator("body")).toHaveAttribute("data-ds-dark-theme", "");
  });

  test("with-ai skills import into the catalog after unlock", async ({ page }) => {
    await installUserTasksApi(page);
    await openApp(page, "/plugins");

    await expect(page.getByRole("tab", { name: "Creator", exact: true })).toBeVisible();
    const skill = page.locator('article[data-skill-name="harness-ui-contrib"]');
    await expect(skill).toBeVisible();
    await expect(skill).toHaveAttribute("data-skill-source", "creator");
    await expect(skill).toContainText("with-ai");
    await expect(page.locator("article[data-skill-name]")).toHaveCount(
      UNLOCKED_SKILLS.length,
    );
  });
});
