// SAA-3554: Phase-2 screens set 2 end-to-end guard.
//
// Drives the built Angular client (`dist/client/browser`) through the static
// fixture host and a stateful harness REST fixture. The eval plane is seeded
// through the real REST contract — create suite → PUT the frozen cases → POST
// a run whose fixture `output` makes grading deterministic. Each screen must
// render while its owning plugin is enabled (stable SAA-3554 testids) and must
// leave the route entirely — redirect to `/chat`, no placeholder — once that
// plugin is disabled.

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import {
  HARNESS_API_BASE,
  mockHarnessApi,
  type HarnessApiMock,
  type HarnessApiMockOptions,
} from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/phase2-screens-set2",
);

// SAA-4131 — re-verification of the SAA-4126 FAIL fixes (AA tokens, tail
// auto-scroll, mobile inspector drawer). Evidence is kept separate from the
// later visual-conformance run so both agents can report against the same build.
const SAA_4131_SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/SAA-4131",
);
const SAA_4131_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4131-evidence",
);

const PLUGIN = {
  evals: "@decaf-ts/harness-evals",
  providers: "@decaf-ts/harness-providers",
  runners: "@decaf-ts/harness-runners",
  cost: "@decaf-ts/harness-cost",
  workflows: "@decaf-ts/harness-studio-workflows",
  terminal: "@decaf-ts/harness-terminal",
  workspaces: "@decaf-ts/harness-workspaces",
  integrations: "@decaf-ts/harness-extensions-marketplace",
  jira: "@decaf-ts/harness-board-jira",
} as const;

type PluginKey = keyof typeof PLUGIN;

interface PluginOptions {
  evals?: boolean;
  providers?: boolean;
  runners?: boolean;
  cost?: boolean;
  workflows?: boolean;
  terminal?: boolean;
  workspaces?: boolean;
  integrations?: boolean;
  jira?: boolean;
}

interface EvalCaseSeed {
  input: string;
  expected?: string;
  output?: string;
}

interface EvalState {
  suites: Array<Record<string, unknown>>;
  cases: Record<string, Array<Record<string, unknown>>>;
  runs: Array<Record<string, unknown>>;
  results: Record<string, Array<Record<string, unknown>>>;
  nextSuite: number;
  nextRun: number;
  nextCase: number;
  nextResult: number;
}

interface Set2Api {
  readonly base: HarnessApiMock;
  readonly state: EvalState;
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

function pluginList(options: PluginOptions): Array<Record<string, unknown>> {
  return (Object.keys(PLUGIN) as PluginKey[]).map((key) => ({
    name: PLUGIN[key],
    version: "0.1.0",
    directory: `/plugins/${key}`,
    bundles: ["base", "web-app"],
    enabled: options[key] ?? true,
    error: null,
  }));
}

const UI_CONTRIBUTIONS = {
  catalogRevision: 7,
  panels: [
    {
      id: "provider-settings",
      label: "Provider settings",
      component: "panel",
      slot: "sidebar",
    },
  ],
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
      models: ["claude-3-haiku", "claude-4-sonnet"],
      defaultModel: "claude-3-haiku",
      order: 2,
    },
    {
      id: "deepseek",
      label: "DeepSeek",
      models: ["deepseek-chat"],
      defaultModel: "deepseek-chat",
      order: 3,
    },
  ],
  byKind: {
    modelProvider: [],
    agentRunner: [
      {
        id: "local",
        label: "Local process",
        description: "Runs the agent on the harness host.",
        capabilities: ["shell", "files"],
        order: 1,
      },
      {
        id: "docker",
        label: "Docker sandbox",
        description: "Runs each agent inside an isolated container.",
        capabilities: ["shell", "network"],
        order: 2,
      },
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

const DECISION_INTERACTION = {
  id: "terminal-question-fixture",
  sessionId: "chat-fixture",
  kind: "question",
  status: "pending",
  payload: {
    questions: [
      {
        question: "Which environment should the harness target?",
        header: "Target",
        options: [
          { label: "Staging", description: "Safe rehearsal target." },
          { label: "Production", description: "Live traffic.", estimate: "~5 min" },
        ],
      },
    ],
  },
  createdAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
};

const WORKFLOW = {
  id: "workflow-1",
  name: "Support triage",
  description: "Classify, branch and escalate a support ticket.",
  revision: 4,
  publishedRevision: 3,
  badge: "mixed",
  mix: { badge: "mixed", deterministic: 1, llm: 1, control: 1, total: 3, counts: {} },
  valid: true,
  issues: [],
  createdAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
  document: {
    entry: "trigger-1",
    nodes: [
      { id: "trigger-1", kind: "trigger", label: "On ticket" },
      {
        id: "llm-1",
        kind: "llm",
        label: "Classify",
        prompt: "Classify the support ticket.",
        agentId: "support-agent",
        model: "gpt-5-mini",
      },
      { id: "branch-1", kind: "branch", label: "Needs review?", condition: "priority == high" },
      { id: "notify-1", kind: "notify", label: "Escalate" },
    ],
    edges: [
      { from: "trigger-1", to: "llm-1" },
      { from: "llm-1", to: "branch-1" },
    ],
  },
};

const PROMPT_RESULTS = [
  {
    variantId: "A",
    modelId: "claude-3-haiku",
    pass: 0.6,
    score: 0.64,
    deltaVsBaseline: 0,
    regressions: [],
  },
  {
    variantId: "B",
    modelId: "gpt-5-mini",
    pass: 0.85,
    score: 0.88,
    deltaVsBaseline: 0.25,
    regressions: [{ caseId: "case-2", delta: -0.1, reason: "missed intent" }],
  },
];

const BUDGET_VIEW = {
  scope: "company",
  projectId: null,
  limit: 500,
  currency: "USD",
  warningThreshold: 0.8,
  hardStopThreshold: 1,
  providerCaps: { openai: 300, anthropic: 120 },
  spent: 250,
  spentCurrency: "USD",
  warningAt: 400,
  hardStopAt: 500,
  usageRatio: 0.5,
  state: "ok",
  providerUsage: [
    {
      provider: "openai",
      cap: 300,
      spent: 210,
      currency: "USD",
      usageRatio: 0.7,
      state: "ok",
    },
    {
      provider: "anthropic",
      cap: 120,
      spent: 40,
      currency: "USD",
      usageRatio: 0.33,
      state: "ok",
    },
  ],
  updatedAt: "2026-01-02T00:00:00.000Z",
};

// Runner ids match the `byKind.agentRunner` contribution ids so the page
// merges the contribution and the `/runners` snapshot into one interactive
// card per runner instead of showing duplicates.
function runnerSnapshot(): Record<string, unknown> {
  return {
    catalogRevision: 1,
    assignedRunnerId: null,
    runners: [
      {
        id: "local",
        label: "Local process",
        description: "Runs the agent on the harness host.",
        capabilities: ["shell", "files"],
        order: 1,
        pluginId: "runners",
        plugin: {
          installed: true,
          id: "runners",
          name: "@decaf-ts/harness-runners",
          enabled: true,
          error: null,
        },
        health: { state: "healthy", reasons: [] },
        auth: {
          state: "authenticated",
          required: [{ provider: "openai", key: "OPENAI_API_KEY" }],
          present: ["OPENAI_API_KEY"],
          missing: [],
        },
        registration: { registered: false, registeredAt: null },
        assignment: { assigned: false, assignedAt: null },
      },
      {
        id: "docker",
        label: "Docker sandbox",
        description: "Runs each agent inside an isolated container.",
        capabilities: ["shell", "network"],
        order: 2,
        pluginId: "runners",
        plugin: {
          installed: true,
          id: "runners",
          name: "@decaf-ts/harness-runners",
          enabled: true,
          error: null,
        },
        health: { state: "healthy", reasons: [] },
        auth: { state: "authenticated", required: [], present: [], missing: [] },
        registration: { registered: true, registeredAt: "2026-01-02T03:04:05Z" },
        assignment: { assigned: false, assignedAt: null },
      },
    ],
  };
}

const WORKSPACE_VIEW = {
  workspaceId: "ws-1",
  path: "/workspace",
  title: "Main workspace",
  sessionIds: ["sess-1", "sess-2"],
  createdAt: "2026-01-02T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const WORKSPACE_PROJECT = {
  id: "proj-1",
  name: "Apollo",
  key: "APL",
  description: "Apollo delivery project",
  workspaceId: "ws-1",
  defaultBranch: "main",
  visibility: "private",
  createdAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
};

const WORKSPACE_DIRECTORY = {
  path: "/workspace",
  depth: 1,
  entries: [
    { name: "src", path: "/workspace/src", type: "directory" },
    { name: "README.md", path: "/workspace/README.md", type: "file" },
  ],
  truncated: false,
};

const WORKSPACE_FILE_TEXT = {
  path: "/workspace/README.md",
  offset: 0,
  limit: 2000,
  lines: 3,
  text: "# Main workspace\n\nHarness workspace preview.\n",
  eof: true,
  truncated: false,
  totalLines: 3,
  totalBytes: 48,
};

const SESSION_PATCH = [
  "*** Update File: src/app.ts",
  "@@ -1 +1,2 @@",
  " const keep = true;",
  "+const fresh = 1;",
  "-const stale = 0;",
].join("\n");

const SESSION_SUMMARIES = [
  {
    sessionId: "sess-1",
    title: "Fix login flow",
    model: "gpt-5-mini",
    status: "idle",
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-02T00:01:00.000Z",
  },
  {
    sessionId: "sess-2",
    title: "Refactor billing",
    model: "gpt-5-mini",
    status: "idle",
    createdAt: "2026-01-02T00:02:00.000Z",
    updatedAt: "2026-01-02T00:03:00.000Z",
  },
];

/**
 * Durable session log for the workspace session surface.
 *
 * `patchArguments` is what lands on `payload.arguments`. The durable harness log
 * JSON-encodes the argument object, so the real value is
 * `JSON.stringify({ input: patch })`; the raw string form exercises the UI's
 * diff/changed-file rendering contract. Both the raw and encoded forms now
 * derive the diff (the extraction gap found by SAA-4106 is fixed).
 */
function sessionEvents(patchArguments: unknown): Array<Record<string, unknown>> {
  const ts = 1_760_000_000_000;
  return [
    {
      id: "sess-1:1",
      sessionId: "sess-1",
      seq: 1,
      type: "user/message",
      payload: { content: "Please update the login page." },
      ts,
    },
    {
      id: "sess-1:2",
      sessionId: "sess-1",
      seq: 2,
      type: "assistant/message",
      payload: {
        message: {
          content: [{ type: "text", text: "Applying the patch now." }],
        },
      },
      ts: ts + 1,
    },
    {
      id: "sess-1:3",
      sessionId: "sess-1",
      seq: 3,
      type: "tool/call",
      payload: {
        call: {
          id: "call-patch",
          name: "apply_patch",
          args: { input: SESSION_PATCH },
        },
        arguments: patchArguments,
      },
      ts: ts + 2,
    },
    {
      id: "sess-1:4",
      sessionId: "sess-1",
      seq: 4,
      type: "tool/result",
      payload: {
        call: { id: "call-patch", name: "apply_patch" },
        result: { content: "Applied patch", isError: false },
      },
      ts: ts + 3,
    },
    {
      id: "sess-1:5",
      sessionId: "sess-1",
      seq: 5,
      type: "tool/call",
      payload: {
        call: { id: "call-test", name: "npm test" },
        arguments: JSON.stringify({ command: "npm test" }),
      },
      ts: ts + 4,
    },
    {
      id: "sess-1:6",
      sessionId: "sess-1",
      seq: 6,
      type: "tool/result",
      payload: {
        call: { id: "call-test", name: "npm test" },
        result: { content: "all green", isError: false },
      },
      ts: ts + 5,
    },
    {
      id: "sess-1:7",
      sessionId: "sess-1",
      seq: 7,
      type: "turn/end",
      payload: {},
      ts: ts + 6,
    },
  ];
}

const RAW_SESSION_EVENTS = sessionEvents(SESSION_PATCH);
const ENCODED_SESSION_EVENTS = sessionEvents(
  JSON.stringify({ input: SESSION_PATCH }),
);

function sessionRowLike(sessionId: string): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    sessionId,
    title: "Fixture conversation",
    model: "deepseek-chat",
    status: "idle",
    createdAt: now,
    updatedAt: now,
  };
}

/** Install the `/sessions` list + per-session event fixtures (clobbers prior). */
async function installSessionRoutes(
  page: Page,
  events: Array<Record<string, unknown>>,
): Promise<void> {
  await page.route("**/harness-api/sessions**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/harness-api/, "");
    const method = request.method();
    if (path === "/sessions" && method === "GET") {
      return json(route, 200, SESSION_SUMMARIES);
    }
    if (path === "/sessions" && method === "POST") {
      const body = requestBody(route);
      const sessionId = String(body["sessionId"] ?? `sess-${Date.now()}`);
      return json(route, 201, sessionRowLike(sessionId));
    }
    const eventsMatch = /^\/sessions\/([^/]+)\/events$/.exec(path);
    if (eventsMatch) {
      return json(
        route,
        200,
        decodeURIComponent(eventsMatch[1]) === "sess-1" ? events : [],
      );
    }
    if (path.startsWith("/sessions/") && path.endsWith("/messages")) {
      return json(route, 201, { accepted: true });
    }
    // `GET /sessions/:id/graph` drives the chat inspector's Graph gate. A real
    // backend always answers with a signal object; return an uninvolved one by
    // default so the fixture never masquerades as a graph session.
    const graphMatch = /^\/sessions\/([^/]+)\/graph$/.exec(path);
    if (graphMatch && method === "GET") {
      return json(
        route,
        200,
        graphSignal(decodeURIComponent(graphMatch[1]), false),
      );
    }
    if (path.startsWith("/sessions/") && method === "GET") {
      return json(
        route,
        200,
        sessionRowLike(decodeURIComponent(path.slice("/sessions/".length))),
      );
    }
    return json(route, 200, []);
  });
}

// ---------------------------------------------------------------------------
// SAA-4125 — chat decisions fidelity (`/chat/chat-fixture`)
// ---------------------------------------------------------------------------
//
// The transcript now carries the agent-chat `agentChatTrailing` projection:
// rich decisions and the durable todo plan render INSIDE the transcript scroll
// region, and the right-hand inspector reads real Files/Usage/Decisions data.
// The fixture seeds one durable `todo_write` result (the meta.todos form the
// real log stores) plus one JSON-encoded `apply_patch` call so every inspector
// tab has honest data.

const CHAT_FIXTURE_ID = "chat-fixture";

const CHAT_PLAN_TODOS = [
  { content: "Inspect the workspace", status: "completed" },
  { content: "Apply the patch", status: "in_progress" },
  { content: "Run the checks", status: "pending" },
];

const CHAT_COST_TOTALS = {
  totalCost: 1.57,
  currency: "USD",
  inputTokens: 1200,
  outputTokens: 3400,
  calls: 3,
};

const ZERO_COST_TOTALS = {
  totalCost: 0,
  currency: "USD",
  inputTokens: 0,
  outputTokens: 0,
  calls: 0,
};

function chatFixtureEvents(): Array<Record<string, unknown>> {
  const ts = 1_760_000_000_000;
  return [
    {
      id: `${CHAT_FIXTURE_ID}:1`,
      sessionId: CHAT_FIXTURE_ID,
      seq: 1,
      type: "user/message",
      payload: { content: "Which environment should the harness target?" },
      ts,
    },
    {
      id: `${CHAT_FIXTURE_ID}:2`,
      sessionId: CHAT_FIXTURE_ID,
      seq: 2,
      type: "assistant/message",
      payload: {
        message: {
          role: "assistant",
          content: [
            {
              type: "text",
              text: "Let me inspect the workspace, apply the change, then run the checks.",
            },
          ],
        },
      },
      ts: ts + 1,
    },
    {
      id: `${CHAT_FIXTURE_ID}:3`,
      sessionId: CHAT_FIXTURE_ID,
      seq: 3,
      type: "tool/call",
      payload: {
        call: {
          id: "call-plan",
          name: "todo_write",
          args: { todos: CHAT_PLAN_TODOS },
        },
        arguments: JSON.stringify({ todos: CHAT_PLAN_TODOS }),
      },
      ts: ts + 2,
    },
    {
      id: `${CHAT_FIXTURE_ID}:4`,
      sessionId: CHAT_FIXTURE_ID,
      seq: 4,
      type: "tool/result",
      payload: {
        call: { id: "call-plan", name: "todo_write" },
        result: { meta: { todos: CHAT_PLAN_TODOS } },
      },
      ts: ts + 3,
    },
    {
      id: `${CHAT_FIXTURE_ID}:5`,
      sessionId: CHAT_FIXTURE_ID,
      seq: 5,
      type: "tool/call",
      payload: {
        call: {
          id: "call-patch",
          name: "apply_patch",
          args: { input: SESSION_PATCH },
        },
        // The durable log JSON-encodes the argument object.
        arguments: JSON.stringify({ input: SESSION_PATCH }),
      },
      ts: ts + 4,
    },
    {
      id: `${CHAT_FIXTURE_ID}:6`,
      sessionId: CHAT_FIXTURE_ID,
      seq: 6,
      type: "tool/result",
      payload: {
        call: { id: "call-patch", name: "apply_patch" },
        result: { content: "Applied patch", isError: false },
      },
      ts: ts + 5,
    },
    {
      id: `${CHAT_FIXTURE_ID}:7`,
      sessionId: CHAT_FIXTURE_ID,
      seq: 7,
      type: "turn/end",
      payload: {},
      ts: ts + 6,
    },
  ];
}

/** Seed the chat fixture's durable log and a positive session cost total. */
async function installChatFixtureRoutes(page: Page): Promise<void> {
  const events = chatFixtureEvents();
  await page.route(
    `**/harness-api/sessions/${CHAT_FIXTURE_ID}/events`,
    (route) => json(route, 200, events),
  );
  await page.route("**/harness-api/ai/cost/totals**", (route) => {
    const sessionId = new URL(route.request().url()).searchParams.get(
      "sessionId",
    );
    return json(
      route,
      200,
      sessionId === CHAT_FIXTURE_ID ? CHAT_COST_TOTALS : ZERO_COST_TOTALS,
    );
  });
}

/** Shape of `GET /sessions/:id/graph` consumed by the inspector's Graph gate. */
function graphSignal(
  sessionId: string,
  involved: boolean,
): Record<string, unknown> {
  return {
    sessionId,
    involved,
    workflows: involved,
    agentTeams: involved,
    tasks: false,
    reasons: involved ? ["tool:team_run"] : [],
    taskIds: [],
    workflowIds: [],
    teamIds: [],
  };
}

const INVOLVED_FIXTURE_ID = "chat-involved-fixture";

/**
 * A session that ran an agent team: a `team/*` lifecycle event plus a
 * `team_run` tool call. The durable log is what the client-side involvement
 * projection reads, so this fixture exercises the fallback path (no
 * `/sessions/:id/graph` route).
 */
function involvedFixtureEvents(): Array<Record<string, unknown>> {
  const ts = 1_760_000_000_000;
  return [
    {
      id: `${INVOLVED_FIXTURE_ID}:1`,
      sessionId: INVOLVED_FIXTURE_ID,
      seq: 1,
      type: "user/message",
      payload: { content: "Run the support team on this ticket." },
      ts,
    },
    {
      id: `${INVOLVED_FIXTURE_ID}:2`,
      sessionId: INVOLVED_FIXTURE_ID,
      seq: 2,
      type: "team/spawned",
      payload: { teamId: "team-support" },
      ts: ts + 1,
    },
    {
      id: `${INVOLVED_FIXTURE_ID}:3`,
      sessionId: INVOLVED_FIXTURE_ID,
      seq: 3,
      type: "tool/call",
      payload: {
        call: {
          id: "call-team",
          name: "team_run",
          args: { teamId: "team-support" },
        },
        arguments: JSON.stringify({ teamId: "team-support" }),
      },
      ts: ts + 2,
    },
    {
      id: `${INVOLVED_FIXTURE_ID}:4`,
      sessionId: INVOLVED_FIXTURE_ID,
      seq: 4,
      type: "turn/end",
      payload: {},
      ts: ts + 3,
    },
  ];
}

async function installInvolvedFixtureRoutes(page: Page): Promise<void> {
  const events = involvedFixtureEvents();
  await page.route(
    `**/harness-api/sessions/${INVOLVED_FIXTURE_ID}/events`,
    (route) => json(route, 200, events),
  );
  // Force the client to derive involvement from the durable log instead of a
  // server signal, mirroring a backend that does not expose the graph route.
  await page.route(
    `**/harness-api/sessions/${INVOLVED_FIXTURE_ID}/graph`,
    (route) => json(route, 404, { message: "graph signal unavailable" }),
  );
}

const SERVER_INVOLVED_FIXTURE_ID = "chat-server-involved-fixture";

/**
 * Positive server-signal involvement path (SAA-4651): the durable log is empty
 * but `GET /sessions/:id/graph` reports `involved: true`.
 */
async function installServerInvolvedFixtureRoutes(page: Page): Promise<void> {
  await page.route(
    `**/harness-api/sessions/${SERVER_INVOLVED_FIXTURE_ID}/events`,
    (route) => json(route, 200, []),
  );
  await page.route(
    `**/harness-api/sessions/${SERVER_INVOLVED_FIXTURE_ID}/graph`,
    (route) => json(route, 200, graphSignal(SERVER_INVOLVED_FIXTURE_ID, true)),
  );
}

const SCOPED_FIXTURE_ID = "chat-scoped-fixture";

