// SAA-3582: Phase-2 residual control rows R1–R3 end-to-end guard.
//
// Drives the built Angular client (`dist/client/browser`) through the static
// fixture host and a stateful harness REST fixture, then exercises the three
// controls QA delegated back to the UI milestones:
//
//   R1  /studio/agents       create agent → test-bench run → publish ("published · vN")
//   R2  /studio/workflows/:id run a workflow → per-block state/cost/logs → resume
//   R3  /usage               export the attributed usage rows as CSV and JSON
//
// Every assertion is anchored on a stable `data-testid`. Each row also proves
// the absolute plugin rule: when the owning plugin is disabled the route leaves
// the app (redirect to `/chat`) and the control is entirely absent.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/phase2-r1-r3-controls",
);

const PLUGIN = {
  agents: "@decaf-ts/harness-studio-agents",
  workflows: "@decaf-ts/harness-studio-workflows",
  cost: "@decaf-ts/harness-usage",
} as const;

type PluginKey = keyof typeof PLUGIN;

interface PluginOptions {
  agents?: boolean;
  workflows?: boolean;
  cost?: boolean;
}

function pluginList(options: PluginOptions): Array<Record<string, unknown>> {
  return (["agents", "workflows", "cost"] as PluginKey[]).map((key) => ({
    name: PLUGIN[key],
    version: "0.1.0",
    directory: `/plugins/${key}`,
    bundles: ["base", "web-app"],
    enabled: options[key] ?? true,
    error: null,
  }));
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

function requestBody(route: Route): Record<string, unknown> {
  try {
    return (route.request().postDataJSON() as Record<string, unknown>) ?? {};
  } catch {
    return {};
  }
}

interface AgentState {
  agents: Array<Record<string, unknown>>;
  versions: Record<string, Array<Record<string, unknown>>>;
  next: number;
}

interface RunState {
  runs: Array<Record<string, unknown>>;
  next: number;
}

interface R1R3Api {
  agents: AgentState;
  runs: RunState;
}

const WORKFLOW = {
  id: "wf-1",
  name: "Release gate",
  revision: 2,
  publishedRevision: 1,
  badge: "mixed",
  mix: {
    badge: "mixed",
    deterministic: 1,
    llm: 1,
    control: 1,
    total: 3,
    counts: {},
  },
  valid: true,
  issues: [],
  createdAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
  document: {
    entry: "trigger",
    nodes: [
      { id: "trigger", kind: "trigger", label: "Start" },
      { id: "llm", kind: "llm", label: "Summarise", prompt: "Summarise {{input}}" },
      {
        id: "human",
        kind: "human",
        label: "Approve",
        options: ["approve", "reject"],
      },
      { id: "notify", kind: "notify", label: "Notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "human" },
      { from: "human", to: "notify" },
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
    createdAt: "2026-01-02T03:04:05.000Z",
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
    createdAt: "2026-01-02T04:04:05.000Z",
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
    createdAt: "2026-01-02T05:04:05.000Z",
  },
];

// R3 adversarial fixtures: every identity cell an attacker/plugin can control
// starts with a spreadsheet formula trigger (`=`, `+`, `-`, `@`, TAB or CR).
const ADVERSARIAL_COST_ROWS = [
  {
    id: "adv-1",
    projectId: "+1",
    provider: '=HYPERLINK("http://evil.example","x")',
    model: "-1",
    inputTokens: 10,
    outputTokens: 20,
    totalCost: 0.01,
    currency: "USD",
    createdAt: "2026-01-02T06:04:05.000Z",
  },
  {
    id: "adv-2",
    projectId: "@cmd",
    provider: "\tTabbed",
    model: "\rCarriage",
    inputTokens: 10,
    outputTokens: 20,
    totalCost: 0.01,
    currency: "USD",
    createdAt: "2026-01-02T07:04:05.000Z",
  },
  {
    id: "adv-3",
    projectId: "=cmd",
    provider: "+1",
    model: "@model",
    inputTokens: 10,
    outputTokens: 20,
    totalCost: 0.01,
    currency: "USD",
    createdAt: "2026-01-02T08:04:05.000Z",
  },
];

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function agentView(state: AgentState, body: Record<string, unknown>) {
  const index = state.next++;
  const now = 1_760_000_000_000 + index;
  return {
    id: `agent-${index}`,
    name: body["name"] ?? `Agent ${index}`,
    description: body["description"],
    persona: body["persona"] ?? "",
    provider: body["provider"],
    model: body["model"] ?? "deepseek-chat",
    cheapModel: body["cheapModel"],
    fallbackModel: body["fallbackModel"],
    tools: body["tools"] ?? [],
    memory: body["memory"],
    handoff: body["handoff"],
    revision: 1,
    publishedRevision: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

function runView(
  workflowId: string,
  status: "awaiting_human" | "succeeded",
): Record<string, unknown> {
  const finished = status === "succeeded";
  const results = [
    {
      nodeId: "trigger",
      kind: "trigger",
      status: "succeeded",
      startedAt: 1_760_000_000_000,
      endedAt: 1_760_000_000_100,
    },
    {
      nodeId: "llm",
      kind: "llm",
      status: "succeeded",
      output: "Ticket classified as high priority.",
      startedAt: 1_760_000_000_100,
      endedAt: 1_760_000_000_900,
      cost: {
        totalCost: 0.25,
        inputCost: 0.1,
        outputCost: 0.15,
        currency: "USD",
        inputTokens: 100,
        outputTokens: 50,
        calls: 1,
        priceKnown: true,
      },
    },
    {
      nodeId: "human",
      kind: "human",
      status: finished ? "succeeded" : "awaiting_human",
    },
    ...(finished
      ? [
          {
            nodeId: "notify",
            kind: "notify",
            status: "succeeded",
            output: "Notified #support.",
            startedAt: 1_760_000_001_000,
            endedAt: 1_760_000_001_100,
          },
        ]
      : []),
  ];
  return {
    id: "run-1",
    workflowId,
    workflowRevision: 2,
    status,
    input: "summarise",
    output: finished ? "Done" : undefined,
    pendingNodeId: finished ? undefined : "human",
    pendingOptions: finished ? undefined : ["approve", "reject"],
    results,
    costByBlock: {},
    totalCost: finished ? 0.25 : 0.25,
    totalTokens: 150,
    currency: "USD",
    startedAt: 1_760_000_000_000,
    updatedAt: finished ? 1_760_000_001_100 : 1_760_000_000_900,
    finishedAt: finished ? 1_760_000_001_100 : undefined,
  };
}

async function installR1R3Api(
  page: Page,
  options: PluginOptions = {},
  costRows: Array<Record<string, unknown>> = COST_ROWS,
): Promise<R1R3Api> {
  await mockHarnessApi(page, { plugins: pluginList(options) });

  const state: R1R3Api = {
    agents: { agents: [], versions: {}, next: 1 },
    runs: { runs: [], next: 1 },
  };

  // ---- R1: agents -------------------------------------------------------
  await page.route("**/harness-api/agents**", async (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname.replace(/^\/harness-api/, "");

    if (path === "/agents" && method === "GET") {
      return json(route, 200, state.agents.agents);
    }
    if (path === "/agents" && method === "POST") {
      const agent = agentView(state.agents, requestBody(route));
      state.agents.agents.push(agent);
      state.agents.versions[String(agent.id)] = [];
      return json(route, 201, agent);
    }

    const versionMatch = /^\/agents\/([^/]+)\/versions$/.exec(path);
    if (versionMatch && method === "GET") {
      return json(route, 200, state.agents.versions[versionMatch[1]] ?? []);
    }

    const publishMatch = /^\/agents\/([^/]+)\/publish$/.exec(path);
    if (publishMatch && method === "POST") {
      const id = publishMatch[1];
      const agent = state.agents.agents.find((entry) => entry["id"] === id);
      if (!agent) return json(route, 404, { message: "agent not found" });
      const revision = (state.agents.versions[id]?.length ?? 0) + 1;
      const version = {
        id: `${id}:v${revision}`,
        agentProfileId: id,
        revision,
        contentHash: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
        snapshot: {
          name: agent["name"],
          persona: agent["persona"],
          provider: agent["provider"],
          model: agent["model"],
          tools: agent["tools"],
        },
        createdAt: 1_760_000_000_000 + revision,
      };
      state.agents.versions[id] = [version, ...(state.agents.versions[id] ?? [])];
      agent["revision"] = revision;
      agent["publishedRevision"] = revision;
      agent["publishedAt"] = version.createdAt;
      return json(route, 201, version);
    }

    const testMatch = /^\/agents\/([^/]+)\/test$/.exec(path);
    if (testMatch && method === "POST") {
      return json(route, 200, {
        agentProfileId: testMatch[1],
        provider: "deepseek",
        model: "deepseek-chat",
        output: "bench output: the agent replied",
        inputTokens: 5,
        outputTokens: 7,
        totalCost: 0.0012,
        currency: "USD",
      });
    }

    const agentMatch = /^\/agents\/([^/]+)$/.exec(path);
    if (agentMatch && method === "GET") {
      const agent = state.agents.agents.find(
        (entry) => entry["id"] === agentMatch[1],
      );
      return agent
        ? json(route, 200, agent)
        : json(route, 404, { message: "agent not found" });
    }
    if (agentMatch && method === "PATCH") {
      const agent = state.agents.agents.find(
        (entry) => entry["id"] === agentMatch[1],
      );
      if (!agent) return json(route, 404, { message: "agent not found" });
      Object.assign(agent, requestBody(route), { updatedAt: 1_760_000_000_500 });
      return json(route, 200, agent);
    }

    return json(route, 404, { message: `unhandled agents route ${method} ${path}` });
  });

  // ---- R2: workflows ----------------------------------------------------
  await page.route("**/harness-api/workflows**", async (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname.replace(/^\/harness-api/, "");

    if (path === "/workflows" && method === "GET") {
      return json(route, 200, [WORKFLOW]);
    }

    const runGet = /^\/workflows\/runs\/([^/]+)$/.exec(path);
    if (runGet && method === "GET") {
      const run = state.runs.runs.find((entry) => entry["id"] === runGet[1]);
      return run
        ? json(route, 200, run)
        : json(route, 404, { message: "run not found" });
    }

    const resumeMatch = /^\/workflows\/runs\/([^/]+)\/resume$/.exec(path);
    if (resumeMatch && method === "POST") {
      const index = state.runs.runs.findIndex(
        (entry) => entry["id"] === resumeMatch[1],
      );
      const next = runView(String(WORKFLOW.id), "succeeded");
      if (index >= 0) state.runs.runs[index] = next;
      return json(route, 200, next);
    }

    const runsList = /^\/workflows\/([^/]+)\/runs$/.exec(path);
    if (runsList && method === "GET") {
      return json(
        route,
        200,
        state.runs.runs.filter((entry) => entry["workflowId"] === runsList[1]),
      );
    }

    const runStart = /^\/workflows\/([^/]+)\/run$/.exec(path);
    if (runStart && method === "POST") {
      const run = runView(String(WORKFLOW.id), "awaiting_human");
      state.runs.runs = [run, ...state.runs.runs];
      return json(route, 200, run);
    }

    const workflowGet = /^\/workflows\/([^/]+)$/.exec(path);
    if (workflowGet && method === "GET") {
      return json(route, 200, WORKFLOW);
    }

    return json(route, 200, {});
  });

  // ---- R3: cost / usage -------------------------------------------------
  await page.route("**/harness-api/ai/cost**", (route) =>
    json(route, 200, costRows),
  );

  return state;
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

async function screenshot(page: Page, name: string): Promise<void> {
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    fullPage: true,
  });
}

test.describe("Phase-2 residual controls R1–R3", () => {
  test("R1: create an agent, run the test bench, and publish it", async ({
    page,
  }) => {
    await installR1R3Api(page);
    await openApp(page, "/studio/agents");

    await expect(page.locator('[data-testid="studio-agents-page"]')).toBeVisible();

    await page.fill('[data-testid="agent-name-input"] input', "Reviewer");
    await page.fill('[data-testid="agent-persona-input"] textarea', "Be careful and precise.");
    await page.fill('[data-testid="agent-model-input"] input', "deepseek-chat");
    await page.locator('[data-testid="agent-save"]').click();

    const card = page.locator('[data-testid="studio-agent-agent-1"]');
    await expect(card).toBeVisible();
    await expect(
      page.locator('[data-testid="studio-agent-publish-state-agent-1"]'),
    ).toContainText(/draft/i);

    await page.fill('[data-testid="agent-test-input"] input', "say hello");
    await page.locator('[data-testid="agent-test-run"]').click();
    await expect(page.locator('[data-testid="agent-test-result"]')).toBeVisible();
    await expect(page.locator('[data-testid="agent-test-meta"]')).toContainText(
      "deepseek-chat",
    );
    await expect(page.locator('[data-testid="agent-test-output"]')).toContainText(
      "bench output",
    );

    await page.locator('[data-testid="agent-publish"]').click();
    await expect(
      page.locator('[data-testid="studio-agent-publish-state-agent-1"]'),
    ).toContainText(/published · v1/i);
    await expect(
      page.locator('[data-testid="studio-agent-version-1"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="agent-revision"]')).toContainText(
      /published v1/i,
    );

    await screenshot(page, "r1-studio-agents-published");
  });

  test("R2: run a workflow, inspect block states/logs, and resume the gate", async ({
    page,
  }) => {
    await installR1R3Api(page);
    await openApp(page, "/studio/workflows/wf-1");

    await expect(
      page.locator('[data-testid="studio-workflows-page"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="workflow-runs"]')).toBeVisible();

    await page.fill('[data-testid="workflow-run-input"] input', "summarise");
    await page.locator('[data-testid="workflow-run-start"]').click();

    const detail = page.locator('[data-testid="workflow-run-detail"]');
    await expect(detail).toBeVisible();
    await expect(detail).toHaveAttribute("data-status", "awaiting_human");
    await expect(page.locator('[data-testid="workflow-run-status"]')).toHaveText(
      "awaiting_human",
    );
    await expect(page.locator('[data-testid="workflow-block-llm"]')).toHaveAttribute(
      "data-status",
      "succeeded",
    );
    await expect(
      page.locator('[data-testid="workflow-block-human"]'),
    ).toHaveAttribute("data-status", "awaiting_human");
    await expect(
      page.locator('[data-testid="workflow-log-output-llm"]'),
    ).toContainText("Ticket classified");
    await expect(
      page.locator('[data-testid="workflow-run-run-1"]'),
    ).toBeVisible();

    await page.locator('[data-testid="workflow-run-resume-approve"]').click();
    await expect(page.locator('[data-testid="workflow-run-status"]')).toHaveText(
      "succeeded",
    );
    await expect(detail).toHaveAttribute("data-status", "succeeded");
    await expect(
      page.locator('[data-testid="workflow-block-notify"]'),
    ).toHaveAttribute("data-status", "succeeded");

    await screenshot(page, "r2-workflow-run-succeeded");
  });

  test("R3: export the attributed usage rows as CSV and JSON", async ({
    page,
  }) => {
    await installR1R3Api(page);
    await openApp(page, "/usage");

    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-row-project-1-openai-gpt-5-mini"]'),
    ).toBeVisible();

    const [csvDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[data-testid="usage-export-csv"]').click(),
    ]);
    expect(csvDownload.suggestedFilename()).toMatch(/^harness-usage-.*\.csv$/);
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    const csv = await readFile(String(csvPath), "utf8");
    expect(csv.split(/\r?\n/)[0]).toContain("provider");
    expect(csv).toContain("openai");
    expect(csv).toContain("gpt-5-mini");

    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[data-testid="usage-export-json"]').click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toMatch(/^harness-usage-.*\.json$/);
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
    const parsed = JSON.parse(await readFile(String(jsonPath), "utf8")) as {
      rows: unknown[];
      totals: unknown[];
    };
    expect(parsed.rows).toHaveLength(COST_ROWS.length);
    expect(parsed.totals.length).toBeGreaterThan(0);

    await screenshot(page, "r3-usage-export");
  });

  test("R3: neutralizes spreadsheet formula injection in the CSV export", async ({
    page,
  }) => {
    await installR1R3Api(page, {}, ADVERSARIAL_COST_ROWS);
    await openApp(page, "/usage");

    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible();

    const [csvDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[data-testid="usage-export-csv"]').click(),
    ]);
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    const table = parseCsv(await readFile(String(csvPath), "utf8"));
    const header = table[0];
    const idColumn = header.indexOf("id");
    const projectColumn = header.indexOf("projectId");
    const providerColumn = header.indexOf("provider");
    const modelColumn = header.indexOf("model");
    expect(idColumn).toBeGreaterThanOrEqual(0);
    expect(projectColumn).toBeGreaterThanOrEqual(0);
    expect(providerColumn).toBeGreaterThanOrEqual(0);
    expect(modelColumn).toBeGreaterThanOrEqual(0);

    const byId = new Map(
      table.slice(1).map((cells) => [cells[idColumn], cells]),
    );
    for (const row of ADVERSARIAL_COST_ROWS) {
      const cells = byId.get(String(row.id));
      expect(cells).toBeDefined();
      for (const [column, value] of [
        [projectColumn, row.projectId],
        [providerColumn, row.provider],
        [modelColumn, row.model],
      ] as Array<[number, string]>) {
        expect(cells![column].startsWith("'")).toBe(true);
        expect(cells![column].slice(1)).toBe(value);
      }
    }
  });

  for (const row of [
    {
      name: "R1 studio agents",
      path: "/studio/agents",
      plugin: "agents" as const,
      testIds: ["studio-agents-page", "agent-publish", "agent-test-run"],
    },
    {
      name: "R2 workflows",
      path: "/studio/workflows/wf-1",
      plugin: "workflows" as const,
      testIds: ["studio-workflows-page", "workflow-run-start", "workflow-runs"],
    },
    {
      name: "R3 usage",
      path: "/usage",
      plugin: "cost" as const,
      testIds: ["usage-cost-page", "usage-export-csv", "usage-export-json"],
    },
  ]) {
    test(`${row.name}: control is absent when its plugin is disabled`, async ({
      page,
    }) => {
      await installR1R3Api(page, { [row.plugin]: false });
      await page.goto(row.path, { waitUntil: "domcontentloaded" });
      await page.waitForURL("**/chat", { timeout: 30_000 });

      for (const testId of row.testIds) {
        await expect(page.locator(`[data-testid="${testId}"]`)).toHaveCount(0);
      }
    });
  }
});