/** Session row carrying project/workspace/task scope plus a secret to hide. */
const SCOPED_FIXTURE_ROW: Record<string, unknown> = {
  sessionId: SCOPED_FIXTURE_ID,
  title: "Scoped fixture conversation",
  model: "deepseek-chat",
  status: "idle",
  projectId: "project-acme",
  workspaceId: "workspace-main",
  rootTaskId: "task-42",
  settings: {
    label: "Scoped label",
    model: "deepseek-chat",
    priority: "high",
    apiKey: "super-secret-value",
    sshKey: "-----BEGIN OPENSSH PRIVATE KEY-----SENTINEL",
    pinCode: "SENTINEL-PIN",
    seedPhrase: "SENTINEL-SEED",
    env: "OPENAI_API_KEY=sk-SENTINEL",
    headers: "Authorization: Bearer SENTINEL",
  },
  createdAt: "2026-01-02T00:00:00.000Z",
  updatedAt: "2026-01-02T00:01:00.000Z",
};

async function installScopedSessionFixture(page: Page): Promise<void> {
  await page.route(
    `**/harness-api/sessions/${SCOPED_FIXTURE_ID}`,
    (route) => json(route, 200, SCOPED_FIXTURE_ROW),
  );
  await page.route(
    `**/harness-api/sessions/${SCOPED_FIXTURE_ID}/events`,
    (route) => json(route, 200, []),
  );
  await page.route(
    `**/harness-api/sessions/${SCOPED_FIXTURE_ID}/graph`,
    (route) => json(route, 200, graphSignal(SCOPED_FIXTURE_ID, false)),
  );
}

/**
 * Enable the board plugin for the inspector tests without changing the plugin
 * fixture every other set-2 screen is captured against. `hasBoard()` is what
 * mounts `<ngx-harness-chat-inspector>`, and the board-disabled regression is
 * pinned by `phase2-plugin-matrix`.
 */
async function installBoardPlugin(page: Page): Promise<void> {
  const rows = [
    ...pluginList({}),
    {
      name: "@decaf-ts/harness-board",
      version: "0.1.0",
      directory: "/plugins/board",
      bundles: ["base", "web-app"],
      enabled: true,
      error: null,
    },
  ];
  await page.route("**/harness-api/plugins", (route) => json(route, 200, rows));
}

function newEvalState(): EvalState {
  return {
    suites: [],
    cases: {},
    runs: [],
    results: {},
    nextSuite: 0,
    nextRun: 0,
    nextCase: 0,
    nextResult: 0,
  };
}

function freezeCases(state: EvalState, suiteId: string, revision: string, seeds: EvalCaseSeed[]) {
  const cases = seeds.map((seed, index) => ({
    id: `case-${++state.nextCase}`,
    suiteId,
    datasetRevision: revision,
    order: index,
    input: seed.input,
    expected: seed.expected,
    output: seed.output,
    tags: [],
    createdAt: 1_760_000_000_000,
  }));
  state.cases[suiteId] = cases;
  return cases;
}

function runSuite(state: EvalState, suiteId: string) {
  const suite = state.suites.find((entry) => entry["id"] === suiteId);
  if (!suite) return undefined;
  const cases = state.cases[suiteId] ?? [];
  const results = cases.map((seed) => {
    const passed = seed["expected"] !== undefined && seed["output"] === seed["expected"];
    const result = {
      id: `result-${++state.nextResult}`,
      runId: "",
      suiteId,
      caseId: seed["id"],
      input: seed["input"],
      expected: seed["expected"],
      output: seed["output"],
      passed,
      score: passed ? 1 : 0,
      reason: passed ? "exact match" : "expected a different classification",
      durationMs: 35,
      graderScores: [
        {
          graderId: "exact",
          kind: "exact",
          weight: 1,
          score: passed ? 1 : 0,
          passed,
          reason: passed ? "exact match" : "classification mismatch",
        },
      ],
    };
    return result;
  });
  const passedCases = results.filter((result) => result.passed).length;
  const totalCases = results.length;
  const passRate = totalCases ? passedCases / totalCases : 0;
  const run = {
    id: `run-${++state.nextRun}`,
    suiteId,
    datasetRevision: suite["datasetRevision"],
    status: passRate === 1 ? "passed" : "failed",
    model: "gpt-5-mini",
    provider: "openai",
    passRate,
    weightedScore: Number(passRate.toFixed(2)),
    gate: passRate === 1 ? "pass" : "fail",
    totalCases,
    passedCases,
    failedCases: totalCases - passedCases,
    startedAt: 1_760_000_000_000,
    finishedAt: 1_760_000_001_000,
  };
  for (const result of results) result.runId = run.id;
  state.runs.push(run);
  state.results[run.id] = results;
  return run;
}

async function installSet2Api(
  page: Page,
  options: PluginOptions = {},
  mockOptions: HarnessApiMockOptions = {},
): Promise<Set2Api> {
  const base = await mockHarnessApi(page, {
    plugins: pluginList(options),
    ...mockOptions,
  });
  const state = newEvalState();

  await page.route("**/harness-api/plugins/ui-contributions**", (route) =>
    json(route, 200, UI_CONTRIBUTIONS),
  );
  await page.route("**/harness-api/plugins/*/detail", (route) => {
    const pluginName = decodeURIComponent(
      new URL(route.request().url()).pathname.split("/").slice(-2)[0],
    );
    return json(route, 200, {
      name: pluginName,
      id: pluginName,
      version: "0.1.0",
      enabled: true,
      trustModel: "local",
      bundles: ["base", "web-app"],
      capabilities: ["read", "write"],
      description: `${pluginName} fixture plugin`,
      readme: `# ${pluginName}\n\nFixture README for the set-2 sweep.\n`,
      readmeTruncated: false,
      changelogTruncated: false,
      contributions: [
        {
          kind: "panel",
          id: `${pluginName}-panel`,
          label: "Panel",
          slot: "sidebar",
        },
      ],
      catalogue: [
        {
          surface: "sidebar",
          id: `${pluginName}-panel`,
          label: "Panel",
          description: "Fixture panel",
          location: "sidebar",
          type: "panel",
        },
      ],
      catalogueTruncated: false,
      versions: [{ version: "0.1.0", current: true }],
    });
  });

  await page.route("**/harness-api/ai/cost**", (route) =>
    json(route, 200, COST_ROWS),
  );
  await page.route("**/harness-api/ai/providers**", (route) =>
    json(route, 200, UI_CONTRIBUTIONS.llmProviders),
  );
  await page.route("**/harness-api/ai/routing**", (route) =>
    json(route, 200, {
      configured: true,
      plan: { primary: "openai:gpt-5-mini", cheap: "anthropic:claude-3-haiku" },
    }),
  );

  await page.route("**/harness-api/terminal/interactions**", (route) => {
    const url = new URL(route.request().url());
    return json(
      route,
      200,
      url.searchParams.get("sessionId") === "chat-fixture"
        ? [DECISION_INTERACTION]
        : [],
    );
  });

  await page.route("**/harness-api/workflows**", (route) =>
    json(route, 200, [WORKFLOW]),
  );
  await page.route("**/harness-api/agents**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/harness-api/, "");
    const agent = {
      id: "agent-1",
      name: "Fixture agent",
      description: "Deterministic fixture agent",
      persona: "You are the fixture agent.",
      provider: "openai",
      model: "gpt-5-mini",
      tools: ["board"],
      revision: 1,
      publishedRevision: 1,
      createdAt: 1_760_000_000_000,
      updatedAt: 1_760_000_000_000,
    };
    if (path === "/agents") return json(route, 200, [agent]);
    if (path === "/agents/agent-1/versions") return json(route, 200, []);
    return json(route, 200, agent);
  });

  const budgetState: Record<string, unknown> = JSON.parse(
    JSON.stringify(BUDGET_VIEW),
  );
  await page.route("**/harness-api/ai/budget**", (route) => {
    if (route.request().method() === "PUT") {
      Object.assign(budgetState, requestBody(route), {
        updatedAt: "2026-01-02T01:00:00.000Z",
      });
    }
    return json(route, 200, budgetState);
  });

  const runnerState = runnerSnapshot();
  await page.route("**/harness-api/runners**", (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname.replace(/^\/harness-api/, "");
    const runners = runnerState["runners"] as Array<Record<string, unknown>>;
    if (path === "/runners" && method === "GET") {
      return json(route, 200, runnerState);
    }
    const registerMatch = /^\/runners\/([^/]+)\/register$/.exec(path);
    if (registerMatch && method === "POST") {
      const runner = runners.find(
        (entry) => entry["id"] === decodeURIComponent(registerMatch[1]),
      );
      if (!runner) return json(route, 404, { message: "runner not found" });
      runner["registration"] = {
        registered: true,
        registeredAt: "2026-01-02T04:05:06Z",
      };
      return json(route, 200, runner);
    }
    const assignMatch = /^\/runners\/([^/]+)\/assignment$/.exec(path);
    if (assignMatch && method === "PUT") {
      const runner = runners.find(
        (entry) => entry["id"] === decodeURIComponent(assignMatch[1]),
      );
      if (!runner) return json(route, 404, { message: "runner not found" });
      const assigned = Boolean(requestBody(route)["assigned"]);
      if (assigned) {
        for (const other of runners) {
          other["assignment"] = { assigned: false, assignedAt: null };
        }
      }
      runner["assignment"] = {
        assigned,
        assignedAt: assigned ? "2026-01-02T04:05:06Z" : null,
      };
      runnerState["assignedRunnerId"] = assigned ? runner["id"] : null;
      return json(route, 200, runner);
    }
    return json(route, 200, runnerState);
  });

  await page.route("**/harness-api/workspaces/baseline", (route) =>
    json(route, 200, {
      items: [WORKSPACE_VIEW],
      workspaceIds: [WORKSPACE_VIEW.workspaceId],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      activeWorkspaceId: WORKSPACE_VIEW.workspaceId,
    }),
  );
  await page.route("**/harness-api/workspaces", (route) =>
    json(route, 200, [WORKSPACE_VIEW]),
  );
  await page.route("**/harness-api/workspaces/*/projects", (route) =>
    json(route, 200, [WORKSPACE_PROJECT]),
  );
  await page.route("**/harness-api/workspaces/*/files/list**", (route) =>
    json(route, 200, WORKSPACE_DIRECTORY),
  );
  await page.route("**/harness-api/workspaces/*/files/read**", (route) =>
    json(route, 200, WORKSPACE_FILE_TEXT),
  );
  await page.route("**/harness-api/workspaces/*/credentials**", (route) =>
    json(route, 200, []),
  );
  await page.route("**/harness-api/workspaces/*/integrations**", (route) =>
    json(route, 200, []),
  );
  await installSessionRoutes(page, RAW_SESSION_EVENTS);
  await page.route("**/harness-api/projects", (route) =>
    json(route, 200, [WORKSPACE_PROJECT]),
  );
  await page.route("**/harness-api/projects/*/credentials**", (route) =>
    json(route, 200, []),
  );
  await page.route("**/harness-api/projects/*/integrations**", (route) =>
    json(route, 200, []),
  );
  await page.route("**/harness-api/integrations**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      /^\/harness-api/,
      "",
    );
    return json(route, 200, path === "/integrations" ? [] : null);
  });
  await page.route("**/harness-api/credentials**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      /^\/harness-api/,
      "",
    );
    return json(route, 200, path === "/credentials" ? [] : null);
  });
  await page.route("**/harness-api/scoping/effective/**", (route) =>
    json(route, 200, null),
  );

  await page.route("**/harness-api/evals**", async (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname.replace(/^\/harness-api/, "");
    const body = requestBody(route);

    if (path === "/evals" && method === "GET") {
      return json(route, 200, state.suites);
    }
    if (path === "/evals" && method === "POST") {
      const suite = {
        targetKind: "agent",
        targetId: "support-agent",
        datasetId: "support-golden",
        datasetRevision: "rev-0",
        graders: [{ id: "exact", kind: "exact", weight: 1 }],
        regressionThreshold: 0.05,
        gatePolicy: "block",
        schedule: "0 6 * * *",
        createdAt: 1_760_000_000_000,
        updatedAt: 1_760_000_000_000,
        ...body,
        id: `suite-${++state.nextSuite}`,
        title: (body["title"] as string) ?? "Support triage",
      };
      state.suites.push(suite);
      return json(route, 201, suite);
    }
    if (path === "/evals/prompt/compare" && method === "POST") {
      return json(route, 200, PROMPT_RESULTS);
    }

    const runMatch = /^\/evals\/runs\/([^/]+)(\/results)?$/.exec(path);
    if (runMatch) {
      const runId = decodeURIComponent(runMatch[1]);
      if (runMatch[2] === "/results") {
        return json(route, 200, state.results[runId] ?? []);
      }
      const run = state.runs.find((entry) => entry["id"] === runId);
      return run
        ? json(route, 200, run)
        : json(route, 404, { message: "run not found" });
    }

    const suiteMatch = /^\/evals\/([^/]+)(\/cases|\/runs|\/run)?$/.exec(path);
    if (suiteMatch) {
      const suiteId = decodeURIComponent(suiteMatch[1]);
      const suffix = suiteMatch[2] ?? "";
      const suite = state.suites.find((entry) => entry["id"] === suiteId);
      if (!suite) return json(route, 404, { message: "suite not found" });
      if (suffix === "/cases" && method === "PUT") {
        const revision = `rev-${state.nextCase + 1}`;
        suite["datasetRevision"] = revision;
        suite["updatedAt"] = 1_760_000_001_000;
        const cases = freezeCases(
          state,
          suiteId,
          revision,
          (body["cases"] as EvalCaseSeed[] | undefined) ?? [],
        );
        return json(route, 200, cases);
      }
      if (suffix === "/cases" && method === "GET") {
        return json(route, 200, state.cases[suiteId] ?? []);
      }
      if (suffix === "/run" && method === "POST") {
        const run = runSuite(state, suiteId);
        return run
          ? json(route, 200, run)
          : json(route, 404, { message: "suite not found" });
      }
      if (suffix === "/runs" && method === "GET") {
        return json(
          route,
          200,
          state.runs.filter((entry) => entry["suiteId"] === suiteId),
        );
      }
      return json(route, 200, suite);
    }

    return json(route, 200, {});
  });

  return { base, state };
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

async function seedEvalSuite(
  page: Page,
  api: Set2Api,
): Promise<{ suiteId: string; runId: string }> {
  await openApp(page, "/chat");
  const seeded = await page.evaluate(async (base) => {
    const post = (path: string, body: unknown) =>
      fetch(`${base}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }).then((response) => response.json());
    const put = (path: string, body: unknown) =>
      fetch(`${base}${path}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }).then((response) => response.json());

    const suite = await post("/evals", {
      title: "Support triage",
      targetKind: "agent",
      targetId: "support-agent",
    });
    await put(`/evals/${suite.id}/cases`, {
      cases: [
        { input: "Where is my refund?", expected: "refund", output: "refund" },
        { input: "Cancel my subscription", expected: "cancel", output: "billing" },
        { input: "Change my address", expected: "account", output: "account" },
        { input: "When does it ship?", expected: "shipping", output: "shipping" },
      ],
    });
    const run = await post(`/evals/${suite.id}/run`, {});
    return { suiteId: suite.id as string, runId: run.id as string };
  }, HARNESS_API_BASE);
  expect(api.state.suites.length).toBe(1);
  expect(api.state.runs.length).toBe(1);
  return seeded;
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
  });
}

/** Write a re-verification screenshot into the SAA-4131 evidence folder. */
async function screenshot4131(page: Page, name: string): Promise<void> {
  await mkdir(SAA_4131_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SAA_4131_SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
  });
}

const TRANSCRIPT_SELECTOR = ".agent-chat .chat-conversation__transcript";

/**
 * Whether the transcript's trailing projection (decision + plan) is scrolled
 * into view: the scroll container sits at its bottom within a couple of pixels.
 */
function transcriptAtTail(page: Page, tolerance = 3): Promise<boolean> {
  return page.evaluate(
    ([selector, tol]) => {
      const transcript = document.querySelector(
        selector as string,
      ) as HTMLElement | null;
      if (!transcript) return false;
      return (
        transcript.scrollHeight - transcript.clientHeight - transcript.scrollTop <=
        (tol as number)
      );
    },
    [TRANSCRIPT_SELECTOR, tolerance] as const,
  );
}

/**
 * The `scrollTranscriptToTail` fix runs on two `requestAnimationFrame`s after
 * the decisions/plan signals resolve, so wait for the bottom to settle.
 */
async function waitForTranscriptTail(page: Page): Promise<void> {
  await page.locator(`${TRANSCRIPT_SELECTOR}`).waitFor({ state: "visible" });
  await expect
    .poll(() => transcriptAtTail(page), {
      message: "transcript auto-scrolls to the trailing projection",
      timeout: 10_000,
    })
    .toBe(true);
}

/** Geometry of the plan table relative to the transcript scroll viewport. */
function planWithinTranscript(page: Page): Promise<{
  planTop: number;
  planBottom: number;
  viewTop: number;
  viewBottom: number;
} | null> {
  return page.evaluate((selector) => {
    const transcript = document.querySelector(selector) as HTMLElement | null;
    const plan = document.querySelector(
      '[data-testid="chat-plan-table"]',
    ) as HTMLElement | null;
    if (!transcript || !plan) return null;
    const view = transcript.getBoundingClientRect();
    const box = plan.getBoundingClientRect();
    return {
      planTop: box.top,
      planBottom: box.bottom,
      viewTop: view.top,
      viewBottom: view.bottom,
    };
  }, TRANSCRIPT_SELECTOR);
}

test.describe("phase-2 set 2 plugin gating", () => {
  const gated: Array<{
    name: string;
    path: string;
    token: PluginKey;
    testId: string;
  }> = [
    { name: "evals", path: "/evals", token: "evals", testId: "evals-page" },
    {
      name: "providers",
      path: "/providers",
      token: "providers",
      testId: "providers-list",
    },
    {
      name: "runners",
      path: "/runners",
      token: "runners",
      testId: "runners-list",
    },
    {
      name: "usage/cost",
      path: "/usage",
      token: "cost",
      testId: "usage-cost-page",
    },
    {
      name: "workflow editor",
      path: "/studio/workflows",
      token: "workflows",
      testId: "studio-workflows-page",
    },
    {
      name: "workspaces",
      path: "/workspaces",
      token: "workspaces",
      testId: "workspaces-page",
    },
  ];

  for (const screen of gated) {
    test(`${screen.name} leaves the route when its plugin is disabled`, async ({
      page,
    }) => {
      await installSet2Api(page, { [screen.token]: false });
      await openApp(page, screen.path);

      await expect(page).toHaveURL(/\/chat(?:\/|$)/);
      expect(new URL(page.url()).pathname.startsWith("/chat")).toBe(true);
      await expect(
        page.locator(`[data-testid="${screen.testId}"]`),
      ).toHaveCount(0);
    });
  }
});

test.describe("providers and runners screens", () => {
  test("renders the provider catalog cards and settings", async ({ page }) => {
    await installSet2Api(page);
    await openApp(page, "/providers");

    await expect(page.locator('[data-testid="providers-list"]')).toBeVisible();
    await expect(page.locator('[data-testid="provider-openai"]')).toBeVisible();
    await expect(page.locator('[data-testid="provider-openai"]')).toContainText(
      "gpt-5-mini",
    );
    await expect(
      page.locator('[data-testid="provider-anthropic"]'),
    ).toBeVisible();
    await screenshot(page, "providers");
  });

  test("renders the runner registry cards", async ({ page }) => {
    await installSet2Api(page);
    await openApp(page, "/runners");

    await expect(page.locator('[data-testid="runners-list"]')).toBeVisible();
    await expect(page.locator('[data-testid="runner-local"]')).toContainText(
      "Local process",
    );
    await expect(page.locator('[data-testid="runner-docker"]')).toBeVisible();
    await screenshot(page, "runners");
  });
});

test.describe("usage and cost screen", () => {
  test("renders seeded cost rows, attribution and provider limits", async ({
    page,
  }) => {
    await installSet2Api(page);
    await openApp(page, "/usage");

    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="usage-cost-calls"]')).toContainText(
      "3",
    );
    await expect(
      page.locator('[data-testid="usage-cost-attribution"]'),
    ).toContainText("project-1");
    await expect(
      page.locator('[data-testid="usage-cost-row-project-1-openai-gpt-5-mini"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-empty"]'),
    ).toHaveCount(0);
    await screenshot(page, "usage-cost");
  });
});

test.describe("evals screens", () => {
  test("seeds a suite through REST and renders suite, run and results", async ({
    page,
  }) => {
    const api = await installSet2Api(page);
    const seeded = await seedEvalSuite(page, api);

    await openApp(page, `/evals/${seeded.suiteId}`);
    await expect(page.locator('[data-testid="evals-page"]')).toBeVisible();
    await expect(
      page.locator(`[data-testid="evals-suite-${seeded.suiteId}"]`),
    ).toBeVisible();
    await expect(page.locator('[data-testid="evals-tiles"]')).toBeVisible();
    await expect(
      page.locator(`[data-testid="evals-run-${seeded.runId}"]`),
    ).toBeVisible();
    await screenshot(page, "evals-suites");

    await openApp(page, `/evals/runs/${seeded.runId}`);
    await expect(page.locator('[data-testid="eval-run-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-run-cases"]')).toContainText(
      "3 pass",
    );
    await expect(page.locator('[data-testid="eval-case-trace"]')).toBeVisible();
    await screenshot(page, "evals-run");

    await openApp(page, `/evals/runs/${seeded.runId}/results`);
    await expect(
      page.locator('[data-testid="eval-results-page"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="eval-results-comparison"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="eval-failing-case-2"]')).toBeVisible();
    await screenshot(page, "evals-results");
  });

  test("runs a prompt comparison and renders the variant matrix", async ({
    page,
  }) => {
    const api = await installSet2Api(page);
    const seeded = await seedEvalSuite(page, api);

    await openApp(
      page,
      `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
    );
    await expect(page.locator('[data-testid="prompt-eval-page"]')).toBeVisible();
    await page.locator('[data-testid="prompt-eval-run"]').click();
    await expect(
      page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="prompt-eval-case"]'),
    ).toBeVisible();
    await screenshot(page, "evals-prompt");
  });
});

test.describe("chat decisions screen", () => {
  test("renders the pending decision and the durable plan inline in the transcript", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installChatFixtureRoutes(page);
    await openApp(page, "/chat/chat-fixture");

    const transcript = page
      .locator(".agent-chat .chat-conversation__transcript")
      .first();

    // The rich decision card is projected inside the transcript scroll region,
    // not a separate right column.
    await expect(
      transcript.locator('[data-testid="chat-decisions"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="chat-decisions-count"]'),
    ).toContainText("1");
    await expect(
      page.locator('[data-testid="chat-decision-terminal-question-fixture"]'),
    ).toContainText("Which environment should the harness target?");
    await expect(
      page.locator('[data-testid="chat-decision-terminal-question-fixture"]'),
    ).toContainText("Safe rehearsal target.");
    await expect(
      page.locator('[data-testid="chat-decision-option-terminal-question-fixture-0"]'),
    ).toBeVisible();

    // The durable `todo_write` result renders the prioritized plan table in the
    // same transcript scroll region.
    const planTable = transcript.locator('[data-testid="chat-plan-table"]');
    await expect(planTable).toBeVisible();
    await expect(
      page.locator('[data-testid="chat-plan-count"]'),
    ).toContainText("3");
    const expectedStatuses = ["completed", "in_progress", "pending"];
    for (let index = 0; index < expectedStatuses.length; index += 1) {
      await expect(
        page.locator(`[data-testid="chat-plan-step-${index}"]`),
      ).toHaveAttribute("data-status", expectedStatuses[index]);
    }
    await expect(
      page.locator('[data-testid="chat-plan-step-0"]'),
    ).toContainText("Inspect the workspace");
    await expect(
      page.locator('[data-testid="chat-plan-step-2"]'),
    ).toContainText("Run the checks");
    await expect(page.locator('[data-testid="chat-plan-empty"]')).toHaveCount(0);

    // Bring the trailing plan steps into the captured transcript viewport.
    await transcript.evaluate((element) => {
      (element as HTMLElement).scrollTop = (element as HTMLElement).scrollHeight;
    });
    await page.waitForTimeout(150);
    await screenshot(page, "chat-decisions");
  });
});

// ---------------------------------------------------------------------------
// SAA-4131 — re-verify the SAA-4126 FAIL fixes against the rebuilt client.
// ---------------------------------------------------------------------------
//
// D1: plan-table header/number cells and the DECISIONS heading now use the
//     text-secondary token (AA on white). D2: the chat page auto-scrolls the
//     transcript to the trailing decision/plan projection on load. D3: the
//     shell renders a mobile inspector toggle + overlay drawer below 768px.
test.describe("chat decisions fixes (SAA-4131)", () => {
  // The Graph tab is involvement-gated (SAA-4566); this fixture is a normal
  // session, so its drawer offers the four always-available tabs.
  const INSPECTOR_TABS = ["run", "files", "usage", "decisions"] as const;
  const TAB_NAMES: Record<(typeof INSPECTOR_TABS)[number], string> = {
    run: "Run",
    files: "Files",
    usage: "Usage",
    decisions: "Decisions",
  };

  for (const scheme of ["light", "dark"] as const) {
    test(`auto-scrolls the transcript to the plan tail on load at 1440 (${scheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1440, height: 900 });
      await installSet2Api(page);
      await installChatFixtureRoutes(page);
      await openApp(page, `/chat/${CHAT_FIXTURE_ID}`);

      await expect(
        page.locator('[data-testid="chat-decisions"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="chat-plan-table"]'),
      ).toBeVisible();
      await waitForTranscriptTail(page);

      // D2 — the plan header, count and every row sit inside the transcript
      // viewport without the user scrolling (the decision card may clip top).
      const geo = await planWithinTranscript(page);
      if (!geo) {
        throw new Error("plan table and transcript are not rendered");
      }
      expect(geo.planTop).toBeGreaterThanOrEqual(geo.viewTop - 1);
      expect(geo.planBottom).toBeLessThanOrEqual(geo.viewBottom + 1);
      await expect(
        page.locator('[data-testid="chat-plan-count"]'),
      ).toContainText("3");
      for (let index = 0; index < 3; index += 1) {
        await expect(
          page.locator(`[data-testid="chat-plan-step-${index}"]`),
        ).toBeVisible();
      }

      await mkdir(SAA_4131_EVIDENCE_DIR, { recursive: true });
      await writeFile(
        resolve(SAA_4131_EVIDENCE_DIR, `tail-geometry-1440-${scheme}.json`),
        JSON.stringify(
          {
            scheme,
            viewport: { width: 1440, height: 900 },
            atTail: await transcriptAtTail(page),
            plan: geo,
            planCount: await page
              .locator('[data-testid="chat-plan-count"]')
              .innerText(),
          },
          null,
          2,
        ),
      );

      await screenshot4131(page, `chat-1440-${scheme}`);
    });
  }

  test("opens the mobile inspector drawer with its available tabs and closes it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installChatFixtureRoutes(page);
    await openApp(page, `/chat/${CHAT_FIXTURE_ID}`);

    const toggle = page.locator('[data-testid="inspector-toggle"]');
    const shell = page.locator('[data-testid="harness-shell"]');
    const inspector = page.locator('[data-testid="chat-inspector"]');

    // Below 768px the inspector stays out of the layout until the opener runs.
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(inspector).toBeHidden();

    const closedScan = await runAxe(page);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(shell).toHaveClass(/harness-shell--inspector-drawer-open/);
    await expect(inspector).toBeVisible();
    await expect(
      page.locator(".harness-shell__inspector-backdrop"),
    ).toBeVisible();

    for (const tab of INSPECTOR_TABS) {
      const button = page.getByRole("tab", { name: TAB_NAMES[tab] });
      await expect(button).toBeVisible();
      await button.click();
      await expect(button).toHaveAttribute("aria-selected", "true");
    }

    await page.locator('[data-testid="chat-inspector-tab-decisions"]').click();
    await expect(
      page.locator(
        '[data-testid="chat-inspector-decision-terminal-question-fixture"]',
      ),
    ).toContainText("Which environment should the harness target?");

    // Opening the drawer must not introduce axe violations, and its scrollable
    // region must stay keyboard-accessible (no scrollable-region-focusable).
    const openScan = await runAxe(page);
    const introduced = newViolationsVersus(closedScan, openScan);
    const scrollable = openScan.filter(
      (violation) => violation.id === "scrollable-region-focusable",
    );
    await mkdir(SAA_4131_EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(SAA_4131_EVIDENCE_DIR, "mobile-drawer-axe-390-light.json"),
      JSON.stringify({ closedScan, openScan, introduced, scrollable }, null, 2),
    );
    expect(introduced, JSON.stringify(introduced, null, 2)).toEqual([]);
    expect(scrollable, JSON.stringify(scrollable, null, 2)).toEqual([]);

    await screenshot4131(page, "chat-390-drawer");

    // Close via the labelled close button.
    await page.locator(".harness-shell__inspector-drawer-close").click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(inspector).toBeHidden();
    await expect(shell).not.toHaveClass(
      /harness-shell--inspector-drawer-open/,
    );

    // Reopen and dismiss via the backdrop.
    await toggle.click();
    await expect(inspector).toBeVisible();
    await page
      .locator(".harness-shell__inspector-backdrop")
      .click({ position: { x: 10, y: 400 } });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(inspector).toBeHidden();

    // Empty-state parity inside the drawer on a session with no durable data.
    await openApp(page, "/chat/empty-fixture");
    await expect(toggle).toBeVisible();
    await toggle.click();
    await page.locator('[data-testid="chat-inspector-tab-run"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-run-decisions-empty"]'),
    ).toBeVisible();
    await page.locator('[data-testid="chat-inspector-tab-files"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-files-empty"]'),
    ).toBeVisible();
    await page.locator('[data-testid="chat-inspector-tab-decisions"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-decisions-empty"]'),
    ).toBeVisible();
  });

  test("/chat (no id) keeps the inspector empty states with board on and omits it with board off", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Board disabled (default fixture): no inspector is mounted at all.
    await installSet2Api(page);
    await openApp(page, "/chat");
    await page.waitForURL(/\/chat\/[^/]+$/);
    await expect(page.locator('[data-testid="chat-inspector"]')).toHaveCount(0);

    // Board enabled: the inspector mounts with honest empty states.
    await installBoardPlugin(page);
    await openApp(page, "/chat");
    await page.waitForURL(/\/chat\/[^/]+$/);
    await expect(page.locator('[data-testid="chat-inspector"]')).toBeVisible();
    await page.locator('[data-testid="chat-inspector-tab-run"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-run-decisions-empty"]'),
    ).toBeVisible();
    await page.locator('[data-testid="chat-inspector-tab-files"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-files-empty"]'),
    ).toBeVisible();
    await page.locator('[data-testid="chat-inspector-tab-decisions"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-decisions-empty"]'),
    ).toBeVisible();
    expect(await duplicateIds(page)).toEqual([]);
  });
});

test.describe("chat inspector (SAA-4125)", () => {
  type InspectorTab = "run" | "graph" | "files" | "usage" | "decisions";
  const TAB_NAMES: Record<InspectorTab, string> = {
    run: "Run",
    graph: "Graph",
    files: "Files",
    usage: "Usage",
    decisions: "Decisions",
  };

  // The Graph tab is gated by involvement (SAA-4566), not the board plugin:
  // a normal conversation offers only Run/Files/Usage/Decisions with Run as the
  // default tab, and renders neither the graph panel nor the workflow panel.
  const NORMAL_TABS = ["run", "files", "usage", "decisions"] as const;

  test("normal session shows Run/Files/Usage/Decisions but no Graph tab or workflow panel", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installChatFixtureRoutes(page);
    await openApp(page, `/chat/${CHAT_FIXTURE_ID}`);

    await expect(page.locator('[data-testid="chat-inspector"]')).toBeVisible();
    // The default tab is Run, not Graph.
    await expect(
      page.locator('[data-testid="chat-inspector-tab-run"]'),
    ).toHaveAttribute("aria-selected", "true");

    for (const tab of NORMAL_TABS) {
      const button = page.getByRole("tab", { name: TAB_NAMES[tab] });
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute(
        "data-testid",
        `chat-inspector-tab-${tab}`,
      );
      await button.click();
      await expect(button).toHaveAttribute("aria-selected", "true");
    }

    // No graph affordance of any kind for an uninvolved session.
    await expect(
      page.locator('[data-testid="chat-inspector-tab-graph"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid="chat-inspector-graph"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid="chat-run-graph-link"]'),
    ).toHaveCount(0);
    // The workflow panel toggle is only mounted for involved sessions.
    await expect(page.locator("ngx-harness-workflow-panel")).toHaveCount(0);

    // Run: the recent decision row from the terminal interaction.
    await page.locator('[data-testid="chat-inspector-tab-run"]').click();
    await expect(
      page.locator(
        '[data-testid="chat-inspector-run-decision-terminal-question-fixture"]',
      ),
    ).toContainText("Which environment should the harness target?");

    // Files: the changed file derived from the JSON-encoded durable call.
    await page.locator('[data-testid="chat-inspector-tab-files"]').click();
    const changed = page.locator('[data-testid="chat-inspector-file-0"]');
    await expect(changed).toContainText("src/app.ts");
    await expect(changed).toContainText("+1");
    await expect(changed).toContainText("-1");
    await expect(
      page.locator('[data-testid="chat-inspector-files-empty"]'),
    ).toHaveCount(0);

    // Usage: the session cost + token split from the totals fixture.
    await page.locator('[data-testid="chat-inspector-tab-usage"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-tokens"]'),
    ).toBeVisible();
    const usagePanel = page.locator('[data-testid="chat-inspector"]');
    await expect(usagePanel).toContainText("1.57");
    await expect(usagePanel).toContainText("1200");
    await expect(usagePanel).toContainText("3400");

    // Decisions: the full terminal interaction list.
    await page.locator('[data-testid="chat-inspector-tab-decisions"]').click();
    await expect(
      page.locator(
        '[data-testid="chat-inspector-decision-terminal-question-fixture"]',
      ),
    ).toContainText("Which environment should the harness target?");
    expect(await duplicateIds(page)).toEqual([]);
    await screenshot(page, "chat-inspector-normal-no-graph");
  });

  test("involved session offers and selects the Graph tab and mounts the workflow panel", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installInvolvedFixtureRoutes(page);
    await openApp(page, `/chat/${INVOLVED_FIXTURE_ID}`);

    await expect(page.locator('[data-testid="chat-inspector"]')).toBeVisible();
    // Even when the Graph tab is offered, Run stays the default.
    await expect(
      page.locator('[data-testid="chat-inspector-tab-run"]'),
    ).toHaveAttribute("aria-selected", "true");

    const graphTab = page.locator('[data-testid="chat-inspector-tab-graph"]');
    await expect(graphTab).toBeVisible();
    await graphTab.click();
    await expect(graphTab).toHaveAttribute("aria-selected", "true");
    await expect(
      page.locator('[data-testid="chat-inspector-graph"]'),
    ).toBeVisible();
    const graphLink = page.locator('[data-testid="chat-run-graph-link"]');
    await expect(graphLink).toBeVisible();
    await expect(graphLink).toHaveAttribute("href", "/graph");

    // The chat toolbar workflow panel is mounted only for involved sessions.
    await expect(page.locator("ngx-harness-workflow-panel")).toHaveCount(1);
    await screenshot(page, "chat-inspector-involved-graph");
  });

  test("positive server graph signal marks an empty-log session involved", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installServerInvolvedFixtureRoutes(page);
    await openApp(page, `/chat/${SERVER_INVOLVED_FIXTURE_ID}`);

    await expect(page.locator('[data-testid="chat-inspector"]')).toBeVisible();
    // Run remains the default even when the server signal marks the session
    // involved; the Graph tab is added, not selected by default.
    await expect(
      page.locator('[data-testid="chat-inspector-tab-run"]'),
    ).toHaveAttribute("aria-selected", "true");

    const graphTab = page.locator('[data-testid="chat-inspector-tab-graph"]');
    await expect(graphTab).toBeVisible();
    await graphTab.click();
    await expect(graphTab).toHaveAttribute("aria-selected", "true");
    await expect(
      page.locator('[data-testid="chat-inspector-graph"]'),
    ).toBeVisible();
    const graphLink = page.locator('[data-testid="chat-run-graph-link"]');
    await expect(graphLink).toBeVisible();
    await expect(graphLink).toHaveAttribute("href", "/graph");

    // The workflow panel mounts for the involved session and keeps its six
    // tabs (positive coverage moved off the normal live session).
    await expect(page.locator("ngx-harness-workflow-panel")).toHaveCount(1);
    const workflowToggle = page.locator(".harness-workflow__toggle");
    await expect(workflowToggle).toBeVisible();
    await workflowToggle.click();
    await expect(
      page.locator('.harness-workflow[role="complementary"]'),
    ).toBeVisible();
    const labels = await page
      .locator('.harness-workflow__tab[role="tab"]')
      .allInnerTexts();
    for (const expected of [
      "Plan",
      "Goal",
      "Schedule",
      "Permission",
      "Jobs",
      "Team",
    ]) {
      expect(labels.join(" ")).toContain(expected);
    }
    await page
      .locator('.harness-workflow__tab[role="tab"]', { hasText: "Jobs" })
      .click();
    await screenshot(page, "chat-inspector-server-involved-graph");
  });

  test("shows honest empty states for a session with no durable data", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await openApp(page, "/chat/empty-fixture");

    await expect(page.locator('[data-testid="chat-inspector"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="chat-inspector-tab-graph"]'),
    ).toHaveCount(0);

    await page.locator('[data-testid="chat-inspector-tab-run"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-run-decisions-empty"]'),
    ).toBeVisible();

    await page.locator('[data-testid="chat-inspector-tab-files"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-files-empty"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="chat-inspector-file-0"]')).toHaveCount(0);

    await page.locator('[data-testid="chat-inspector-tab-decisions"]').click();
    await expect(
      page.locator('[data-testid="chat-inspector-decisions-empty"]'),
    ).toBeVisible();
    await expect(
      page.locator(
        '[data-testid="chat-inspector-decision-terminal-question-fixture"]',
      ),
    ).toHaveCount(0);
  });

  test("shows the model and session cost in the composer meta", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installChatFixtureRoutes(page);
    await openApp(page, `/chat/${CHAT_FIXTURE_ID}`);

    await expect(
      page.locator('[data-testid="chat-composer-meta"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="chat-composer-model"]'),
    ).toContainText("deepseek-chat");
    await expect(
      page.locator('[data-testid="chat-composer-session-cost"]'),
    ).toContainText("1.57");
  });
});

test.describe("session settings (SAA-4566)", () => {
  test("shows project/workspace/task scope and non-secret settings, never secret values", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installScopedSessionFixture(page);
    await openApp(page, `/chat/${SCOPED_FIXTURE_ID}`);

    // Session state exists (project/workspace/task + settings), so the panel
    // toggle and panel mount.
    const panelToggle = page.locator(".harness-session-panel__toggle");
    await expect(panelToggle).toHaveCount(1);
    await expect(panelToggle).toBeVisible();
    await expect(panelToggle).toHaveAttribute("aria-expanded", "false");
    await panelToggle.click();
    await expect(panelToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".harness-session-panel")).toBeVisible();
    const settings = page.locator('[data-testid="session-settings"]');
    await expect(settings).toBeVisible();
    await expect(settings).toContainText("project-acme");
    await expect(settings).toContainText("workspace-main");
    await expect(settings).toContainText("task-42");
    // Safe allowlisted settings render, so the secret filter is not over-broad.
    await expect(settings).toContainText("Scoped label");
    await expect(settings).toContainText("deepseek-chat");
    await expect(settings).toContainText("high");
    await expect(settings.locator('[data-setting="label"]')).toHaveCount(1);
    await expect(settings.locator('[data-setting="model"]')).toHaveCount(1);
    await expect(settings.locator('[data-setting="priority"]')).toHaveCount(1);
    // Secret-bearing keys never surface, raw or masked, in this section.
    await expect(settings).not.toContainText("SENTINEL");
    await expect(settings).not.toContainText("super-secret-value");
    await expect(settings).not.toContainText("••••••••");
    for (const key of [
      "apiKey",
      "sshKey",
      "pinCode",
      "seedPhrase",
      "env",
      "headers",
    ]) {
      await expect(settings.locator(`[data-setting="${key}"]`)).toHaveCount(0);
    }
    await screenshot(page, "session-settings-scoped");
  });

  test("is absent for a normal session with no project, workspace, task or settings", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installChatFixtureRoutes(page);
    await openApp(page, `/chat/${CHAT_FIXTURE_ID}`);

    // N4: an idle normal session with no session state renders no session
    // panel toggle, no session panel, and no session-settings surface.
    await expect(page.locator(".harness-session-panel__toggle")).toHaveCount(0);
    await expect(page.locator(".harness-session-panel")).toHaveCount(0);
    await expect(
      page.locator('[data-testid="session-settings"]'),
    ).toHaveCount(0);
    await expect(page.locator(".harness-workflow__toggle")).toHaveCount(0);
  });

  test("shows the panel toggle for a session whose only state is session settings", async ({
    page,
  }) => {
    const sessionId = "chat-settings-only-fixture";
    await installSet2Api(page);
    await installBoardPlugin(page);
    await page.route(`**/harness-api/sessions/${sessionId}`, (route) =>
      json(route, 200, {
        sessionId,
        title: "Settings-only fixture",
        model: "deepseek-chat",
        status: "idle",
        settings: { priority: "high" },
        createdAt: "2026-01-02T00:00:00.000Z",
        updatedAt: "2026-01-02T00:01:00.000Z",
      }),
    );
    await page.route(`**/harness-api/sessions/${sessionId}/events`, (route) =>
      json(route, 200, []),
    );
    await page.route(`**/harness-api/sessions/${sessionId}/graph`, (route) =>
      json(route, 200, graphSignal(sessionId, false)),
    );
    await openApp(page, `/chat/${sessionId}`);

    const panelToggle = page.locator(".harness-session-panel__toggle");
    await expect(panelToggle).toHaveCount(1);
    await expect(panelToggle).toBeVisible();
    await panelToggle.click();
    await expect(page.locator(".harness-session-panel")).toBeVisible();
    const settings = page.locator('[data-testid="session-settings"]');
    await expect(settings).toBeVisible();
    await expect(settings).toContainText("priority");
    await expect(settings).toContainText("high");
  });
});

test.describe("session context selectors (SAA-4566 N5/N12)", () => {
  const WORKSPACES = [
    { workspaceId: "ws-alpha", path: "/workspaces/alpha", title: "Alpha workspace" },
    { workspaceId: "ws-beta", path: "/workspaces/beta", title: "Beta workspace" },
  ];
  const PROJECTS = [
    { id: "proj-alpha", name: "Alpha project", key: "ALP" },
    { id: "proj-beta", name: "Beta project", key: "BET" },
  ];

  async function routeScopeOptions(
    page: Page,
    options: {
      workspaces?: typeof WORKSPACES;
      projects?: typeof PROJECTS;
      delayMs?: number;
    } = {},
  ): Promise<void> {
    const workspaces = options.workspaces ?? WORKSPACES;
    const projects = options.projects ?? PROJECTS;
    await page.route(/\/harness-api\/workspaces(?:\?.*)?$/, async (route) => {
      if (options.delayMs) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, options.delayMs));
      }
      return json(route, 200, workspaces);
    });
    await page.route(/\/harness-api\/projects(?:\?.*)?$/, async (route) => {
      if (options.delayMs) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, options.delayMs));
      }
      return json(route, 200, projects);
    });
  }

  async function installSessionContextFixture(
    page: Page,
    sessionId: string,
    row: Record<string, unknown>,
  ): Promise<Array<Record<string, unknown>>> {
    const contextWrites: Array<Record<string, unknown>> = [];
    await page.route(
      new RegExp(`/harness-api/sessions/${sessionId}$`),
      (route) => json(route, 200, row),
    );
    await page.route(
      new RegExp(`/harness-api/sessions/${sessionId}/events$`),
      (route) => json(route, 200, []),
    );
    await page.route(
      new RegExp(`/harness-api/sessions/${sessionId}/graph$`),
      (route) => json(route, 200, graphSignal(sessionId, false)),
    );
    await page.route(
      new RegExp(`/harness-api/sessions/${sessionId}/context$`),
      (route) => {
        const body = requestBody(route);
        contextWrites.push(body);
        return json(route, 200, {
          sessionId,
          scope: body["projectId"]
            ? "project"
            : body["workspaceId"]
              ? "workspace"
              : "none",
          ...(body["projectId"] ? { projectId: body["projectId"] } : {}),
          ...(body["workspaceId"] ? { workspaceId: body["workspaceId"] } : {}),
        });
      },
    );
    return contextWrites;
  }

  test("selects a bound workspace after async options resolve and persists changes", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await routeScopeOptions(page, { delayMs: 250 });
    const sessionId = "chat-bound-workspace";
    const writes = await installSessionContextFixture(page, sessionId, {
      sessionId,
      title: "Bound workspace session",
      model: "deepseek-chat",
      status: "idle",
      workspaceId: "ws-beta",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-02T00:01:00.000Z",
    });

    await openApp(page, `/chat/${sessionId}`);

    await expect(page.locator('[data-testid="chat-context-scope"]')).toHaveValue(
      "workspace",
    );
    const workspaceSelect = page.locator('[data-testid="chat-context-workspace"]');
    await expect(workspaceSelect).toBeVisible();
    await expect(workspaceSelect.locator("option")).toHaveCount(
      WORKSPACES.length + 1,
    );
    await expect(workspaceSelect).toHaveValue("ws-beta");
    await expect(workspaceSelect.locator("option:checked")).toContainText(
      "Beta workspace",
    );

    await workspaceSelect.selectOption("ws-alpha");
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual({ projectId: null, workspaceId: "ws-alpha" });
    await expect(workspaceSelect).toHaveValue("ws-alpha");
    await expect(workspaceSelect.locator("option:checked")).toContainText(
      "Alpha workspace",
    );
  });

  test("selects a bound project after async options resolve and persists changes", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await routeScopeOptions(page, { delayMs: 250 });
    const sessionId = "chat-bound-project";
    const writes = await installSessionContextFixture(page, sessionId, {
      sessionId,
      title: "Bound project session",
      model: "deepseek-chat",
      status: "idle",
      projectId: "proj-beta",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-02T00:01:00.000Z",
    });

    await openApp(page, `/chat/${sessionId}`);

    await expect(page.locator('[data-testid="chat-context-scope"]')).toHaveValue(
      "project",
    );
    const projectSelect = page.locator('[data-testid="chat-context-project"]');
    await expect(projectSelect).toBeVisible();
    await expect(projectSelect.locator("option")).toHaveCount(PROJECTS.length + 1);
    await expect(projectSelect).toHaveValue("proj-beta");
    await expect(projectSelect.locator("option:checked")).toContainText(
      "Beta project",
    );

    await projectSelect.selectOption("proj-alpha");
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual({ projectId: "proj-alpha", workspaceId: null });
    await expect(projectSelect).toHaveValue("proj-alpha");
    await expect(projectSelect.locator("option:checked")).toContainText(
      "Alpha project",
    );
  });

  test("keeps the placeholder selected when an unbound session has no scope options", async ({
    page,
  }) => {
    await installSet2Api(page);
    await installBoardPlugin(page);
    await routeScopeOptions(page, { workspaces: [], projects: [] });
    const sessionId = "chat-unbound";
    const writes = await installSessionContextFixture(page, sessionId, {
      sessionId,
      title: "Unbound session",
      model: "deepseek-chat",
      status: "idle",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-02T00:01:00.000Z",
    });

    await openApp(page, `/chat/${sessionId}`);
    await expect(page.locator('[data-testid="chat-context-scope"]')).toHaveValue(
      "none",
    );

    await page.locator('[data-testid="chat-context-scope"]').selectOption("project");
    const projectSelect = page.locator('[data-testid="chat-context-project"]');
    await expect(projectSelect).toBeVisible();
    await expect(projectSelect).toHaveValue("");
    await expect(projectSelect.locator("option")).toHaveCount(1);
    await expect(projectSelect.locator("option:checked")).toHaveAttribute(
      "value",
      "",
    );

    await page
      .locator('[data-testid="chat-context-scope"]')
      .selectOption("workspace");
    const workspaceSelect = page.locator('[data-testid="chat-context-workspace"]');
    await expect(workspaceSelect).toBeVisible();
    await expect(workspaceSelect).toHaveValue("");
    await expect(workspaceSelect.locator("option")).toHaveCount(1);
    await expect(workspaceSelect.locator("option:checked")).toHaveAttribute(
      "value",
      "",
    );
    expect(writes).toEqual([]);
  });
});

// SAA-4125 — inspector a11y/focus/id regression at desktop and mobile, both
// themes. "New violations" are measured against the same shell+inspector with a
// session that has no durable data, so carried shell findings cancel out and
// only findings introduced by the new transcript/plan/inspector surfaces count.
const CHAT_INSPECTOR_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
];

const CHAT_INSPECTOR_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4125-evidence",
);

for (const viewport of CHAT_INSPECTOR_VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test(`chat inspector a11y clean at ${viewport.name} ${scheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      // The Graph tab is involvement-gated (SAA-4566); these fixtures are
      // normal sessions, so only the four always-available tabs are scanned.
      const tabs = ["run", "files", "usage", "decisions"] as const;

      // Baseline: same route + shell + inspector, no durable data.
      await installSet2Api(page);
      await installBoardPlugin(page);
      await openApp(page, "/chat/empty-fixture");
      const baselineVisible = await inspectorVisible(page);
      if (viewport.width > 768) {
        expect(baselineVisible, "desktop inspector mounts").toBe(true);
      }
      const baseline = await axeForSurfaces(page, tabs, baselineVisible);

      // Target: the seeded fixture with the new surfaces.
      await installChatFixtureRoutes(page);
      await openApp(page, `/chat/${CHAT_FIXTURE_ID}`);
      // D1/D2 — wait for the trailing plan/decision projection to render and
      // for the two-rAF auto-scroll to settle so axe scans the real state with
      // the plan header cells in view (the SAA-4126 light findings).
      await page
        .locator('[data-testid="chat-decisions"]')
        .waitFor({ state: "visible" });
      await page
        .locator('[data-testid="chat-plan-table"]')
        .waitFor({ state: "visible" });
      await waitForTranscriptTail(page);
      const targetVisible = await inspectorVisible(page);
      if (viewport.width > 768) {
        expect(targetVisible, "desktop inspector mounts").toBe(true);
      }
      const target = await axeForSurfaces(page, tabs, targetVisible);

      const scopes = Object.keys(target) as Array<
        keyof typeof target & string
      >;
      const introduced: Array<Record<string, unknown>> = [];
      for (const scope of scopes) {
        for (const violation of newViolationsVersus(
          baseline[scope] ?? [],
          target[scope] ?? [],
        )) {
          introduced.push({ scope, ...violation });
        }
      }
      const scrollable = scopes.flatMap((scope) =>
        (target[scope] ?? []).filter(
          (violation) => violation.id === "scrollable-region-focusable",
        ),
      );

      await mkdir(CHAT_INSPECTOR_EVIDENCE_DIR, { recursive: true });
      await writeFile(
        resolve(
          CHAT_INSPECTOR_EVIDENCE_DIR,
          `axe-inspector-${viewport.name}-${scheme}.json`,
        ),
        JSON.stringify(
          {
            viewport,
            scheme,
            baselineVisible,
            targetVisible,
            baseline,
            target,
            introduced,
            scrollable,
          },
          null,
          2,
        ),
      );

      expect(await duplicateIds(page)).toEqual([]);
      expect(
        await overflowsHorizontally(page),
        `${viewport.name} ${scheme} horizontal overflow`,
      ).toBe(false);
      expect(
        scrollable,
        JSON.stringify(scrollable, null, 2),
      ).toEqual([]);
      expect(introduced, JSON.stringify(introduced, null, 2)).toEqual([]);
    });
  }
}

test.describe("workflow editor screen", () => {
  test("renders the palette and inspector for a workflow", async ({ page }) => {
    await installSet2Api(page);
    await openApp(page, "/studio/workflows");

    await expect(
      page.locator('[data-testid="studio-workflows-page"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="workflow-new"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-save"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-publish"]')).toBeVisible();
    await page.getByRole("button", { name: /Support triage/ }).click();
    await expect(page.locator('li[data-testid^="workflow-node-"]')).toHaveCount(4);
    for (const kind of ["trigger", "llm", "branch", "notify"]) {
      await expect(
        page.locator(`li[data-testid^="workflow-node-"][data-block-kind="${kind}"]`),
      ).toHaveCount(1);
    }
    await screenshot(page, "workflow-editor");
  });
});

test.describe("providers routing policy and model catalog", () => {
  test("renders the routing controls, catalog table and provider health", async ({
    page,
  }) => {
    await installSet2Api(page);
    await openApp(page, "/providers");

    await expect(page.locator('[data-testid="providers-list"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="provider-openai"] [data-testid="provider-health"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="providers-routing"]')).toBeVisible();
    await expect(page.locator('[data-testid="routing-primary"]')).toBeVisible();
    await expect(page.locator('[data-testid="routing-cheap"]')).toBeVisible();
    await expect(page.locator('[data-testid="routing-fallback"]')).toBeVisible();
    await expect(page.locator('[data-testid="providers-catalog"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="provider-model-openai-gpt-5-mini"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="provider-model-anthropic-claude-3-haiku"]'),
    ).toBeVisible();
    await screenshot(page, "providers");
  });

  test.describe("dark theme", () => {
    test.use({ colorScheme: "dark" });

    test("renders the provider catalog and routing policy in dark mode", async ({
      page,
    }) => {
      await installSet2Api(page);
      await openApp(page, "/providers");

      await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(1);
      await expect(page.locator('[data-testid="providers-list"]')).toBeVisible();
      await expect(page.locator('[data-testid="providers-routing"]')).toBeVisible();
      await screenshot(page, "providers-dark");
    });
  });
});

test.describe("runner registry health, registration and assignment", () => {
  test("registers a local runner and assigns a registered sandbox", async ({
    page,
  }) => {
    await installSet2Api(page);
    await openApp(page, "/runners");

    await expect(page.locator('[data-testid="runners-list"]')).toBeVisible();
    await expect(page.locator('[data-testid="runner-local"]')).toContainText(
      "Local process",
    );
    await expect(
      page.locator('[data-testid="runner-local-health"]'),
    ).toHaveAttribute("data-state", "healthy");
    await expect(page.locator('[data-testid="runner-local-auth"]')).toHaveAttribute(
      "data-state",
      "authenticated",
    );
    await expect(
      page.locator('[data-testid="runner-local-registration"]'),
    ).toHaveAttribute("data-state", "not-registered");

    await page.locator('[data-testid="runner-local-register"] button').click();
    await expect(
      page.locator('[data-testid="runner-local-registration"]'),
    ).toHaveAttribute("data-state", "registered");

    await expect(
      page.locator('[data-testid="runner-docker-registration"]'),
    ).toHaveAttribute("data-state", "registered");
    await page.locator('[data-testid="runner-docker-assign"] button').click();
    await expect(
      page.locator('[data-testid="runner-docker-assignment"]'),
    ).toHaveAttribute("data-state", "assigned");
    await screenshot(page, "runners");
  });
});

test.describe("usage charts, provider limits and budget controls", () => {
  test("renders charts, provider limits, attribution and persists a budget edit", async ({
    page,
  }) => {
    await installSet2Api(page);
    await openApp(page, "/usage");

    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="usage-cost-tiles"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-total-USD"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="usage-cost-calls"]')).toContainText(
      "3",
    );
    await expect(page.locator('[data-testid="usage-cost-budget"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-provider-limits"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-limit-openai"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-attribution"]'),
    ).toContainText("project-1");
    await screenshot(page, "usage-cost");

    await expect(
      page.locator('[data-testid="usage-budget-editor"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="usage-budget-limit"]')).toHaveValue(
      "500",
    );
    await expect(
      page.locator('[data-testid="usage-budget-cap-openai"]'),
    ).toBeVisible();

    await page.locator('[data-testid="usage-budget-limit"]').fill("800");
    await page.locator('[data-testid="usage-budget-save"]').click();
    await expect(page.locator('[data-testid="usage-budget-saved"]')).toContainText(
      /saved/i,
    );
    await expect(page.locator('[data-testid="usage-cost-budget"]')).toContainText(
      "800",
    );
    await screenshot(page, "usage-budget");
  });
});

// ---------------------------------------------------------------------------
// SAA-4201 (P9-A, parent SAA-3982) — usage + usage-cost slice on the frozen
// build. The build carries `usage-cost-drilldown`, `usage-cost-daily-stacked`
// and `usage-creator-mode` markers; the rows below add task/agent attribution
// across three days so the drill-down tree and the stacked-by-project series
// render real data instead of placeholder buckets.
// ---------------------------------------------------------------------------

const SAA_4201_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4201-evidence",
);

const USAGE_SLICE_COST_ROWS = [
  {
    id: "slice-1",
    projectId: "project-1",
    taskId: "task-1",
    agentId: "agent-1",
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 1200,
    outputTokens: 3400,
    totalCost: 0.62,
    currency: "USD",
    createdAt: "2026-01-02T03:04:05.000Z",
  },
  {
    id: "slice-2",
    projectId: "project-1",
    taskId: "task-1",
    agentId: "agent-2",
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 800,
    outputTokens: 2100,
    totalCost: 0.41,
    currency: "USD",
    createdAt: "2026-01-03T04:04:05.000Z",
  },
  {
    id: "slice-3",
    projectId: "project-1",
    taskId: "task-2",
    agentId: "agent-1",
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 300,
    outputTokens: 700,
    totalCost: 0.3,
    currency: "USD",
    createdAt: "2026-01-03T05:04:05.000Z",
  },
  {
    id: "slice-4",
    projectId: "project-2",
    taskId: "task-3",
    agentId: "agent-3",
    provider: "anthropic",
    model: "claude-3-haiku",
    inputTokens: 400,
    outputTokens: 900,
    totalCost: 0.18,
    currency: "USD",
    createdAt: "2026-01-04T05:04:05.000Z",
  },
];

const USAGE_SLICE_CREATOR_REQUEST = {
  id: "creator-req-1",
  prompt: "Add a Jira intake connector",
  action: "install",
  status: "preview",
  plan: {
    version: 1,
    action: "install",
    pluginName: "harness-jira-intake",
    sourceKind: "scaffold",
    summary: "Scaffold a Jira intake connector plugin",
    steps: [
      { id: "step-1", title: "Scaffold the plugin package" },
      { id: "step-2", title: "Wire the Jira webhook route" },
    ],
    risks: [],
    secretReferences: ["JIRA_API_TOKEN"],
    createdAt: 1_760_000_000_000,
    planHash: "hash-fixture",
  },
  preview: {
    pluginName: "harness-jira-intake",
    version: "0.1.0",
    sourceKind: "scaffold",
    baseState: "not-installed",
    files: [],
    fileCount: 3,
    truncated: false,
    secretScan: { found: false, kinds: [], secretReferences: [] },
    summary: "3 files would be created",
    generatedAt: 1_760_000_000_000,
  },
  diff: {
    base: "not-installed",
    action: "install",
    entries: [],
    added: 3,
    removed: 0,
    changed: 0,
    truncated: false,
    summary: "3 files added",
    generatedAt: 1_760_000_000_000,
  },
  createdAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
};

async function installUsageSliceApi(
  page: Page,
  creatorRequests: Array<Record<string, unknown>>,
): Promise<Set2Api> {
  const api = await installSet2Api(page, {}, { creatorRequests });
  // Registered after the set-2 fixture so it takes precedence and the drill-down
  // gets real task/agent attribution across three days.
  await page.route("**/harness-api/ai/cost**", (route) =>
    json(route, 200, USAGE_SLICE_COST_ROWS),
  );
  return api;
}

test.describe("SAA-4201 usage cost drill-down, stacked and creator mode", () => {
  test("renders drill-down, daily stacked, per-project/model breakdown and budget", async ({
    page,
  }) => {
    await installUsageSliceApi(page, []);
    await openApp(page, "/usage");

    await expect(page.locator('[data-testid="usage-cost-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="usage-cost-tiles"]')).toBeVisible();

    await expect(
      page.locator('[data-testid="usage-cost-by-project"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-project-project-1"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-project-project-2"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="usage-cost-by-model"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-model-gpt-5-mini"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-cost-model-claude-3-haiku"]'),
    ).toBeVisible();

    // Stacked-by-project: one column per distinct day (2026-01-02..04).
    await expect(
      page.locator('[data-testid="usage-cost-daily-stacked"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid^="usage-cost-stacked-"]'),
    ).toHaveCount(3);

    // Drill-down project -> task -> agent, expanding real attribution rows.
    await expect(
      page.locator('[data-testid="usage-cost-drilldown"]'),
    ).toBeVisible();
    await page
      .locator('[data-testid="usage-cost-drill-project-project-1"] > summary')
      .click();
    await expect(
      page.locator('[data-testid="usage-cost-drill-task-project-1-task-1"]'),
    ).toBeVisible();
    await page
      .locator('[data-testid="usage-cost-drill-task-project-1-task-1"] > summary')
      .click();
    await expect(
      page.locator(
        '[data-testid="usage-cost-drill-agent-project-1-task-1-agent-1"]',
      ),
    ).toBeVisible();
    await expect(
      page.locator(
        '[data-testid="usage-cost-drill-agent-project-1-task-1-agent-2"]',
      ),
    ).toBeVisible();

    await expect(page.locator('[data-testid="usage-cost-budget"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-guardrail-hard-stop"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-guardrail-ask-first"]'),
    ).toBeVisible();

    await mkdir(SAA_4201_EVIDENCE_DIR, { recursive: true });
    await page.screenshot({
      path: resolve(SAA_4201_EVIDENCE_DIR, "usage-cost-slice-1440-light.png"),
      fullPage: true,
      animations: "disabled",
    });
  });

  test("creator mode shows plan/preview/gate for a seeded request", async ({
    page,
  }) => {
    const api = await installUsageSliceApi(page, [USAGE_SLICE_CREATOR_REQUEST]);
    await openApp(page, "/usage");

    await expect(
      page.locator('[data-testid="usage-creator-mode"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-creator-mode-status"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-creator-mode-plan"]'),
    ).toContainText("Scaffold a Jira intake connector plugin");
    await expect(
      page.locator('[data-testid="usage-creator-mode-preview"]'),
    ).toContainText("3 files would be created");
    await expect(
      page.locator('[data-testid="usage-creator-mode-gate"]'),
    ).toBeVisible();
    expect(
      api.base
        .creatorCalls()
        .some(
          (call) =>
            call.method === "GET" &&
            call.url.pathname.endsWith("/creator/requests"),
        ),
    ).toBe(true);

    await mkdir(SAA_4201_EVIDENCE_DIR, { recursive: true });
    await page.screenshot({
      path: resolve(SAA_4201_EVIDENCE_DIR, "usage-creator-mode-seeded.png"),
      fullPage: true,
      animations: "disabled",
    });
  });

  test("creator mode shows the honest empty state and /creator/requests returns an array (F1)", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(message.text());
    });

    const api = await installUsageSliceApi(page, []);
    await openApp(page, "/usage");

    await expect(
      page.locator('[data-testid="usage-creator-mode"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-creator-mode-empty"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="usage-creator-mode-plan"]'),
    ).toHaveCount(0);

    expect(
      api.base
        .creatorCalls()
        .some(
          (call) =>
            call.method === "GET" &&
            call.url.pathname.endsWith("/creator/requests"),
        ),
    ).toBe(true);
    expect(
      pageErrors.filter((message) =>
        /filter is not a function/.test(message),
      ),
    ).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("en/pt resolve usage harness.ai strings with no raw keys (F2)", async ({
    page,
  }) => {
    await installUsageSliceApi(page, []);
    await openApp(page, "/usage");
    const surface = page.locator('[data-testid="usage-cost-page"]');

    await expect(surface).toContainText("Usage and cost");
    await expect(surface).toContainText("Cost per project → task → agent");
    expect(await surface.innerText()).not.toContain("harness.ai.");

    // Toggle to pt through the app's own language switch.
    await page.locator("#harness-language-toggle").click();
    await expect(page.locator("#harness-language-toggle")).toContainText(
      "English",
    );
    // The cost page is OnPush; drive one interaction so change detection
    // re-runs the (impure) translate pipe against the freshly loaded pt bundle.
    await page.locator('[data-testid="usage-cost-scope-month"]').click();

    await expect(surface).toContainText("Uso e custo");
    await expect(surface).toContainText(
      "Custo por projeto → tarefa → agente",
    );
    await expect(surface).toContainText("Gasto diário por projeto");
    await expect(surface).toContainText("Por projeto");
    await expect(surface).toContainText("Por modelo");
    const ptText = await surface.innerText();
    expect(ptText).not.toContain("harness.ai.");
    // Real Portuguese, not the English fallback.
    expect(ptText).not.toContain("Usage and cost");
    expect(ptText).not.toContain("Daily spend by project");

    await mkdir(SAA_4201_EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(SAA_4201_EVIDENCE_DIR, "usage-i18n-pt.txt"),
      `toggle=${await page.locator("#harness-language-toggle").innerText()}\n\n${ptText}\n`,
    );
  });
});

const SAA_4201_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
] as const;

for (const viewport of SAA_4201_VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test(`usage axe clean at ${viewport.name} ${scheme} (SAA-4201)`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await installUsageSliceApi(page, []);
      await openApp(page, "/usage");
      await page
        .locator('[data-testid="usage-cost-budget"]')
        .scrollIntoViewIfNeeded();

      const violations = await runAxe(page);
      const colorContrast = newViolations(violations).filter(
        (violation) => violation.id === "color-contrast",
      );
      const scrollableFocus = violations.filter(
        (violation) => violation.id === "scrollable-region-focusable",
      );
      const duplicates = await duplicateIds(page);

      await mkdir(SAA_4201_EVIDENCE_DIR, { recursive: true });
      await writeFile(
        resolve(
          SAA_4201_EVIDENCE_DIR,
          `axe-usage-${viewport.name}-${scheme}.json`,
        ),
        JSON.stringify(
          { viewport, scheme, duplicates, colorContrast, scrollableFocus },
          null,
          2,
        ),
      );
      await page.screenshot({
        path: resolve(
          SAA_4201_EVIDENCE_DIR,
          `usage-axe-${viewport.name}-${scheme}.png`,
        ),
        fullPage: true,
        animations: "disabled",
      });

      expect(
        colorContrast,
        JSON.stringify(colorContrast, null, 2),
      ).toEqual([]);
      expect(
        scrollableFocus,
        JSON.stringify(scrollableFocus, null, 2),
      ).toEqual([]);
      expect(duplicates).toEqual([]);
    });
  }
}

test.describe("workspace light and dark with inspector", () => {
  test("renders the workspace, project inspector and file preview", async ({
    page,
  }) => {
    await installSet2Api(page);
    await openApp(page, "/workspaces");

    await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="workspace-ws-1"]')).toContainText(
      "Main workspace",
    );
    await expect(
      page.locator('[data-testid="workspace-resources"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="workspace-project-proj-1"]'),
    ).toContainText("Apollo");

    await page.getByRole("button", { name: "README.md", exact: true }).click();
    await expect(
      page.locator(".harness-workspaces__editor .harness-workspaces__path"),
    ).toHaveText("/workspace/README.md");
    await screenshot(page, "workspace-light");
  });

  test.describe("dark theme", () => {
    test.use({ colorScheme: "dark" });

    test("renders the workspace and inspector in dark mode", async ({ page }) => {
      await installSet2Api(page);
      await openApp(page, "/workspaces");

      await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(1);
      await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="workspace-resources"]'),
      ).toBeVisible();
      await screenshot(page, "workspace-dark");
    });
  });
});

test.describe("integrations screen (Jira and GitHub config)", () => {
  test("renders the Jira and GitHub configuration surfaces", async ({ page }) => {
    await installSet2Api(page);
    await openApp(page, "/integrations");

    await expect(page.locator('[data-testid="integrations-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="integrations-group"]')).toHaveCount(
      3,
    );
    await expect(
      page.locator('[data-testid="integrations-group"][data-group="ticketing"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integrations-group"][data-group="code"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="integration-jira"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-github"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-detail"]')).toHaveAttribute(
      "data-provider",
      "jira",
    );
    await expect(
      page.locator('[data-testid="integration-site-url"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="integration-jql"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-token-masked"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-status-mapping"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-field-mapping"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-recent-sync"]'),
    ).toBeVisible();

    await page.locator('[data-testid="integration-github"]').click();
    await expect(page.locator('[data-testid="integration-detail"]')).toHaveAttribute(
      "data-provider",
      "github",
    );
    await expect(
      page.locator('[data-testid="integration-site-url"]'),
    ).toBeVisible();
    await screenshot(page, "integrations");
  });

  test("leaves the route when both owning plugins are disabled", async ({
    page,
  }) => {
    await installSet2Api(page, { integrations: false, jira: false });
    await openApp(page, "/integrations");

    await expect(page).toHaveURL(/\/chat(?:\/|$)/);
    await expect(page.locator('[data-testid="integrations-page"]')).toHaveCount(
      0,
    );
  });
});

// ---------------------------------------------------------------------------
// SAA-4106 — workspace session surface (`/workspaces/:workspaceId`)
// ---------------------------------------------------------------------------
//
// Verifies the SAA-3982 slice against the frozen built client: the workspace
// detail now loads `HarnessWorkspaceSessionPage` (sessions list, read-only
// transcript with tool cards/inline diffs, Run graph/Files/Usage/Checks
// inspector, open-in-chat) while `/workspaces` keeps the list + file browser.

const SESSION_SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/saa-4106",
);

const AXE_SCRIPT = (() => {
  const override = process.env["HARNESS_AXE_SCRIPT"];
  if (override) return override;
  const candidates = [
    join(process.cwd(), "..", "for-angular", "node_modules", "axe-core", "axe.min.js"),
    join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
})();

interface AxeViolation {
  id: string;
  impact?: string | null;
  nodes: Array<{ target: string[]; html: string }>;
}

async function runAxe(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: AXE_SCRIPT });
  return page.evaluate(async () => {
    const { axe } = window as unknown as {
      axe: {
        run: (
          context: Document,
          options: {
            runOnly: { type: string; values: string[] };
          },
        ) => Promise<{
          violations: Array<{
            id: string;
            impact?: string | null;
            nodes: Array<{ target: string[]; html: string }>;
          }>;
        }>;
      };
    };
    const result = await axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        html: node.html,
      })),
    }));
  });
}

/**
 * The only axe findings allowed on the session route are the carried-shell
 * `color-contrast` nodes already recorded for `/workspaces/:id` in the SAA-4105
 * baseline (`kbd`, `.harness-context__*`, `.harness-session__*`,
 * `.terminal-surface__*`). A finding on `.harness-workspace-session*` is new.
 */
function newViolations(violations: AxeViolation[]): AxeViolation[] {
  const carriedShell = /^(kbd$|\.harness-context__|\.harness-session__|\.terminal-surface__)/;
  return violations.filter((violation) => {
    if (violation.id !== "color-contrast") return true;
    return violation.nodes.some(
      (node) => !node.target.every((target) => carriedShell.test(target)),
    );
  });
}

/**
 * Run axe once per inspector tab, returning violations keyed by tab. The
 * inspector renders one panel at a time, so each tab is scanned separately.
 */
async function axeByTab<T extends string>(
  page: Page,
  tabs: readonly T[],
): Promise<Record<T, AxeViolation[]>> {
  const out = {} as Record<T, AxeViolation[]>;
  for (const tab of tabs) {
    await page.locator(`[data-testid="chat-inspector-tab-${tab}"]`).click();
    await expect(
      page.locator(`[data-testid="chat-inspector-tab-${tab}"]`),
    ).toHaveAttribute("aria-selected", "true");
    out[tab] = await runAxe(page);
  }
  return out;
}

async function inspectorVisible(page: Page): Promise<boolean> {
  return page
    .locator('[data-testid="chat-inspector"]')
    .isVisible()
    .catch(() => false);
}

/**
 * Scan the inspector tab surfaces when the shell mounts them (desktop). On
 * mobile the shell hides the inspector pane (pre-existing <=768px rule), so the
 * document-level chat surface — transcript with inline decisions + plan — is the
 * honest scan target.
 */
async function axeForSurfaces<T extends string>(
  page: Page,
  tabs: readonly T[],
  inspectorIsVisible: boolean,
): Promise<Record<string, AxeViolation[]>> {
  if (!inspectorIsVisible) return { page: await runAxe(page) };
  return axeByTab(page, tabs);
}

function violationKey(violation: AxeViolation): string {
  return `${violation.id}::${violation.nodes
    .map((node) => node.target.join(">"))
    .sort()
    .join("|")}`;
}

/** Violations present in `target` but not in the same-tab `baseline`. */
function newViolationsVersus(
  baseline: AxeViolation[],
  target: AxeViolation[],
): AxeViolation[] {
  const known = new Set(baseline.map(violationKey));
  return target.filter((violation) => !known.has(violationKey(violation)));
}

async function duplicateIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const element of Array.from(document.querySelectorAll("[id]"))) {
      const id = element.getAttribute("id");
      if (!id) continue;
      if (seen.has(id)) duplicates.add(id);
      else seen.add(id);
    }
    return [...duplicates];
  });
}

async function overflowsHorizontally(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
}

/** Tab from the top until `testId` is focused; return its computed outline. */
async function tabToFocus(page: Page, testId: string, max = 90): Promise<string> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const visited: string[] = [];
  for (let index = 0; index < max; index += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        testId:
          element.getAttribute("data-testid") ??
          element.closest("[data-testid]")?.getAttribute("data-testid") ??
          element.tagName.toLowerCase(),
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    });
    if (!focused) continue;
    visited.push(focused.testId);
    if (focused.testId === testId) {
      return `${focused.outlineStyle} ${focused.outlineWidth}`;
    }
  }
  throw new Error(
    `tab focus never reached ${testId}; visited ${visited.join(", ")}`,
  );
}

/** Tab from the top until an element matching `selector` is focused; return its outline. */
async function tabToSelector(
  page: Page,
  selector: string,
  max = 120,
): Promise<string> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const visited: string[] = [];
  for (let index = 0; index < max; index += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate((sel) => {
      const element = document.activeElement as HTMLElement | null;
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        matches: element.matches(sel),
        name:
          element.getAttribute("data-testid") ??
          element.getAttribute("aria-label") ??
          element.tagName.toLowerCase(),
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    }, selector);
    if (!focused) continue;
    visited.push(focused.name);
    if (focused.matches) {
      return `${focused.outlineStyle} ${focused.outlineWidth}`;
    }
  }
  throw new Error(
    `tab focus never reached ${selector}; visited ${visited.join(", ")}`,
  );
}

async function openSession(page: Page): Promise<void> {
  await openApp(page, "/workspaces/ws-1");
  await expect(
    page.locator('[data-testid="workspace-session-page"]'),
  ).toBeVisible();
}

async function captureSession(page: Page, name: string): Promise<void> {
  await mkdir(SESSION_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SESSION_SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

test.describe("workspace session surface", () => {
  test("renders sessions, transcript, tool card, inspector tabs and open-in-chat", async ({
    page,
  }) => {
    await installSet2Api(page);
    await openSession(page);

    // Sessions list from the workspace's `sessionIds`, first auto-selected.
    const sessionList = page.locator(
      '[data-testid="workspace-session-page"] nav',
    );
    await expect(sessionList).toContainText("Fix login flow");
    await expect(sessionList).toContainText("Refactor billing");
    await expect(
      page.locator('[data-testid="workspace-session-sess-1"] button'),
    ).toHaveAttribute("aria-current", "true");

    // Transcript: user text, assistant text, matched tool card.
    const transcript = page.locator('[data-testid="workspace-session"]');
    await expect(transcript).toContainText("Please update the login page.");
    await expect(transcript).toContainText("Applying the patch now.");
    const toolCard = page.locator(
      '[data-testid="workspace-session-tool-apply_patch"]',
    );
    await expect(toolCard).toBeVisible();
    await expect(toolCard).toContainText("done");

    // Files tab: changed file + counts derived from the patch call.
    await page.locator('[data-testid="workspace-session-tab-files"] button').click();
    await expect(
      page.locator('[data-testid="workspace-session-tab-files"] button'),
    ).toHaveAttribute("aria-selected", "true");
    const changed = page.locator('[data-testid="workspace-session-changed"]');
    await expect(changed).toContainText("src/app.ts");
    await expect(changed).toContainText("+1");
    await expect(changed).toContainText("-1");

    // Checks tab: check-like tool result surfaces as a pill.
    await page.locator('[data-testid="workspace-session-tab-checks"] button').click();
    await expect(page.locator('[data-testid="workspace-session-check"]')).toContainText(
      "npm test",
    );

    // Usage tab: cost from the cost ledger + token bars, no fabricated values.
    await page.locator('[data-testid="workspace-session-tab-usage"] button').click();
    const cost = page.locator('[data-testid="workspace-session-cost"]');
    await expect(cost).toContainText("1.21");
    await expect(
      page.locator(
        '[data-testid="workspace-session-panel"] div[class~="flex-col"][class~="gap-1.5"] > div',
      ),
    ).toHaveCount(3);

    // Graph tab: reuses the shared run-graph mini component.
    await page.locator('[data-testid="workspace-session-tab-graph"] button').click();
    await expect(page.locator("ngx-decaf-run-graph-mini")).toBeVisible();

    // Navigation contract.
    await expect(
      page.locator('[data-testid="workspace-session-open-chat"]'),
    ).toHaveAttribute("href", "/chat/sess-1");
    await expect(
      page.locator('[data-testid="workspace-session-back"]'),
    ).toHaveAttribute("href", "/workspaces");

    await captureSession(page, "session-desktop-light");
  });

  test("shows honest empty states (no data, no raw i18n keys) with no sessions", async ({
    page,
  }) => {
    await installSet2Api(page);
    await page.route("**/harness-api/workspaces", (route) =>
      json(route, 200, [{ ...WORKSPACE_VIEW, sessionIds: [] }]),
    );
    await openSession(page);

    // No sessions: the list renders its empty text.
    await expect(
      page
        .locator('[data-testid="workspace-session-page"] [role="status"]')
        .first(),
    ).toContainText("No sessions are recorded for this workspace.");
    await expect(
      page
        .locator('[data-testid="workspace-session"]')
        .getByText("Select a session to read its transcript."),
    ).toBeVisible();

    const expectPanelEmpty = async (
      tab: string,
      expected: string,
    ): Promise<void> => {
      await page.locator(`[data-testid="workspace-session-tab-${tab}"] button`).click();
      await expect(
        page.locator(
          `[data-testid="workspace-session-tab-${tab}"] button`,
        ),
      ).toHaveAttribute("aria-selected", "true");
      await expect(
        page.locator('[data-testid="workspace-session-panel"] [role="status"]'),
      ).toHaveText(expected);
    };

    await expectPanelEmpty(
      "files",
      "No file changes are recorded for this session.",
    );
    await expectPanelEmpty(
      "checks",
      "No checks are recorded for this session.",
    );
    await expectPanelEmpty(
      "usage",
      "No cost is recorded for this session.",
    );

    const body = (await page.locator("body").innerText()).trim();
    expect(body).not.toContain("harness.workspaces.session.");
    await expect(page.locator('[data-testid="workspace-session-changed"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="workspace-session-cost"]')).toHaveCount(0);
    await captureSession(page, "session-empty-states");
  });

  // Regression: the durable log stores `arguments` as a JSON-encoded string; the
  // projection resolves `call.args`/parses `arguments` so changed files derive.
  test(
    "derives changed files from the JSON-encoded durable tool arguments",
    async ({ page }) => {
      await installSet2Api(page);
      await installSessionRoutes(page, ENCODED_SESSION_EVENTS);
      await openSession(page);
      await page.locator('[data-testid="workspace-session-tab-files"] button').click();
      await expect(
        page.locator('[data-testid="workspace-session-changed"]'),
      ).toContainText("src/app.ts", { timeout: 3000 });
    },
  );
});

const SESSION_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
];

const SESSION_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4106-evidence",
);

for (const viewport of SESSION_VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test(`focus + dup-id + overflow clean at ${viewport.name} ${scheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await installSet2Api(page);
      await openSession(page);

      // Focus visibility on back, open-chat, a session button, and a tab.
      for (const testId of [
        "workspace-session-back",
        "workspace-session-open-chat",
        "workspace-session-sess-1",
        "workspace-session-tab-graph",
      ]) {
        const outline = await tabToFocus(page, testId);
        expect(outline, `${testId} outline`).not.toContain("none");
        expect(outline, `${testId} outline width`).not.toContain("0px");
      }

      // D2: the scrollable transcript region, a tool <pre>, and the inline diff
      // are keyboard reachable with the same visible focus ring.
      for (const [label, selector] of [
        ["transcript region", '[data-testid="workspace-session"]'],
        [
          "tool pre",
          '[data-testid^="workspace-session-tool-"] pre[role="region"]',
        ],
        ["inline diff", '[data-testid="workspace-session-diff"]'],
      ] as const) {
        const outline = await tabToSelector(page, selector);
        expect(outline, `${label} outline`).not.toContain("none");
        expect(outline, `${label} outline width`).not.toContain("0px");
      }

      expect(await duplicateIds(page)).toEqual([]);
      expect(await overflowsHorizontally(page)).toBe(false);

      await captureSession(page, `session-${viewport.name}-${scheme}`);
    });
  }
}

for (const viewport of SESSION_VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test(`axe clean at ${viewport.name} ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await installSet2Api(page);
      await openSession(page);

      const violations = await runAxe(page);
      const introduced = newViolations(violations);
      await mkdir(SESSION_EVIDENCE_DIR, { recursive: true });
      await writeFile(
        resolve(SESSION_EVIDENCE_DIR, `axe-${viewport.name}-${scheme}.json`),
        JSON.stringify({ viewport, scheme, violations, introduced }, null, 2),
      );
      expect(introduced, JSON.stringify(introduced, null, 2)).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------------------
// 16-route regression sweep (carried from SAA-4105) on the frozen build.
// ---------------------------------------------------------------------------
//
// The SAA-4106 slice changes only the `/workspaces/:workspaceId` route and adds
// `/sessions` + `/sessions/:id/events` reads, so the carried regression gate is
// that every prior Phase-2 route still mounts cleanly: no console/page errors,
// no duplicate ids, no horizontal overflow at 1440x900.

async function sweepSixteenRoutes(
  page: Page,
  evidenceFile: string,
): Promise<void> {
  const api = await installSet2Api(page);
  const { suiteId, runId } = await seedEvalSuite(page, api);

  const routes = [
    "/providers",
    "/runners",
    "/usage",
    "/chat/chat-fixture",
    "/studio/workflows",
    "/extensions",
    "/extensions/providers",
    "/studio/agents",
    "/integrations",
    "/evals",
    `/evals/${suiteId}`,
    `/evals/runs/${runId}`,
    `/evals/runs/${runId}/results`,
    "/evals/prompt",
    "/workspaces",
    "/workspaces/ws-1",
  ];

  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

  const results: Array<Record<string, unknown>> = [];
  const failures: string[] = [];
  for (const route of routes) {
    errors.length = 0;
    await openApp(page, route);
    await page.waitForTimeout(400);
    const duplicates = await duplicateIds(page);
    const overflow = await overflowsHorizontally(page);
    results.push({
      route,
      consoleErrors: [...errors],
      duplicates,
      overflow,
    });
    if (errors.length) failures.push(`${route}: console ${errors.join(" | ")}`);
    if (duplicates.length) {
      failures.push(`${route}: duplicate ids ${duplicates.join(", ")}`);
    }
    if (overflow) failures.push(`${route}: horizontal overflow`);
  }

  await mkdir(SESSION_EVIDENCE_DIR, { recursive: true });
  await writeFile(
    resolve(SESSION_EVIDENCE_DIR, evidenceFile),
    JSON.stringify({ routes: results }, null, 2),
  );
  expect(results).toHaveLength(16);
  expect(failures).toEqual([]);
}

test.describe("16-route regression sweep", () => {
  test("all 16 routes mount cleanly on the frozen build", async ({ page }) => {
    await sweepSixteenRoutes(page, "route-sweep.json");
  });

  test("all 16 routes mount cleanly on mobile (390x844)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sweepSixteenRoutes(page, "route-sweep-mobile.json");
  });
});

// ---------------------------------------------------------------------------
// SAA-4137 — providers header budget chip, per-provider spend meters and
// catalog filters (SAA-3982 rev 11). The fixture budget seeds provider caps for
// openai (70%) and anthropic (33%) and no entry for deepseek, so the deepseek
// card must render without a meter.
// ---------------------------------------------------------------------------

const PROVIDERS_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4137-evidence",
);
const PROVIDERS_SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/SAA-4137",
);

const PROVIDERS_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
] as const;

async function openProviders(page: Page): Promise<void> {
  await installSet2Api(page);
  await openApp(page, "/providers");
  await expect(page.locator('[data-testid="providers-list"]')).toBeVisible();
  // The host feeds `GET /ai/budget` asynchronously, so wait for the chip and a
  // meter before asserting/scrolling — otherwise the scan races the fetch.
  await expect(page.locator('[data-testid="providers-budget"]')).toBeVisible();
  await expect(
    page.locator(
      '[data-testid="provider-openai"] [data-testid="provider-meters"]',
    ),
  ).toBeVisible();
}

async function providersScreenshot(page: Page, name: string): Promise<void> {
  await mkdir(PROVIDERS_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(PROVIDERS_SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

test.describe("providers budget, spend meters and catalog filters (SAA-4137)", () => {
  test("renders the header budget chip, scope pill and per-provider meters; import is clickable", async ({
    page,
  }) => {
    await openProviders(page);

    // Header chip: $spent / $limit MTD, tinted by state (ok).
    const chip = page.locator('[data-testid="providers-budget"]');
    await expect(chip).toHaveAttribute("data-state", "ok");
    await expect(chip).toContainText("$250.00");
    await expect(chip).toContainText("$500.00");
    await expect(chip).toContainText("MTD");
    await expect(page.locator('[data-testid="providers-scope"]')).toHaveText(
      "Company",
    );

    // Per-provider meters: openai 70% ($210/$300), anthropic 33% ($40/$120).
    const openaiMeters = page.locator(
      '[data-testid="provider-openai"] [data-testid="provider-meters"]',
    );
    await expect(
      openaiMeters.locator('[role="progressbar"]'),
    ).toHaveAttribute("aria-valuenow", "70");
    await expect(
      openaiMeters.locator('[role="progressbar"]'),
    ).toHaveAttribute("aria-valuemax", "100");
    await expect(openaiMeters).toContainText("$210.00");
    await expect(openaiMeters).toContainText("$300.00");
    await expect(
      page
        .locator('[data-testid="provider-anthropic"] [role="progressbar"]')
        .first(),
    ).toHaveAttribute("aria-valuenow", "33");

    // deepseek has no usage entry -> no fabricated meter.
    await expect(page.locator('[data-testid="provider-deepseek"]')).toBeVisible();
    await expect(
      page.locator(
        '[data-testid="provider-deepseek"] [data-testid="provider-meters"]',
      ),
    ).toHaveCount(0);

    // Import config control is present and clickable.
    const importButton = page.locator('[data-testid="providers-import"]');
    await expect(importButton).toBeVisible();
    await expect(importButton).toBeEnabled();
    await importButton.click();

    // Desktop (>960px) health badge must carry its border + uppercase surface;
    // the SAA-3982 fix moved the health badge rules out of the
    // `@media (max-width: 960px)` block that previously trapped them.
    const badge = page.locator(
      '[data-testid="provider-openai"] [data-testid="provider-health"]',
    );
    const badgeStyle = await badge.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        textTransform: style.textTransform,
        borderTopWidth: style.borderTopWidth,
        borderTopStyle: style.borderTopStyle,
      };
    });
    expect(badgeStyle.textTransform).toBe("uppercase");
    expect(badgeStyle.borderTopWidth).not.toBe("0px");
    expect(badgeStyle.borderTopStyle).not.toBe("none");

    await page
      .locator('[data-testid="providers-budget"]')
      .scrollIntoViewIfNeeded();
    await providersScreenshot(page, "providers-budget-desktop-light");
  });

  test("default catalog shows every provider-model row and the filters narrow them to an empty state", async ({
    page,
  }) => {
    await openProviders(page);

    const rows = page.locator('[data-testid^="provider-model-"]');
    await expect(rows).toHaveCount(5);
    for (const key of [
      "openai-gpt-5-mini",
      "openai-gpt-4o",
      "anthropic-claude-3-haiku",
      "anthropic-claude-4-sonnet",
      "deepseek-deepseek-chat",
    ]) {
      await expect(
        page.locator(`[data-testid="provider-model-${key}"]`),
      ).toBeVisible();
    }

    // Provider filter narrows to openai's two models.
    const providerFilter = page.locator('[data-testid="catalog-provider-filter"]');
    await providerFilter.locator('[role="combobox"]').click();
    await providerFilter.locator('[role="option"]').filter({ hasText: /^OpenAI$/ }).click();
    await expect(rows).toHaveCount(2);
    await expect(
      page.locator('[data-testid="provider-model-openai-gpt-4o"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="provider-model-anthropic-claude-3-haiku"]'),
    ).toHaveCount(0);

    // Reset provider, filter by the "reasoning" tag -> gpt-4o + claude-4-sonnet.
    await providerFilter.locator('[role="combobox"]').click();
    await providerFilter.locator('[role="option"]').first().click();
    const tagFilter = page.locator('[data-testid="catalog-tag-filter"]');
    await tagFilter.locator('[role="combobox"]').click();
    await tagFilter.locator('[role="option"]').filter({ hasText: /^reasoning$/ }).click();
    await expect(rows).toHaveCount(2);
    await expect(
      page.locator('[data-testid="provider-model-openai-gpt-4o"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="provider-model-anthropic-claude-4-sonnet"]'),
    ).toBeVisible();

    // deepseek + reasoning -> no rows, a single empty-state row.
    await providerFilter.locator('[role="combobox"]').click();
    await providerFilter.locator('[role="option"]').filter({ hasText: /^DeepSeek$/ }).click();
    await expect(rows).toHaveCount(0);
    const emptyRow = page.locator('[data-testid="providers-catalog"] tbody tr');
    await expect(emptyRow).toHaveCount(1);
    await expect(emptyRow).toContainText("No models match these filters.");
  });

  test("has no duplicate element ids", async ({ page }) => {
    await openProviders(page);
    expect(await duplicateIds(page)).toEqual([]);
  });
});

for (const viewport of PROVIDERS_VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test(`providers axe clean at ${viewport.name} ${scheme} (SAA-4137)`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await openProviders(page);

      // Bring the budget + meters into the captured frame before scanning.
      await page
        .locator('[data-testid="provider-openai"] [data-testid="provider-meters"]')
        .scrollIntoViewIfNeeded();

      const violations = await runAxe(page);
      const surfaceViolations = violations.filter((violation) => {
        if (violation.id === "scrollable-region-focusable") return true;
        if (violation.id !== "color-contrast") return false;
        return violation.nodes.some((node) =>
          node.target.some((target) =>
            /providers-(budget|scope)|provider-(meters|health)/.test(
              target,
            ),
          ),
        );
      });

      await mkdir(PROVIDERS_EVIDENCE_DIR, { recursive: true });
      await writeFile(
        resolve(
          PROVIDERS_EVIDENCE_DIR,
          `axe-providers-${viewport.name}-${scheme}.json`,
        ),
        JSON.stringify(
          { viewport, scheme, violations, surfaceViolations },
          null,
          2,
        ),
      );
      await providersScreenshot(
        page,
        `providers-axe-${viewport.name}-${scheme}`,
      );

      expect(
        surfaceViolations,
        JSON.stringify(surfaceViolations, null, 2),
      ).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------------------
// SAA-4181 — runners spec rows + runner readiness card (P9-A Phase-2 mockups).
// ---------------------------------------------------------------------------
//
// Verifies the new surface added to `ngx-decaf-harness-runners-page`: the
// per-runner spec rows (`runner-<id>-spec`, derived only from declared
// capabilities) and the runner readiness card (`runners-test`, derived only
// from the `GET /runners` snapshot). Fixtures seed one healthy+registered CLI
// runner and one missing-credentials in-process runner.

const SAA_4181_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4181-evidence",
);

function runnerSpecReadinessSnapshot(): Record<string, unknown> {
  return {
    catalogRevision: 2,
    assignedRunnerId: null,
    runners: [
      {
        id: "cli-ready",
        label: "CLI runner",
        description: "LLM CLI runner with streaming, resume, and tools.",
        capabilities: ["cli", "streaming", "resume", "tools"],
        order: 1,
        pluginId: "runners",
        plugin: {
          installed: true,
          id: "runners",
          name: "@decaf-ts/harness-runners",
          enabled: true,
          error: null,
        },
        health: { state: "healthy", reasons: [] },
        auth: {
          state: "authenticated",
          required: [{ provider: "openai", key: "OPENAI_API_KEY" }],
          present: ["OPENAI_API_KEY"],
          missing: [],
        },
        registration: { registered: true, registeredAt: "2026-01-02T03:04:05Z" },
        assignment: { assigned: false, assignedAt: null },
      },
      {
        id: "inproc-credless",
        label: "In-process runner",
        description: "In-process runner that is missing its credential.",
        capabilities: ["plan", "reason"],
        order: 2,
        pluginId: "runners",
        plugin: {
          installed: true,
          id: "runners",
          name: "@decaf-ts/harness-runners",
          enabled: true,
          error: null,
        },
        health: { state: "healthy", reasons: [] },
        auth: {
          state: "missing",
          required: [{ provider: "anthropic", key: "ANTHROPIC_API_KEY" }],
          present: [],
          missing: ["ANTHROPIC_API_KEY"],
        },
        registration: { registered: false, registeredAt: null },
        assignment: { assigned: false, assignedAt: null },
      },
    ],
  };
}

async function openRunnersWithReadiness(page: Page): Promise<void> {
  await installSet2Api(page);
  // Registered last so it takes precedence over the set-2 runner fixture.
  const snapshot = runnerSpecReadinessSnapshot();
  await page.route("**/harness-api/runners**", (route) => json(route, 200, snapshot));
  await openApp(page, "/runners");
  await expect(page.locator('[data-testid="runners-list"]')).toBeVisible();
  await expect(page.locator('[data-testid="runners-test"]')).toBeVisible();
}

async function specRowValues(
  page: Page,
  id: string,
): Promise<Array<[string, string]>> {
  const rows = page.locator(`[data-testid="runner-${id}-spec"] [data-slot="spec-row"]`);
  await expect(rows).toHaveCount(4);
  return rows.evaluateAll((elements) =>
    elements.map((row) => [
      (row.querySelector("dt")?.textContent ?? "").replace(/\s+/g, " ").trim(),
      (row.querySelector("dd")?.textContent ?? "").replace(/\s+/g, " ").trim(),
    ]),
  );
}

test.describe("SAA-4181 runners spec rows and readiness", () => {
  test("renders CLI and In-process spec rows and pass/fail readiness", async ({
    page,
  }) => {
    await openRunnersWithReadiness(page);

    expect(await specRowValues(page, "cli-ready")).toEqual([
      ["Mode", "CLI"],
      ["Streaming", "Yes"],
      ["Resume", "Yes"],
      ["Tools", "Yes"],
    ]);
    expect(await specRowValues(page, "inproc-credless")).toEqual([
      ["Mode", "In-process"],
      ["Streaming", "No"],
      ["Resume", "No"],
      ["Tools", "No"],
    ]);

    // Readiness renders only for interactive snapshot runners (two rows) and
    // reflects the snapshot: healthy+registered -> pass, missing credential ->
    // fail, unregistered -> pending on the registration check.
    await expect(
      page.locator('[data-testid="runners-test"] [data-slot="test-row"]'),
    ).toHaveCount(2);
    await expect(
      page.locator('[data-testid="runner-cli-ready-test"]'),
    ).toHaveAttribute("data-state", "pass");
    await expect(
      page.locator('[data-testid="runner-inproc-credless-test"]'),
    ).toHaveAttribute("data-state", "fail");
    async function checkStates(id: string): Promise<string[]> {
      return page
        .locator(`[data-testid="runner-${id}-test"] [data-slot="test-check"]`)
        .evaluateAll((elements) =>
          elements.map(
            (check) => check.getAttribute("data-state") ?? "",
          ),
        );
    }
    expect(await checkStates("cli-ready")).toEqual(["pass", "pass", "pass"]);
    expect(await checkStates("inproc-credless")).toEqual([
      "pass",
      "fail",
      "pending",
    ]);

    await mkdir(SAA_4181_EVIDENCE_DIR, { recursive: true });
    await page.screenshot({
      path: resolve(SAA_4181_EVIDENCE_DIR, "runners-spec-readiness-1440-light.png"),
      fullPage: true,
      animations: "disabled",
    });
  });

  test("resolves en and pt translations with no raw harness.ai keys", async ({
    page,
  }) => {
    await openRunnersWithReadiness(page);
    const surface = page.locator('[data-testid="runners-page"]');

    await expect(page.locator('[data-testid="runners-test"]')).toContainText(
      "Runner readiness",
    );
    await expect(page.locator('[data-testid="runner-cli-ready-spec"]')).toContainText(
      "Mode",
    );
    expect(await surface.innerText()).not.toContain("harness.ai.");
    expect(
      await page.locator('[data-testid="runners-test"]').innerText(),
    ).not.toContain("harness.ai.");
    expect(
      await page.locator('[data-testid="runner-cli-ready-spec"]').innerText(),
    ).not.toContain("harness.ai.");

    // Toggle to pt through the app's own language switch.
    await page.locator("#harness-language-toggle").click();
    await expect(page.locator("#harness-language-toggle")).toContainText("English");

    expect(await surface.innerText()).not.toContain("harness.ai.");
    const readinessText = await page
      .locator('[data-testid="runners-test"]')
      .innerText();
    expect(readinessText).not.toContain("harness.ai.");
    expect(readinessText.trim().length).toBeGreaterThan(0);
    const specText = await page
      .locator('[data-testid="runner-cli-ready-spec"]')
      .innerText();
    expect(specText).not.toContain("harness.ai.");
    // The mode value still resolves to a real label (CLI is identical in en/pt).
    expect(specText).toContain("CLI");

    await mkdir(SAA_4181_EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(SAA_4181_EVIDENCE_DIR, "runners-i18n-pt.txt"),
      `toggle=${await page.locator("#harness-language-toggle").innerText()}\n\nreadiness:\n${readinessText}\n\nspec:\n${specText}\n`,
    );
  });
});

interface ContrastSample {
  selector: string;
  foreground: string;
  background: string;
  ratio: number;
}

/**
 * WCAG 2.x contrast ratio for the rendered text of `selector` against its
 * effective background. Colours are resolved through a 1x1 canvas so
 * `color-mix(...)` / themed tokens are measured as painted, and transparent
 * ancestors are composited up to the first opaque surface.
 */
async function computedContrast(
  page: Page,
  selector: string,
): Promise<ContrastSample> {
  return page.evaluate((sel) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    interface Rgba {
      r: number;
      g: number;
      b: number;
      a: number;
    }
    const toRgba = (color: string): Rgba => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return { r: data[0], g: data[1], b: data[2], a: data[3] / 255 };
    };
    const composite = (top: Rgba, bottom: Rgba): Rgba => {
      const alpha = top.a + bottom.a * (1 - top.a);
      if (alpha === 0) return { r: 255, g: 255, b: 255, a: 1 };
      const channel = (t: number, b: number) =>
        (t * top.a + b * bottom.a * (1 - top.a)) / alpha;
      return {
        r: channel(top.r, bottom.r),
        g: channel(top.g, bottom.g),
        b: channel(top.b, bottom.b),
        a: alpha,
      };
    };
    const luminance = (c: Rgba): number => {
      const f = (v: number): number => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const element = document.querySelector(sel);
    if (!element) throw new Error(`contrast: selector not found: ${sel}`);
    const style = getComputedStyle(element);
    const fg = toRgba(style.color);
    const layers: Rgba[] = [];
    let node: Element | null = element;
    while (node) {
      const bg = toRgba(getComputedStyle(node).backgroundColor);
      if (bg.a > 0) layers.push(bg);
      if (bg.a >= 0.999) break;
      node = node.parentElement;
    }
    let background: Rgba = { r: 255, g: 255, b: 255, a: 1 };
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      background = composite(layers[index], background);
    }
    const fgOnBg = fg.a < 0.999 ? composite(fg, background) : fg;
    const l1 = luminance(fgOnBg);
    const l2 = luminance(background);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return {
      selector: sel,
      foreground: style.color,
      background: `rgb(${Math.round(background.r)}, ${Math.round(
        background.g,
      )}, ${Math.round(background.b)})`,
      ratio: Math.round(ratio * 100) / 100,
    };
  }, selector);
}

function runnerContrastSnapshot(): Record<string, unknown> {
  const base = (id: string, order: number): Record<string, unknown> => ({
    id,
    label: id,
    description: `${id} runner`,
    capabilities: ["plan"],
    order,
    pluginId: "runners",
    plugin: {
      installed: true,
      id: "runners",
      name: "@decaf-ts/harness-runners",
      enabled: true,
      error: null,
    },
    auth: {
      state: "authenticated",
      required: [{ provider: "openai", key: "OPENAI_API_KEY" }],
      present: ["OPENAI_API_KEY"],
      missing: [],
    },
    assignment: { assigned: false, assignedAt: null },
  });
  return {
    catalogRevision: 3,
    assignedRunnerId: null,
    runners: [
      {
        ...base("ready", 1),
        health: { state: "healthy", reasons: [] },
        registration: { registered: true, registeredAt: "2026-01-02T03:04:05Z" },
      },
      {
        ...base("degraded", 2),
        health: { state: "degraded", reasons: ["slow probe"] },
        registration: { registered: true, registeredAt: "2026-01-02T03:04:05Z" },
      },
      {
        ...base("blocked", 3),
        health: { state: "unavailable", reasons: ["offline"] },
        registration: { registered: true, registeredAt: "2026-01-02T03:04:05Z" },
      },
      {
        ...base("unregistered", 4),
        health: { state: "healthy", reasons: [] },
        registration: { registered: false, registeredAt: null },
      },
    ],
  };
}

async function openRunnersForContrast(page: Page): Promise<void> {
  await installSet2Api(page);
  // Registered last so it takes precedence over the set-2 runner fixture.
  const snapshot = runnerContrastSnapshot();
  await page.route("**/harness-api/runners**", (route) =>
    json(route, 200, snapshot),
  );
  await openApp(page, "/runners");
  await expect(page.locator('[data-testid="runners-test"]')).toBeVisible();
}

test.describe("SAA-4201 runner D1/D2 contrast recheck", () => {
  test("seeds ready/degraded/blocked/not-registered readiness states", async ({
    page,
  }) => {
    await openRunnersForContrast(page);

    await expect(
      page.locator('[data-testid="runner-ready-test"]'),
    ).toHaveAttribute("data-state", "pass");
    await expect(
      page.locator('[data-testid="runner-degraded-test"]'),
    ).toHaveAttribute("data-state", "warn");
    await expect(
      page.locator('[data-testid="runner-blocked-test"]'),
    ).toHaveAttribute("data-state", "fail");
    await expect(
      page.locator('[data-testid="runner-unregistered-test"]'),
    ).toHaveAttribute("data-state", "pending");
  });

  test("data-state=fail readiness pill meets 4.5:1 in light and dark (D1)", async ({
    page,
  }) => {
    const failPill =
      '[data-testid="runner-blocked-test"] [data-slot="test-pill"][data-state="fail"]';
    const samples: Record<string, ContrastSample> = {};
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await openRunnersForContrast(page);
      await expect(page.locator(failPill)).toBeVisible();
      samples[scheme] = await computedContrast(page, failPill);
    }

    await mkdir(SAA_4201_EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(SAA_4201_EVIDENCE_DIR, "contrast-runners-fail-pill.json"),
      JSON.stringify(samples, null, 2),
    );

    for (const scheme of ["light", "dark"] as const) {
      expect(
        samples[scheme].ratio,
        `${scheme} fail pill: ${JSON.stringify(samples[scheme])}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("runner readiness check-label meets 4.5:1 in light (D2)", async ({
    page,
  }) => {
    await openRunnersForContrast(page);
    const label =
      '[data-testid="runner-blocked-test"] [data-slot="test-check-label"]';
    await expect(page.locator(label).first()).toBeVisible();
    const sample = await computedContrast(page, label);

    await mkdir(SAA_4201_EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(SAA_4201_EVIDENCE_DIR, "contrast-runners-check-label.json"),
      JSON.stringify(sample, null, 2),
    );

    expect(sample.ratio, JSON.stringify(sample)).toBeGreaterThanOrEqual(4.5);
  });

  test("runner readiness resolves to Portuguese, not the English fallback (F2)", async ({
    page,
  }) => {
    await openRunnersWithReadiness(page);
    const readiness = page.locator('[data-testid="runners-test"]');
    await expect(readiness).toContainText("Runner readiness");

    await page.locator("#harness-language-toggle").click();
    await expect(page.locator("#harness-language-toggle")).toContainText(
      "English",
    );
    // The runner page is OnPush; refresh so change detection re-runs the
    // (impure) translate pipe against the freshly loaded pt bundle.
    await page.locator('[data-testid="runners-refresh"] button').click();

    await expect(readiness).toContainText("Prontidão do executor");
    const ptText = await readiness.innerText();
    expect(ptText).not.toContain("harness.ai.");
    expect(ptText).not.toContain("Runner readiness");
  });
});

const SAA_4181_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
] as const;

for (const viewport of SAA_4181_VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test(`runners axe clean at ${viewport.name} ${scheme} (SAA-4181)`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await openRunnersWithReadiness(page);
      await page
        .locator('[data-testid="runners-test"]')
        .scrollIntoViewIfNeeded();

      const violations = await runAxe(page);
      const newColorContrast = newViolations(violations).filter(
        (violation) => violation.id === "color-contrast",
      );
      const scrollableFocus = violations.filter(
        (violation) => violation.id === "scrollable-region-focusable",
      );
      const duplicates = await duplicateIds(page);

      await mkdir(SAA_4181_EVIDENCE_DIR, { recursive: true });
      await writeFile(
        resolve(
          SAA_4181_EVIDENCE_DIR,
          `axe-runners-${viewport.name}-${scheme}.json`,
        ),
        JSON.stringify(
          { viewport, scheme, duplicates, violations, newColorContrast, scrollableFocus },
          null,
          2,
        ),
      );
      await page.screenshot({
        path: resolve(
          SAA_4181_EVIDENCE_DIR,
          `runners-axe-${viewport.name}-${scheme}.png`,
        ),
        fullPage: true,
        animations: "disabled",
      });

      expect(newColorContrast, JSON.stringify(newColorContrast, null, 2)).toEqual([]);
      expect(
        scrollableFocus,
        JSON.stringify(scrollableFocus, null, 2),
      ).toEqual([]);
      expect(duplicates).toEqual([]);
    });
  }
}

test.describe("SAA-4181 integrations regression", () => {
  test("renders the unchanged integrations surface without new a11y issues", async ({
    page,
  }) => {
    await installSet2Api(page);
    await openApp(page, "/integrations");

    await expect(page.locator('[data-testid="integrations-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="integrations-group"]')).toHaveCount(
      3,
    );
    await expect(page.locator('[data-testid="integration-jira"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-github"]')).toBeVisible();
    await expect(page.locator('[data-testid="integration-detail"]')).toHaveAttribute(
      "data-provider",
      "jira",
    );

    const violations = await runAxe(page);
    const newColorContrast = newViolations(violations).filter(
      (violation) => violation.id === "color-contrast",
    );
    const scrollableFocus = violations.filter(
      (violation) => violation.id === "scrollable-region-focusable",
    );
    const duplicates = await duplicateIds(page);

    await mkdir(SAA_4181_EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(SAA_4181_EVIDENCE_DIR, "axe-integrations-1440-light.json"),
      JSON.stringify(
        { duplicates, violations, newColorContrast, scrollableFocus },
        null,
        2,
      ),
    );

    expect(newColorContrast, JSON.stringify(newColorContrast, null, 2)).toEqual([]);
    expect(scrollableFocus, JSON.stringify(scrollableFocus, null, 2)).toEqual([]);
    expect(duplicates).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// SAA-4218 (P9-A slice 3/4, parent SAA-3982) — usage contrast (D-A/D-B),
// workflow canvas residual (meta line + exec/governance inspector) and the
// batched evals family, all against the frozen built client.
// ---------------------------------------------------------------------------

const SAA_4218_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4218-evidence",
);
const SAA_4218_SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/saa-4218",
);

const SAA_4218_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
] as const;

async function record4218(name: string, payload: unknown): Promise<void> {
  await mkdir(SAA_4218_EVIDENCE_DIR, { recursive: true });
  await writeFile(
    resolve(SAA_4218_EVIDENCE_DIR, name),
    JSON.stringify(payload, null, 2),
  );
}

async function capture4218(page: Page, name: string): Promise<void> {
  await mkdir(SAA_4218_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SAA_4218_SCREENSHOT_DIR, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

// SAA-4218 — usage contrast. The budget editor button was 1.05:1 in dark; the
// light cost-attribution micro-labels were 3.71:1.
test.describe("SAA-4218 usage contrast", () => {
  test("D-A: dark Save budget button meets 4.5:1", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await installUsageSliceApi(page, []);
    await openApp(page, "/usage");

    // The shell must actually be in the dark theme for this to be the D-A check.
    await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(1);
    const save = page.locator('[data-testid="usage-budget-save"]');
    await expect(save).toBeVisible();
    await save.scrollIntoViewIfNeeded();
    // Budget must be loaded (not the loading/error branch) for the button.
    await expect(page.locator('[data-testid="usage-budget-thresholds"]')).toBeVisible();

    const sample = await computedContrast(
      page,
      '[data-testid="usage-budget-save"]',
    );
    await record4218("contrast-usage-dark-save-budget.json", sample);
    await capture4218(page, "usage-dark-budget-1440");
    expect(
      sample.ratio,
      `Save budget dark contrast ${sample.ratio}:1 (${sample.foreground} on ${sample.background})`,
    ).toBeGreaterThanOrEqual(4.5);
  });

  test("D-B: light cost-attribution labels meet 4.5:1", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await installUsageSliceApi(page, []);
    await openApp(page, "/usage");

    const selectors = [
      '[data-slot="kpi-label"]',
      '[data-slot="kpi-sub"]',
      '[data-slot="range"]',
      '[data-slot="export-label"]',
      '[data-testid="usage-cost-attribution"] th',
      '[data-slot="chart-axis"]',
      '[data-slot="stacked-label"]',
    ];
    const samples: ContrastSample[] = [];
    for (const selector of selectors) {
      const target = page.locator(selector).first();
      await expect(target, selector).toBeVisible();
      await target.scrollIntoViewIfNeeded();
      samples.push(await computedContrast(page, selector));
    }
    await record4218("contrast-usage-light-labels.json", samples);
    await capture4218(page, "usage-light-labels-1440");

    const failing = samples.filter((sample) => sample.ratio < 4.5);
    expect(failing, JSON.stringify(failing, null, 2)).toEqual([]);
  });
});

// SAA-4218 — workflow residual. A workflow with an llm node carrying exec
// config, a human gate, and a declared per-run cap, so the meta line and the
// execution/governance inspector are all exercised.
const SAA_4218_WORKFLOW = {
  id: "workflow-4218",
  name: "Support triage",
  description: "Classify, gate and escalate a support ticket.",
  revision: 4,
  publishedRevision: 3,
  badge: "mixed",
  mix: { badge: "mixed", deterministic: 1, llm: 1, control: 1, total: 4, counts: {} },
  valid: true,
  issues: [],
  createdAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
  document: {
    entry: "trigger-1",
    variables: { cap: 40 },
    nodes: [
      { id: "trigger-1", kind: "trigger", label: "On ticket" },
      {
        id: "llm-1",
        kind: "llm",
        label: "Classify",
        prompt: "Classify the support ticket.",
        agentId: "agent-1",
        model: "gpt-5-mini",
        config: {
          maxOutputTokens: 512,
          exit: "json",
          cap: 3,
          tools: ["search", "calc"],
          runner: "cli",
          persona: "reviewer",
        },
      },
      { id: "human-1", kind: "human", label: "Approve", options: ["approve", "reject"] },
      { id: "notify-1", kind: "notify", label: "Escalate" },
    ],
    edges: [
      { from: "trigger-1", to: "llm-1" },
      { from: "llm-1", to: "human-1" },
      { from: "human-1", to: "notify-1" },
    ],
  },
};

async function installWorkflow4218Api(page: Page): Promise<Set2Api> {
  const api = await installSet2Api(page);
  // Registered after the set-2 fixture so it wins.
  await page.route("**/harness-api/workflows**", (route) =>
    json(route, 200, [SAA_4218_WORKFLOW]),
  );
  return api;
}

async function openWorkflow4218(page: Page): Promise<void> {
  await openApp(page, "/studio/workflows");
  await page.getByRole("button", { name: /Support triage/ }).click();
  await expect(page.locator('li[data-testid^="workflow-node-"]')).toHaveCount(4);
}

test.describe("SAA-4218 workflow canvas residual", () => {
  test("workflow-meta shows counts + cap and the inspector persists exec config", async ({
    page,
  }) => {
    await installWorkflow4218Api(page);
    await openWorkflow4218(page);

    const meta = page.locator('[data-testid="workflow-meta"]');
    await expect(meta).toBeVisible();
    await expect(meta).toContainText("4");
    await expect(meta).toContainText("1");
    const cap = page.locator('[data-testid="workflow-meta-cap"]');
    await expect(cap).toBeVisible();
    await expect(cap).toContainText("$40.00");
    // The human gate node renders and is counted in the meta line.
    await expect(
      page.locator('li[data-testid^="workflow-node-"][data-block-kind="human"]'),
    ).toHaveCount(1);

    // Select the llm node and edit through the execution & governance group.
    await page.locator('li[data-testid^="workflow-node-"][data-block-kind="llm"]').click();
    const exec = page.locator('[data-testid="inspector-exec"]');
    await expect(exec).toBeVisible();
    const execInputs = page.locator('[data-testid="inspector-exec"] [data-testid^="inspector-exec-"] input');
    await expect(execInputs).toHaveCount(6);
    await expect(execInputs.nth(0)).toHaveValue("512");
    await expect(execInputs.nth(1)).toHaveValue("json");
    await expect(execInputs.nth(2)).toHaveValue("3");
    await expect(execInputs.nth(3)).toHaveValue("search, calc");
    await expect(execInputs.nth(4)).toHaveValue("cli");
    await expect(execInputs.nth(5)).toHaveValue("reviewer");

    // Editing emits a config patch that persists on the block (re-bound input).
    await execInputs.nth(0).fill("1024");
    await expect(execInputs.nth(0)).toHaveValue("1024");
    await execInputs.nth(3).fill("search, calc, browse");
    await expect(execInputs.nth(3)).toHaveValue("search, calc, browse");

    await record4218("workflow-residual-functional.json", {
      meta: await meta.innerText(),
      cap: await cap.innerText(),
      execValues: await execInputs.evaluateAll((nodes) =>
        (nodes as HTMLInputElement[]).map((node) => node.value),
      ),
    });
    await capture4218(page, "workflow-residual-1440");
  });

  for (const viewport of SAA_4218_VIEWPORTS) {
    for (const scheme of ["light", "dark"] as const) {
      test(`workflow axe clean at ${viewport.name} ${scheme} (SAA-4218)`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        await installWorkflow4218Api(page);
        await openWorkflow4218(page);
        await page
          .locator('li[data-testid^="workflow-node-"][data-block-kind="llm"]')
          .click();
        await expect(
          page.locator('[data-testid="inspector-exec"]'),
        ).toBeVisible();

        const violations = await runAxe(page);
        const colorContrast = newViolations(violations).filter(
          (violation) => violation.id === "color-contrast",
        );
        const scrollableFocus = violations.filter(
          (violation) => violation.id === "scrollable-region-focusable",
        );
        const duplicates = await duplicateIds(page);

        await record4218(
          `axe-workflow-${viewport.name}-${scheme}.json`,
          { viewport, scheme, duplicates, colorContrast, scrollableFocus },
        );
        expect(
          colorContrast,
          JSON.stringify(colorContrast, null, 2),
        ).toEqual([]);
        expect(
          scrollableFocus,
          JSON.stringify(scrollableFocus, null, 2),
        ).toEqual([]);
        expect(duplicates).toEqual([]);
      });
    }
  }
});

// SAA-4218 — the batched evals family: suite list, execution, results and the
// prompt comparison. All four screens share the seeded suite/run.
test.describe("SAA-4218 evals family", () => {
  test("all four eval screens render their surfaces", async ({ page }) => {
    const api = await installSet2Api(page);
    const seeded = await seedEvalSuite(page, api);

    await openApp(page, "/evals");
    await expect(page.locator('[data-testid="evals-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="evals-suite-list"]')).toBeVisible();
    await expect(
      page.locator(`[data-testid="evals-suite-${seeded.suiteId}"]`),
    ).toBeVisible();
    await expect(page.locator('[data-testid="evals-tabs"]')).toBeVisible();
    await expect(page.locator('[data-testid="evals-definition"]')).toBeVisible();
    await expect(page.locator('[data-testid="evals-tiles"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="evals-recent-runs"]'),
    ).toBeVisible();
    await expect(page.locator(`[data-testid="evals-run-${seeded.runId}"]`))
      .toBeVisible();
    await capture4218(page, "evals-suites-1440");

    await openApp(page, `/evals/runs/${seeded.runId}`);
    await expect(page.locator('[data-testid="eval-run-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-run-bar"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-run-cases"]')).toContainText(
      "3 pass",
    );
    await expect(page.locator('[data-testid="eval-case-trace"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-run-trace"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-run-stop"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-run-rerun"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-run-results"]')).toBeVisible();
    await capture4218(page, "evals-run-1440");

    await openApp(page, `/evals/runs/${seeded.runId}/results`);
    await expect(
      page.locator('[data-testid="eval-results-page"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="eval-results-comparison"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="eval-results-trend"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="eval-results-distribution"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="eval-results-failing"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="eval-failing-case-2"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-results-export"]')).toBeVisible();
    await expect(page.locator('[data-testid="eval-results-promote"]')).toBeVisible();
    await capture4218(page, "evals-results-1440");

    await openApp(
      page,
      `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
    );
    await expect(page.locator('[data-testid="prompt-eval-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="prompt-eval-rail"]')).toBeVisible();
    await expect(page.locator('[data-testid="prompt-variant-A"]')).toBeVisible();
    await expect(page.locator('[data-testid="prompt-variant-B"]')).toBeVisible();
    await page.locator('[data-testid="prompt-eval-run"]').click();
    await expect(
      page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="prompt-eval-tiles"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="prompt-eval-comparison"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="prompt-eval-case"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="prompt-eval-regressions"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid^="prompt-model-"]').first(),
    ).toBeVisible();
    await expect(page.locator('[data-testid="prompt-eval-promote"]')).toBeVisible();
    await capture4218(page, "evals-prompt-1440");
  });

  for (const viewport of SAA_4218_VIEWPORTS) {
    for (const scheme of ["light", "dark"] as const) {
      test(`evals a11y + ids clean at ${viewport.name} ${scheme} (SAA-4218)`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        const api = await installSet2Api(page);
        const seeded = await seedEvalSuite(page, api);

        const screens: Array<{ name: string; path: string }> = [
          { name: "suites", path: `/evals/${seeded.suiteId}` },
          { name: "run", path: `/evals/runs/${seeded.runId}` },
          { name: "results", path: `/evals/runs/${seeded.runId}/results` },
          {
            name: "prompt",
            path: `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
          },
        ];

        const evidence: Record<string, unknown> = {};
        for (const screen of screens) {
          await openApp(page, screen.path);
          if (screen.name === "prompt") {
            await page.locator('[data-testid="prompt-eval-run"]').click();
            await expect(
              page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
            ).toBeVisible();
          }
          const violations = await runAxe(page);
          const colorContrast = newViolations(violations).filter(
            (violation) => violation.id === "color-contrast",
          );
          const scrollableFocus = violations.filter(
            (violation) => violation.id === "scrollable-region-focusable",
          );
          const duplicates = await duplicateIds(page);
          evidence[screen.name] = {
            duplicates,
            colorContrast,
            scrollableFocus,
          };
        }
        await record4218(
          `axe-evals-${viewport.name}-${scheme}.json`,
          { viewport, scheme, evidence },
        );
        for (const [screenName, raw] of Object.entries(evidence)) {
          const { duplicates, colorContrast, scrollableFocus } = raw as {
            duplicates: string[];
            colorContrast: AxeViolation[];
            scrollableFocus: AxeViolation[];
          };
          expect(
            colorContrast,
            `${screenName}: ${JSON.stringify(colorContrast, null, 2)}`,
          ).toEqual([]);
          expect(
            scrollableFocus,
            `${screenName}: ${JSON.stringify(scrollableFocus, null, 2)}`,
          ).toEqual([]);
          expect(duplicates, `${screenName} duplicate ids`).toEqual([]);
        }
      });
    }
  }
});

// ---------------------------------------------------------------------------
// SAA-4225 (P9-A, parent SAA-3982) — re-verify the evals-family contrast +
// scroll-region a11y fix on the frozen built client (index 06fdc642…, main
// f6065031…, built 2026-12-12T20:46Z). Only the four evals screens changed:
//   C1 every `--dcf-alias-text-tertiary` -> `text-secondary`
//   C2/C4 pass/warn/fail text -> `state-*-strong`
//   C3 primary buttons + active chip -> `text-inverse` on brand fill
//   C5 trace body / prompt workspace -> role=region tabindex=0 focusable scroll
// Verification only; no product source is modified.
// ---------------------------------------------------------------------------

const SAA_4225_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4225-evidence",
);
const SAA_4225_SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/saa-4225",
);

async function record4225(name: string, payload: unknown): Promise<void> {
  await mkdir(SAA_4225_EVIDENCE_DIR, { recursive: true });
  await writeFile(
    resolve(SAA_4225_EVIDENCE_DIR, name),
    JSON.stringify(payload, null, 2),
  );
}

async function capture4225(page: Page, name: string): Promise<void> {
  await mkdir(SAA_4225_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SAA_4225_SCREENSHOT_DIR, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

interface ContrastTarget {
  token: "C1" | "C2" | "C3";
  selector: string;
}

// Selectors are chosen to be present for the deterministic 4-case seed
// (3 pass / 1 fail => gate "fail", pass-rate 0.75). C1 = labels/crumbs/table
// heads, C2 = pass/warn/fail pills+values (C4 is the same token family),
// C3 = primary buttons / active chip (inverse text on brand fill).
const SAA_4225_TARGETS: Record<string, ContrastTarget[]> = {
  evals: [
    { token: "C1", selector: '[data-slot="crumb"]' },
    { token: "C1", selector: '[data-slot="tile-label"]' },
    { token: "C1", selector: '[data-slot="tile-sub"]' },
    { token: "C1", selector: '[data-slot="table-head"]' },
    { token: "C1", selector: '[data-slot="item-meta"]' },
    { token: "C2", selector: '[data-slot="suite-rate"][data-state="fail"]' },
    { token: "C2", selector: '[data-slot="pill"][data-state="fail"]' },
    { token: "C3", selector: '[data-testid="evals-new-run"] button' },
  ],
  run: [
    { token: "C1", selector: '[data-slot="crumb"]' },
    { token: "C1", selector: '[data-slot="table-head"]' },
    { token: "C1", selector: '[data-slot="case-id"]' },
    { token: "C1", selector: '[data-slot="help"]' },
    { token: "C1", selector: '[data-slot="grade-reason"]' },
    { token: "C2", selector: '[data-slot="pill"][data-state="fail"]' },
    { token: "C2", selector: '[data-slot="case-status"][data-state="pass"]' },
    { token: "C2", selector: '[data-slot="case-status"][data-state="fail"]' },
    { token: "C2", selector: '[data-slot="grade-score"][data-state="pass"]' },
    { token: "C3", selector: '[data-testid="eval-run-results"] button' },
  ],
  results: [
    { token: "C1", selector: '[data-slot="crumb"]' },
    { token: "C1", selector: '[data-slot="table-head"]' },
    { token: "C1", selector: '[data-slot="tile-label"]' },
    { token: "C1", selector: '[data-slot="tile-sub"]' },
    { token: "C1", selector: '[data-slot="muted"]' },
    { token: "C2", selector: '[data-slot="tile-value"][data-state="pass"]' },
    { token: "C2", selector: '[data-slot="tile-value"][data-state="fail"]' },
    { token: "C2", selector: '[data-slot="pill"][data-state="warn"]' },
    { token: "C2", selector: '[data-slot="mono"][data-state="fail"]' },
    { token: "C2", selector: '[data-slot="num"][data-state="fail"]' },
    { token: "C3", selector: '[data-testid="eval-results-promote"] button' },
  ],
  prompt: [
    { token: "C1", selector: '[data-slot="crumb"]' },
    { token: "C1", selector: '[data-slot="label"]' },
    { token: "C1", selector: '[data-slot="table-head"]' },
    { token: "C1", selector: '[data-slot="muted"]' },
    { token: "C1", selector: '[data-slot="tile-label"]' },
    { token: "C1", selector: '[data-slot="tile-sub"]' },
    { token: "C2", selector: '[data-slot="tile-value"][data-state="pass"]' },
    { token: "C2", selector: '[data-slot="pill"][data-state="pass"]' },
    { token: "C2", selector: '[data-slot="pill"][data-state="warn"]' },
    { token: "C2", selector: '[data-slot="pill"][data-state="fail"]' },
    { token: "C2", selector: '[data-slot="regression-delta"]' },
    { token: "C3", selector: '[data-testid="prompt-eval-run"] button' },
    {
      token: "C3",
      selector: '[data-testid^="prompt-model-"][data-state="active"] button',
    },
  ],
};

async function measure4225(
  page: Page,
  screen: string,
  targets: ContrastTarget[],
  records: Array<Record<string, unknown>>,
): Promise<void> {
  for (const target of targets) {
    const locator = page.locator(target.selector).first();
    await expect(locator, `${screen} ${target.token} ${target.selector}`).toBeVisible();
    await locator.scrollIntoViewIfNeeded();
    const sample = await computedContrast(page, target.selector);
    records.push({ screen, token: target.token, ...sample });
  }
}

async function scrollRegion4225(
  page: Page,
  selector: string,
): Promise<{
  scrollable: boolean;
  before: number;
  after: number;
  scrollHeight: number;
  clientHeight: number;
}> {
  return page.evaluate((sel) => {
    const element = document.querySelector(sel) as HTMLElement | null;
    if (!element) throw new Error(`scroll region not found: ${sel}`);
    const before = element.scrollTop;
    const scrollable = element.scrollHeight > element.clientHeight + 1;
    element.scrollTop = element.scrollHeight;
    const after = element.scrollTop;
    return {
      scrollable,
      before,
      after,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    };
  }, selector);
}

test.describe("SAA-4225 evals family contrast", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`C1/C2/C3 computed contrast >= 4.5 — ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1440, height: 900 });
      const api = await installSet2Api(page);
      const seeded = await seedEvalSuite(page, api);

      const routes: Record<string, string> = {
        evals: `/evals/${seeded.suiteId}`,
        run: `/evals/runs/${seeded.runId}`,
        results: `/evals/runs/${seeded.runId}/results`,
        prompt: `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
      };

      const records: Array<Record<string, unknown>> = [];
      for (const [screen, path] of Object.entries(routes)) {
        await openApp(page, path);
        if (scheme === "dark" && screen === "evals") {
          await expect(page.locator("body[data-ds-dark-theme]")).toHaveCount(1);
        }
        if (screen === "prompt") {
          await page.locator('[data-testid="prompt-eval-run"]').click();
          await expect(
            page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
          ).toBeVisible();
        }
        await measure4225(page, screen, SAA_4225_TARGETS[screen], records);
        await capture4225(page, `contrast-${screen}-${scheme}`);
      }

      await record4225(`contrast-${scheme}.json`, records);
      const failing = records.filter((record) => (record["ratio"] as number) < 4.5);
      expect(
        failing,
        `contrast below 4.5 (${scheme}): ${JSON.stringify(failing, null, 2)}`,
      ).toEqual([]);
    });
  }
});

test.describe("SAA-4225 evals scroll-region keyboard", () => {
  for (const viewport of SAA_4218_VIEWPORTS) {
    test(`trace body and prompt workspace tabbable, focus ring, scroll (${viewport.name})`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      const api = await installSet2Api(page);
      const seeded = await seedEvalSuite(page, api);

      await openApp(page, `/evals/runs/${seeded.runId}`);
      const traceBody = '[data-slot="trace-body"]';
      await expect(page.locator(traceBody)).toHaveAttribute("role", "region");
      await expect(page.locator(traceBody)).toHaveAttribute("tabindex", "0");
      await expect(page.locator(traceBody)).toHaveAttribute("aria-label", /.+/);
      const erOutline = await tabToSelector(page, traceBody, 250);
      expect(erOutline, `er-body outline ${erOutline}`).toMatch(/solid/);
      expect(erOutline).not.toMatch(/none|0px/);
      const erScroll = await scrollRegion4225(page, traceBody);

      await openApp(
        page,
        `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
      );
      await page.locator('[data-testid="prompt-eval-run"]').click();
      await expect(
        page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
      ).toBeVisible();
      const promptWorkspace = '[data-slot="workspace"]';
      await expect(page.locator(promptWorkspace)).toHaveAttribute("role", "region");
      await expect(page.locator(promptWorkspace)).toHaveAttribute("tabindex", "0");
      await expect(page.locator(promptWorkspace)).toHaveAttribute("aria-label", /.+/);
      const peOutline = await tabToSelector(page, promptWorkspace, 250);
      expect(peOutline, `pe-right outline ${peOutline}`).toMatch(/solid/);
      expect(peOutline).not.toMatch(/none|0px/);
      const peScroll = await scrollRegion4225(page, promptWorkspace);

      await record4225(`keyboard-${viewport.name}.json`, {
        erOutline,
        erScroll,
        peOutline,
        peScroll,
      });

      if (viewport.name === "390x844") {
        expect(erScroll.scrollable, JSON.stringify(erScroll)).toBe(true);
        expect(erScroll.after).toBeGreaterThan(erScroll.before);
        expect(peScroll.scrollable, JSON.stringify(peScroll)).toBe(true);
        expect(peScroll.after).toBeGreaterThan(peScroll.before);
      }
    });
  }
});

test.describe("SAA-4225 evals axe", () => {
  for (const viewport of SAA_4218_VIEWPORTS) {
    for (const scheme of ["light", "dark"] as const) {
      test(`0 color-contrast / scrollable-region-focusable / dup ids — ${viewport.name} ${scheme}`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        const api = await installSet2Api(page);
        const seeded = await seedEvalSuite(page, api);

        const screens: Array<{ name: string; path: string }> = [
          { name: "evals", path: `/evals/${seeded.suiteId}` },
          { name: "run", path: `/evals/runs/${seeded.runId}` },
          { name: "results", path: `/evals/runs/${seeded.runId}/results` },
          {
            name: "prompt",
            path: `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
          },
        ];

        const evidence: Record<string, unknown> = {};
        for (const screen of screens) {
          await openApp(page, screen.path);
          if (screen.name === "prompt") {
            await page.locator('[data-testid="prompt-eval-run"]').click();
            await expect(
              page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
            ).toBeVisible();
          }
          const violations = await runAxe(page);
          const rawColorContrast = violations.filter(
            (violation) => violation.id === "color-contrast",
          );
          const colorContrast = newViolations(violations).filter(
            (violation) => violation.id === "color-contrast",
          );
          const scrollableFocus = violations.filter(
            (violation) => violation.id === "scrollable-region-focusable",
          );
          const duplicates = await duplicateIds(page);
          evidence[screen.name] = {
            duplicates,
            rawColorContrast,
            colorContrast,
            scrollableFocus,
          };
        }
        await record4225(
          `axe-${viewport.name}-${scheme}.json`,
          { viewport, scheme, evidence },
        );

        for (const [screenName, raw] of Object.entries(evidence)) {
          const { duplicates, colorContrast, scrollableFocus } = raw as {
            duplicates: string[];
            colorContrast: AxeViolation[];
            scrollableFocus: AxeViolation[];
          };
          expect(
            colorContrast,
            `${screenName} color-contrast: ${JSON.stringify(colorContrast, null, 2)}`,
          ).toEqual([]);
          expect(
            scrollableFocus,
            `${screenName} scrollable-region-focusable: ${JSON.stringify(scrollableFocus, null, 2)}`,
          ).toEqual([]);
          expect(duplicates, `${screenName} duplicate ids`).toEqual([]);
        }
      });
    }
  }
});

// ---------------------------------------------------------------------------
// SAA-4242 (P9-A, parent SAA-3982) — scoped re-verify of the single C4 fail-
// badge contrast defect (F1) from SAA-4225/SAA-4226. The failing-case status
// disc used a saturated danger fill in both themes (2.96:1 light / 1.66:1 dark).
// The fix pairs a pale tint with the strong danger text (also applied to the
// failing model output block, the removed diff line and the regression delta).
// Verification only; no product source is modified and the SAA-4225 tests are
// left untouched so their pass proves the fix, not a test edit.
// ---------------------------------------------------------------------------

const SAA_4242_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4242-evidence",
);
const SAA_4242_SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/saa-4242",
);

const SAA_4242_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
] as const;

async function record4242(name: string, payload: unknown): Promise<void> {
  await mkdir(SAA_4242_EVIDENCE_DIR, { recursive: true });
  await writeFile(
    resolve(SAA_4242_EVIDENCE_DIR, name),
    JSON.stringify(payload, null, 2),
  );
}

async function capture4242(page: Page, name: string): Promise<void> {
  await mkdir(SAA_4242_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SAA_4242_SCREENSHOT_DIR, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

test.describe("SAA-4242 fail-badge contrast re-verify", () => {
  for (const viewport of SAA_4242_VIEWPORTS) {
    for (const scheme of ["light", "dark"] as const) {
      test(`fail + pass badges >= 4.5:1 — ${viewport.name} ${scheme}`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        const api = await installSet2Api(page);
        const seeded = await seedEvalSuite(page, api);

        await openApp(page, `/evals/runs/${seeded.runId}`);
        await expect(
          page.locator('[data-slot="case-status"][data-state="fail"]').first(),
        ).toBeVisible();
        await expect(
          page.locator('[data-slot="case-status"][data-state="pass"]').first(),
        ).toBeVisible();

        const badgeFail = await computedContrast(
          page,
          '[data-slot="case-status"][data-state="fail"]',
        );
        const badgePass = await computedContrast(
          page,
          '[data-slot="case-status"][data-state="pass"]',
        );
        const pillFail = await computedContrast(
          page,
          '[data-slot="pill"][data-state="fail"]',
        );

        // Best-effort failing model output block (the other "same pairing"
        // instance). The seeded run cannot make the failing case active:
        // `selectCase` emits the caseId while `activeId` is matched against
        // result id, so selecting any case but the first falls back to
        // `results[0]` — a pre-existing selection seam, out of scope for this
        // contrast re-verify. Record whether the rule rendered rather than
        // failing on a selector that only appears with a non-first case active.
        await page
          .locator('[data-testid^="eval-case-"]', {
            has: page.locator('[data-slot="case-status"][data-state="fail"]'),
          })
          .first()
          .click();
        await page.waitForTimeout(150);
        const codeFailSelector = '[data-slot="code"][data-state="fail"]';
        const erCodeFailRendered = (await page.locator(codeFailSelector).count()) > 0;
        const codeFail = erCodeFailRendered
          ? await computedContrast(page, codeFailSelector)
          : null;

        await capture4242(page, `run-${viewport.name}-${scheme}`);

        // Prompt screen: the seeded fixture carries regressions but no
        // diffRemoved/diffAdded, so the removed diff line is not exercised;
        // record that plainly and still measure the rendered regression delta.
        await openApp(
          page,
          `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
        );
        await page.locator('[data-testid="prompt-eval-run"]').click();
        await expect(
          page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
        ).toBeVisible();
        const regCount = await page.locator('[data-slot="regression-row"]').count();
        const diffCount = await page.locator('[data-slot="diff"]').count();
        const regDetail =
          regCount > 0
            ? await computedContrast(page, '[data-slot="regression-delta"]')
            : null;
        const diff =
          diffCount > 0
            ? {
                del: await computedContrast(page, '[data-slot="diff-del"]'),
                add: await computedContrast(page, '[data-slot="diff-add"]'),
              }
            : null;

        const payload = {
          viewport,
          scheme,
          run: {
            badgeFail,
            badgePass,
            pillFail,
            erCodeFailRendered,
            codeFail,
          },
          prompt: {
            regCount,
            diffCount,
            diffExercised: diffCount > 0,
            regDetail,
            diff,
          },
        };
        await record4242(`contrast-${viewport.name}-${scheme}.json`, payload);

        expect(
          badgeFail.ratio,
          `fail badge: ${badgeFail.ratio}`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          badgePass.ratio,
          `pass badge: ${badgePass.ratio}`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          pillFail.ratio,
          `fail pill: ${pillFail.ratio}`,
        ).toBeGreaterThanOrEqual(4.5);
        if (codeFail) {
          expect(
            codeFail.ratio,
            `fail code: ${codeFail.ratio}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        if (regDetail) {
          expect(
            regDetail.ratio,
            `regression delta: ${regDetail.ratio}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        if (diff) {
          expect(
            diff.del.ratio,
            `diff del: ${diff.del.ratio}`,
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            diff.add.ratio,
            `diff add: ${diff.add.ratio}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});

// ---------------------------------------------------------------------------
// SAA-4255 (P9-A, parent SAA-3982) — re-verify the eval case-selection fix on
// the final frozen Phase-2 client. The prior Tester child SAA-4242 flagged that
// selecting any case but the first fell back to `results[0]`: `selectCase`
// emitted `result.caseId` while the trace pane and the active state were
// matched on `result.id`. The fix matches `result.id === id || result.caseId === id`
// in both `active` and `isActive`. Verification only; no product source is
// modified.
// ---------------------------------------------------------------------------

const SAA_4255_EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4255-evidence",
);
const SAA_4255_SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/saa-4255",
);

const SAA_4255_VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
] as const;

async function record4255(name: string, payload: unknown): Promise<void> {
  await mkdir(SAA_4255_EVIDENCE_DIR, { recursive: true });
  await writeFile(
    resolve(SAA_4255_EVIDENCE_DIR, name),
    JSON.stringify(payload, null, 2),
  );
}

async function capture4255(page: Page, name: string): Promise<void> {
  await mkdir(SAA_4255_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: resolve(SAA_4255_SCREENSHOT_DIR, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

async function activeCaseIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(
      document.querySelectorAll(
        '[data-testid^="eval-case-"][data-state="active"]',
      ),
    ).map((element) => element.getAttribute("data-testid") ?? ""),
  );
}

test.describe("SAA-4255 eval case selection fix", () => {
  for (const viewport of SAA_4255_VIEWPORTS) {
    test(`second case activates its own trace and active state, back restores — ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      const api = await installSet2Api(page);
      const seeded = await seedEvalSuite(page, api);

      await openApp(page, `/evals/runs/${seeded.runId}`);
      await expect(page.locator('[data-testid="eval-run-page"]')).toBeVisible();
      const trace = page.locator('[data-testid="eval-case-trace"]');

      // Default (no click): the first result (case-1 pass) is the active trace.
      await expect(trace).toContainText("case-1");
      await expect(trace).toContainText("Where is my refund?");
      await expect(
        page.locator('[data-testid="eval-case-case-1"]'),
      ).toHaveAttribute("data-state", "active");
      await expect(
        page.locator('[data-testid="eval-case-case-2"]'),
      ).toHaveAttribute("data-state", "inactive");
      const initial = {
        active: await activeCaseIds(page),
        trace: await trace.innerText(),
      };

      // Activate the second case (the failing one: cancel -> billing).
      await page.locator('[data-testid="eval-case-case-2"]').click();
      await expect(trace).toContainText("case-2");
      await expect(trace).toContainText("Cancel my subscription");
      await expect(trace).toContainText("billing");
      await expect(
        page.locator('[data-testid="eval-case-case-2"]'),
      ).toHaveAttribute("data-state", "active");
      await expect(
        page.locator('[data-testid="eval-case-case-1"]'),
      ).toHaveAttribute("data-state", "inactive");
      // The failing output <pre> (previously unreachable via selection) now
      // renders because the second, failing case is actually active.
      await expect(
        page.locator('[data-slot="code"][data-state="fail"]'),
      ).toHaveCount(1);
      const second = {
        active: await activeCaseIds(page),
        trace: await trace.innerText(),
      };
      await capture4255(page, `second-case-${viewport.name}`);

      // Clicking back to the first restores it.
      await page.locator('[data-testid="eval-case-case-1"]').click();
      await expect(trace).toContainText("case-1");
      await expect(trace).toContainText("Where is my refund?");
      await expect(
        page.locator('[data-testid="eval-case-case-1"]'),
      ).toHaveAttribute("data-state", "active");
      await expect(
        page.locator('[data-testid="eval-case-case-2"]'),
      ).toHaveAttribute("data-state", "inactive");
      const restored = {
        active: await activeCaseIds(page),
        trace: await trace.innerText(),
      };

      await record4255(`case-selection-${viewport.name}.json`, {
        viewport,
        initial,
        second,
        restored,
      });

      expect(initial.active).toEqual(["eval-case-case-1"]);
      expect(second.active).toEqual(["eval-case-case-2"]);
      expect(restored.active).toEqual(["eval-case-case-1"]);
      expect(second.trace).toContain("case-2");
      expect(second.trace).toContain("Cancel my subscription");
      expect(second.trace).not.toContain("Where is my refund?");
      expect(restored.trace).toContain("Where is my refund?");
    });
  }
});

test.describe("SAA-4255 fail/pass badge contrast on the new chunk", () => {
  for (const viewport of SAA_4255_VIEWPORTS) {
    for (const scheme of ["light", "dark"] as const) {
      test(`badges >= 4.5:1 — ${viewport.name} ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        const api = await installSet2Api(page);
        const seeded = await seedEvalSuite(page, api);

        await openApp(page, `/evals/runs/${seeded.runId}`);
        await expect(
          page.locator('[data-slot="case-status"][data-state="fail"]').first(),
        ).toBeVisible();
        await expect(
          page.locator('[data-slot="case-status"][data-state="pass"]').first(),
        ).toBeVisible();
        const badgeFail = await computedContrast(
          page,
          '[data-slot="case-status"][data-state="fail"]',
        );
        const badgePass = await computedContrast(
          page,
          '[data-slot="case-status"][data-state="pass"]',
        );

        // The regression delta is measured only when the seeded prompt
        // comparison actually renders a regression row.
        await openApp(
          page,
          `/evals/prompt?suiteId=${seeded.suiteId}&prompt=Classify%20the%20ticket`,
        );
        await page.locator('[data-testid="prompt-eval-run"]').click();
        await expect(
          page.locator('[data-testid="prompt-result-B-gpt-5-mini"]'),
        ).toBeVisible();
        const regCount = await page.locator('[data-slot="regression-row"]').count();
        const regDetail =
          regCount > 0
            ? await computedContrast(page, '[data-slot="regression-delta"]')
            : null;

        await record4255(`contrast-${viewport.name}-${scheme}.json`, {
          viewport,
          scheme,
          badgeFail,
          badgePass,
          regCount,
          regDetail,
        });

        expect(badgeFail.ratio, `fail badge: ${badgeFail.ratio}`)
          .toBeGreaterThanOrEqual(4.5);
        expect(badgePass.ratio, `pass badge: ${badgePass.ratio}`)
          .toBeGreaterThanOrEqual(4.5);
        if (regDetail) {
          expect(regDetail.ratio, `pe-reg__d: ${regDetail.ratio}`)
            .toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});

test.describe("SAA-4255 axe on /evals/runs/:runId", () => {
  for (const viewport of SAA_4255_VIEWPORTS) {
    for (const scheme of ["light", "dark"] as const) {
      test(`0 color-contrast / scrollable-region-focusable / dup ids — ${viewport.name} ${scheme}`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        const api = await installSet2Api(page);
        const seeded = await seedEvalSuite(page, api);

        await openApp(page, `/evals/runs/${seeded.runId}`);
        // Scan with the second (failing) case active so the fail-code surface
        // is part of the audited DOM too.
        await page.locator('[data-testid="eval-case-case-2"]').click();
        await expect(page.locator('[data-testid="eval-case-trace"]'))
          .toContainText("case-2");

        const violations = await runAxe(page);
        const colorContrast = newViolations(violations).filter(
          (violation) => violation.id === "color-contrast",
        );
        const scrollableFocus = violations.filter(
          (violation) => violation.id === "scrollable-region-focusable",
        );
        const duplicates = await duplicateIds(page);

        await record4255(`axe-run-${viewport.name}-${scheme}.json`, {
          viewport,
          scheme,
          colorContrast,
          scrollableFocus,
          duplicates,
        });

        expect(
          colorContrast,
          JSON.stringify(colorContrast, null, 2),
        ).toEqual([]);
        expect(
          scrollableFocus,
          JSON.stringify(scrollableFocus, null, 2),
        ).toEqual([]);
        expect(duplicates).toEqual([]);
      });
    }
  }
});

async function sweep4255(
  page: Page,
  evidenceFile: string,
  name: string,
): Promise<void> {
  const api = await installSet2Api(page);
  const { suiteId, runId } = await seedEvalSuite(page, api);

  const routes = [
    "/providers",
    "/runners",
    "/usage",
    "/chat/chat-fixture",
    "/studio/workflows",
    "/extensions",
    "/extensions/providers",
    "/studio/agents",
    "/integrations",
    "/evals",
    `/evals/${suiteId}`,
    `/evals/runs/${runId}`,
    `/evals/runs/${runId}/results`,
    "/evals/prompt",
    "/workspaces",
    "/workspaces/ws-1",
  ];

  const errors: string[] = [];
  const badResponses: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("response", (response) => {
    if (response.status() >= 400) {
      badResponses.push(
        `${response.status()} ${response.request().method()} ${response.url()}`,
      );
    }
  });

  const results: Array<Record<string, unknown>> = [];
  const failures: string[] = [];
  for (const route of routes) {
    errors.length = 0;
    badResponses.length = 0;
    await openApp(page, route);
    await page.waitForTimeout(400);
    const duplicates = await duplicateIds(page);
    const overflow = await overflowsHorizontally(page);
    results.push({
      route,
      consoleErrors: [...errors],
      badResponses: [...badResponses],
      duplicates,
      overflow,
    });
    if (errors.length) failures.push(`${route}: console ${errors.join(" | ")}`);
    if (badResponses.length) {
      failures.push(`${route}: >=400 ${badResponses.join(" | ")}`);
    }
    if (duplicates.length) {
      failures.push(`${route}: duplicate ids ${duplicates.join(", ")}`);
    }
    if (overflow) failures.push(`${route}: horizontal overflow`);
  }

  await record4255(evidenceFile, { name, routes: results });
  expect(results).toHaveLength(16);
  expect(failures).toEqual([]);
}

test.describe("SAA-4255 16-route sweep", () => {
  test("desktop (1440x900) mounts cleanly", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await sweep4255(page, "route-sweep.json", "desktop-1440x900");
  });

  test("mobile (390x844) mounts cleanly", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sweep4255(page, "route-sweep-mobile.json", "mobile-390x844");
  });
});

// ---------------------------------------------------------------------------
// SAA-4651 / SAA-4566 accessibility numeric score
// ---------------------------------------------------------------------------

const SAA_4566_A11Y_DIR = resolve(
  process.cwd(),
  "workdocs/reports/saa-4651-a11y",
);

interface ScoredAxeSurfaceRun {
  score: number;
  violations: AxeViolation[];
  passes: string[];
  incomplete: string[];
  inapplicable: string[];
}

/**
 * Run axe on one scoped surface and compute the rule-level pass rate over the
 * rules axe could decide (passes + violations), matching the project's
 * accessibility scoring convention.
 */
async function runScopedAxeScore(
  page: Page,
  selector: string,
): Promise<ScoredAxeSurfaceRun> {
  const present = await page.evaluate(
    () =>
      typeof (window as unknown as { axe?: unknown }).axe !== "undefined",
  );
  if (!present) await page.addScriptTag({ path: AXE_SCRIPT });
  const raw = await page.evaluate(
    async ({ selector }) => {
      const target = document.querySelector(selector);
      if (!target) throw new Error(`axe target not found: ${selector}`);
      const { axe } = window as unknown as {
        axe: {
          run: (
            context: Element,
            options: { runOnly: { type: string; values: string[] } },
          ) => Promise<{
            violations: Array<{
              id: string;
              impact?: string | null;
              nodes: Array<{ target: string[]; html: string }>;
            }>;
            passes: Array<{ id: string }>;
            incomplete: Array<{ id: string }>;
            inapplicable: Array<{ id: string }>;
          }>;
        };
      };
      const result = await axe.run(target, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return {
        violations: result.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact ?? null,
          nodes: violation.nodes.map((node) => ({
            target: node.target,
            html: node.html,
          })),
        })),
        passes: result.passes.map((rule) => rule.id),
        incomplete: result.incomplete.map((rule) => rule.id),
        inapplicable: result.inapplicable.map((rule) => rule.id),
      };
    },
    { selector },
  );
  const failing = raw.violations.map((violation) => violation.id);
  const applicable = [...raw.passes, ...failing];
  const score = applicable.length
    ? Math.round((100 * raw.passes.length) / applicable.length)
    : 0;
  return { ...raw, score };
}

async function auditSaa4566Surface(
  page: Page,
  selector: string,
  name: string,
): Promise<ScoredAxeSurfaceRun> {
  const run = await runScopedAxeScore(page, selector);
  const failing = run.violations.map(
    (violation) =>
      `${violation.id} [${violation.impact ?? "n/a"}] :: ` +
      violation.nodes.map((node) => node.target.join(" ")).join(", "),
  );
  const summary =
    `A11Y SAA-4566 ${name} score=${run.score}%` +
    (failing.length ? `; failing: ${failing.join(" | ")}` : "");
  console.log(summary);
  await mkdir(SAA_4566_A11Y_DIR, { recursive: true });
  await writeFile(
    resolve(SAA_4566_A11Y_DIR, `${name}.json`),
    JSON.stringify({ name, selector, ...run }, null, 2),
  );
  expect(run.score, summary).toBeGreaterThanOrEqual(95);
  return run;
}

test.describe("SAA-4566 accessibility score", () => {
  test("settings page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await installSet2Api(page);
    await openApp(page, "/settings");
    await expect(page.locator(".harness-settings-page__save")).toBeVisible();
    await auditSaa4566Surface(
      page,
      '[data-testid="settings-page"]',
      "settings-page",
    );
  });

  test("scoped session settings", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installScopedSessionFixture(page);
    await openApp(page, `/chat/${SCOPED_FIXTURE_ID}`);
    await page.locator(".harness-session-panel__toggle").click();
    await expect(page.locator('[data-testid="session-settings"]')).toBeVisible();
    await auditSaa4566Surface(
      page,
      '[data-testid="session-settings"]',
      "session-settings-scoped",
    );
  });

  test("normal session surface", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installChatFixtureRoutes(page);
    await openApp(page, `/chat/${CHAT_FIXTURE_ID}`);
    await expect(page.locator('[data-testid="chat-inspector"]')).toBeVisible();
    await auditSaa4566Surface(
      page,
      ".harness-chat-page__conversation",
      "session-settings-normal",
    );
  });

  test("involved Graph tab", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await installSet2Api(page);
    await installBoardPlugin(page);
    await installServerInvolvedFixtureRoutes(page);
    await openApp(page, `/chat/${SERVER_INVOLVED_FIXTURE_ID}`);
    await page.locator('[data-testid="chat-inspector-tab-graph"]').click();
    await expect(page.locator('[data-testid="chat-inspector-graph"]')).toBeVisible();
    await auditSaa4566Surface(
      page,
      '[data-testid="chat-inspector"]',
      "involved-graph-tab",
    );
  });

  test("mobile sidebar drawer", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installSet2Api(page);
    await openApp(page, "/chat");
    const toggle = page.locator('[data-testid="sidebar-toggle"]');
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.locator('[data-testid="context-sidebar"]')).toBeVisible();
    await auditSaa4566Surface(
      page,
      '[data-testid="context-sidebar"]',
      "mobile-sidebar-drawer",
    );
  });
});
