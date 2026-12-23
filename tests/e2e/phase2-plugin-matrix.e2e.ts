// SAA-3560 P6: all-plugin gating matrix.
//
// One data-driven spec per installed plugin. For every plugin it proves, with
// the plugin toggled through the real `/plugins` switch against a stateful
// harness REST fixture:
//   1. enable  -> exactly its catalog contributions, route/tab/panel surface,
//                 and backend endpoint are present and working;
//   2. disable -> its contributions are absent: gated route redirects to
//                 `/chat`, the tab drops off `/plugins`, the panel unmounts, the
//                 backend endpoint stops serving, and no placeholder /
//                 "not enabled"/"disabled" banner leaks onto the surface;
//   3. no orphan -> a second plugin's surface and contributions survive the
//                 disable untouched.

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import {
  HARNESS_API_BASE,
  FILES_SETTINGS,
  WORKFLOW_SETTINGS,
  mockHarnessApi,
} from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/phase2-p6/plugin-matrix"
);

type Kind =
  | "page"
  | "panel"
  | "statusItem"
  | "settingsSection"
  | "inspectorTab"
  | "boardSource"
  | "boardColumn"
  | "usageWidget"
  | "agentRunner"
  | "llmProvider"
  | "theme";

interface Contribution {
  kind: Kind;
  id: string;
  [key: string]: unknown;
}

interface Endpoint {
  path: string;
  kind: "json" | "text";
  body: unknown;
}

interface PluginSpec {
  key: string;
  name: string;
  route?: string;
  routeSelector?: string;
  tabLabel?: string;
  panelId?: string;
  /** Render panel on `/plugin-demo` (sidebar) rather than the shell dock. */
  panelInDemo?: boolean;
  /** Known model field label that proves the panel mounted a real form. */
  panelFieldLabel?: string;
  contributions: Contribution[];
  endpoint?: Endpoint;
}

const page = (id: string, path: string, component: string): Contribution => ({
  kind: "page",
  id,
  path,
  component,
  title: id,
  order: 10,
});

// First-party `@panel` settings model: the contribution names the exported
// class (`component`) and the plugin manifest id (`pluginId`) the server
// catalog uses, so the client resolves it from that plugin's static `./ui`
// module and renders the decorated model form instead of the fallback.
const panel = (
  id: string,
  title: string,
  component: string,
  pluginId: string
): Contribution => ({
  kind: "panel",
  id,
  slot: "sidebar",
  title,
  component,
  pluginId,
});

const SPECS: PluginSpec[] = [
  {
    key: "board",
    name: "@decaf-ts/harness-board",
    route: "/board",
    routeSelector: '[data-testid="board-page"]',
    contributions: [
      page("board", "/board", "HarnessBoardPage"),
      { kind: "boardSource", id: "local", label: "Local" },
      {
        kind: "boardColumn",
        id: "todo",
        title: "To Do",
        sourceId: "local",
        order: 20,
      },
    ],
    endpoint: { path: "/board/sources", kind: "json", body: [] },
  },
  {
    key: "board-github",
    name: "@decaf-ts/harness-board-github",
    contributions: [{ kind: "boardSource", id: "github", label: "GitHub" }],
  },
  {
    key: "board-jira",
    name: "@decaf-ts/harness-board-jira",
    contributions: [{ kind: "boardSource", id: "jira", label: "Jira" }],
  },
  {
    key: "browser",
    name: "@decaf-ts/harness-browser",
    contributions: [],
  },
  {
    key: "commands",
    name: "@decaf-ts/harness-commands",
    contributions: [],
    endpoint: {
      path: "/custom-commands",
      kind: "json",
      body: { ok: true, value: { commands: [], diagnostics: [] } },
    },
  },
  {
    key: "usage",
    name: "@decaf-ts/harness-usage",
    route: "/usage",
    routeSelector: '[data-testid="usage-cost-page"]',
    contributions: [
      page("usage", "/usage", "DcfHarnessUsageScreensComponent"),
      {
        kind: "usageWidget",
        id: "usage.by-model",
        label: "By model",
        order: 10,
      },
      {
        kind: "usageWidget",
        id: "usage.by-agent",
        label: "By agent",
        order: 20,
      },
    ],
    endpoint: { path: "/ai/cost", kind: "json", body: [] },
  },
  {
    key: "creator",
    name: "@decaf-ts/harness-creator",
    route: "/creator",
    routeSelector: "ngx-harness-creator-page",
    tabLabel: "Creator",
    contributions: [
      { kind: "theme", id: "creator", name: "creator", stylesheets: [] },
    ],
    endpoint: { path: "/creator/requests", kind: "json", body: [] },
  },
  // A reference plugin (`decaf.plugin.reference`): only this mocked server lists it, a real one never does.
  {
    key: "dummy",
    name: "@decaf-ts/harness-dummy",
    route: "/plugin-demo",
    routeSelector: "ngx-harness-plugin-demo-page",
    panelId: "dummy.ping",
    contributions: [
      { kind: "panel", id: "dummy.ping", slot: "dock", title: "Dummy" },
    ],
    endpoint: { path: "/dummy/ping", kind: "text", body: "DUMMY PLUGIN OK" },
  },
  {
    key: "evals",
    name: "@decaf-ts/harness-evals",
    route: "/evals",
    routeSelector: '[data-testid="evals-page"]',
    contributions: [
      page("evals", "/evals", "HarnessEvalsPage"),
      page("evals.prompt", "/evals/prompt", "HarnessPromptEvalPage"),
    ],
    endpoint: { path: "/evals", kind: "json", body: [] },
  },
  {
    key: "extensions-marketplace",
    name: "@decaf-ts/harness-extensions-marketplace",
    route: "/extensions",
    routeSelector: "ngx-harness-plugins-page",
    tabLabel: "Marketplace",
    contributions: [
      page(
        "extensions.marketplace",
        "/extensions",
        "HarnessExtensionsMarketplace"
      ),
    ],
    endpoint: { path: "/marketplace/catalog", kind: "json", body: [] },
  },
  {
    key: "files",
    name: "@decaf-ts/harness-files",
    panelId: "files.settings",
    panelInDemo: true,
    panelFieldLabel: "Path mentions",
    contributions: [panel("files.settings", "Files", "FilesSettings", "files")],
    endpoint: { path: "/files/settings", kind: "json", body: FILES_SETTINGS },
  },
  {
    key: "git",
    name: "@decaf-ts/harness-git",
    contributions: [],
  },
  {
    key: "gen-ui",
    name: "@decaf-ts/harness-genui",
    panelId: "genui.settings",
    panelInDemo: true,
    panelFieldLabel: "Fence section",
    contributions: [
      panel("genui.settings", "Gen UI", "GenuiSettings", "genui"),
    ],
  },
  {
    key: "hooks",
    name: "@decaf-ts/harness-hooks",
    contributions: [],
  },
  {
    key: "inbox",
    name: "@decaf-ts/harness-inbox",
    route: "/inbox",
    routeSelector: "ngx-harness-inbox-page",
    tabLabel: "Inbox",
    contributions: [
      page("inbox", "/inbox", "HarnessInboxPage"),
      { kind: "statusItem", id: "inbox.badge", order: 45 },
    ],
    endpoint: { path: "/inbox", kind: "json", body: [] },
  },
  {
    key: "audit",
    name: "@decaf-ts/harness-audit",
    route: "/audit",
    routeSelector: "ngx-harness-audit-page",
    tabLabel: "Audit",
    contributions: [
      page("audit", "/audit", "HarnessAuditPage"),
      { kind: "statusItem", id: "audit.badge", order: 46 },
    ],
    endpoint: { path: "/audit", kind: "json", body: [] },
  },
  {
    key: "memory",
    name: "@decaf-ts/harness-memory",
    panelId: "memory.settings",
    panelInDemo: true,
    panelFieldLabel: "Master switch",
    contributions: [
      panel("memory.settings", "Memory", "MemorySettings", "memory"),
    ],
  },
  {
    key: "modlens",
    name: "@decaf-ts/harness-modlens",
    panelId: "modlens.settings",
    panelInDemo: true,
    panelFieldLabel: "Provider order",
    contributions: [
      panel("modlens.settings", "Modlens", "ModlensSettings", "modlens"),
    ],
  },
  {
    key: "office",
    name: "@decaf-ts/harness-office",
    contributions: [],
  },
  {
    key: "open-with",
    name: "@decaf-ts/harness-open-with",
    contributions: [],
  },
  {
    key: "projects",
    name: "@decaf-ts/harness-projects",
    route: "/projects",
    routeSelector: "ngx-decaf-harness-projects-page",
    contributions: [
      page("projects", "/projects", "HarnessProjectsPage"),
      {
        kind: "settingsSection",
        id: "projects",
        title: "Projects",
        component: "HarnessProjectSettings",
      },
    ],
    endpoint: { path: "/projects", kind: "json", body: [] },
  },
  {
    key: "providers",
    name: "@decaf-ts/harness-providers",
    contributions: [
      {
        kind: "llmProvider",
        id: "openai",
        label: "OpenAI",
        models: ["gpt-5-mini"],
        defaultModel: "gpt-5-mini",
        order: 1,
      },
    ],
    endpoint: { path: "/ai/providers", kind: "json", body: [] },
  },
  {
    key: "rewind",
    name: "@decaf-ts/harness-rewind",
    contributions: [],
  },
  {
    key: "runners",
    name: "@decaf-ts/harness-runners",
    route: "/runners",
    routeSelector: '[data-testid="runners-list"]',
    contributions: [
      page("runners", "/runners", "HarnessRunnersPage"),
      {
        kind: "agentRunner",
        id: "native",
        label: "Native",
        capabilities: ["llm"],
        order: 10,
      },
      {
        kind: "agentRunner",
        id: "opencode",
        label: "opencode",
        capabilities: ["cli"],
        order: 20,
      },
      {
        kind: "agentRunner",
        id: "claude-code",
        label: "Claude Code",
        capabilities: ["cli"],
        order: 30,
      },
      {
        kind: "agentRunner",
        id: "codex",
        label: "Codex",
        capabilities: ["cli"],
        order: 40,
      },
    ],
    endpoint: {
      path: "/runners",
      kind: "json",
      body: {
        catalogRevision: 1,
        assignedRunnerId: null,
        runners: [
          {
            id: "native",
            label: "Native",
            description: "Native agent runner",
            capabilities: ["llm"],
            order: 10,
            pluginId: "@decaf-ts/harness-runners",
            plugin: {
              installed: true,
              id: "@decaf-ts/harness-runners",
              name: "@decaf-ts/harness-runners",
              enabled: true,
              error: null,
            },
            health: { state: "healthy", reasons: [] },
            auth: {
              state: "not-required",
              required: [],
              present: [],
              missing: [],
            },
            registration: { registered: false, registeredAt: null },
            assignment: { assigned: false, assignedAt: null },
          },
        ],
      },
    },
  },
  {
    key: "sandbox-bwrap",
    name: "@decaf-ts/harness-sandbox-bwrap",
    contributions: [],
  },
  {
    key: "session-auto-resume",
    name: "@decaf-ts/harness-session-auto-resume",
    contributions: [],
  },
  {
    key: "skills",
    name: "@decaf-ts/harness-skills",
    contributions: [],
  },
  {
    key: "core",
    name: "@decaf-ts/harness-core",
    contributions: [],
  },
  {
    key: "studio-agents",
    name: "@decaf-ts/harness-studio-agents",
    route: "/studio/agents",
    routeSelector: '[data-testid="studio-agents-page"]',
    contributions: [
      page("studio.agents", "/studio/agents", "HarnessAgentLibrary"),
      {
        kind: "inspectorTab",
        id: "studio.agent",
        title: "Agent",
        component: "HarnessAgentEditor",
      },
    ],
    endpoint: { path: "/agents", kind: "json", body: [] },
  },
  {
    key: "studio-workflows",
    name: "@decaf-ts/harness-studio-workflows",
    route: "/studio/workflows",
    routeSelector: '[data-testid="studio-workflows-page"]',
    contributions: [
      page("studio.workflows", "/studio/workflows", "HarnessWorkflowCanvas"),
      {
        kind: "inspectorTab",
        id: "studio.workflow.block",
        title: "Block",
        component: "HarnessBlockInspector",
      },
    ],
    endpoint: { path: "/workflows", kind: "json", body: [] },
  },
  {
    key: "terminal",
    name: "@decaf-ts/harness-terminal",
    route: "/terminal",
    routeSelector: "ngx-harness-terminal-page",
    panelId: "terminal.settings",
    panelInDemo: true,
    panelFieldLabel: "Approval timeout (ms)",
    contributions: [
      page("terminal", "/terminal", "HarnessTerminalPage"),
      panel("terminal.settings", "Terminal", "TerminalSettings", "terminal"),
    ],
    endpoint: { path: "/terminal/interactions", kind: "json", body: [] },
  },
  {
    key: "webhook",
    name: "@decaf-ts/harness-webhook",
    contributions: [],
  },
  {
    key: "workflow",
    name: "@decaf-ts/harness-workflow",
    panelId: "workflow.settings",
    panelInDemo: true,
    panelFieldLabel: "Subagent max depth",
    contributions: [
      panel("workflow.settings", "Workflow", "WorkflowSettings", "workflow"),
    ],
    endpoint: {
      path: "/workflow/settings",
      kind: "json",
      body: WORKFLOW_SETTINGS,
    },
  },
  {
    key: "workspaces",
    name: "@decaf-ts/harness-workspaces",
    route: "/workspaces",
    routeSelector: '[data-testid="workspaces-page"]',
    contributions: [
      page("workspaces", "/workspaces", "HarnessWorkspacesPage"),
    ],
    endpoint: { path: "/workspaces", kind: "json", body: [] },
  },
];

// Rail destinations are rendered from `HARNESS_DESTINATIONS` and identified
// only by their translated aria-label, so the disable assertion resolves the
// plugin's route to its label. Routes without a rail destination (creator,
// files, plugin-demo) are mapped too so a newly added rail item fails loudly.
const RAIL_LABEL_BY_ROUTE: Record<string, string> = {
  "/workspaces": "Workspaces",
  "/projects": "Projects",
  "/board": "Board",
  "/graph": "Graph",
  "/studio": "Studio",
  "/studio/agents": "Studio",
  "/studio/workflows": "Studio",
  "/extensions": "Extensions",
  "/evals": "Evals",
  "/usage": "Usage",
  "/inbox": "Inbox",
  "/audit": "Audit",
  "/terminal": "Terminal",
  "/creator": "Creator",
};

// Command-palette labels are translated command titles from
// `harness.command.*`; a disabled plugin must not keep its navigation command.
const COMMAND_LABEL_BY_ROUTE: Record<string, string> = {
  "/workspaces": "Open workspaces",
  "/projects": "Open projects",
  "/board": "Open board",
  "/graph": "Open graph",
  "/studio": "Open studio",
  "/studio/agents": "Open studio",
  "/studio/workflows": "Open studio",
  "/extensions": "Extensions marketplace",
  "/evals": "Evals",
  "/usage": "Open usage",
  "/inbox": "Inbox",
  "/audit": "Audit trail",
  "/terminal": "Open terminal",
  "/creator": "Creator console",
};

// Background endpoints the shell/page calls on navigation. After a plugin is
// disabled none of them may be requested again -- the gating is what keeps a
// stale rail/command from polling a torn-down endpoint.
const BACKGROUND_PATHS_BY_KEY: Record<string, readonly string[]> = {
  usage: ["/ai/cost/totals"],
  terminal: ["/terminal/interactions"],
  creator: ["/creator/requests"],
  files: ["/files/settings"],
};

const LIST_PATHS: Record<string, unknown> = {
  "/tasks": [],
  "/board/sources": [],
  "/projects": [],
  "/workspaces": [],
  "/agents": [],
  "/workflows": [],
  "/runners": [],
  "/ai/cost": [],
  "/ai/providers": [],
  "/evals": [],
  "/marketplace/catalog": [],
  "/creator/requests": [],
  "/terminal/interactions": [],
  "/inbox": [],
  "/audit": [],
};

const OBJECT_PATHS: Record<string, unknown> = {
  "/board": {
    sources: [],
    columns: [{ id: "todo", title: "To Do", statuses: ["todo"], tasks: [] }],
  },
  "/ai/routing": { configured: false, plan: { primary: null, cheap: null } },
  "/inbox/badge": { unread: 0 },
  "/audit/count": { total: 0 },
};

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

interface MatrixState {
  readonly enabled: Set<string>;
}

async function installMatrix(
  pageRef: Page,
  initialEnabled: readonly string[]
): Promise<MatrixState> {
  const enabled = new Set(initialEnabled);
  let revision = 1;

  await mockHarnessApi(pageRef, {
    plugins: [],
    creatorStatus: {
      unlocked: false,
      provider: null,
      skills: 0,
      revision: 1,
      source: null,
    },
    skills: [],
    unlockedSkills: [],
  });

  const statuses = (): Array<Record<string, unknown>> =>
    SPECS.map((spec) => ({
      name: spec.name,
      version: "0.1.0",
      directory: `/plugins/${spec.key}`,
      bundles: ["base", "web-app"],
      enabled: enabled.has(spec.key),
      error: null,
    }));

  const catalog = (): Record<string, unknown> => {
    const out: {
      catalogRevision: number;
      panels: unknown[];
      pages: unknown[];
      flow: unknown[];
      theme: unknown[];
      locales: unknown[];
      llmProviders: unknown[];
      byKind: Record<string, unknown[]>;
    } = {
      catalogRevision: revision,
      panels: [],
      pages: [],
      flow: [],
      theme: [],
      locales: [],
      llmProviders: [],
      byKind: {},
    };
    for (const spec of SPECS) {
      if (!enabled.has(spec.key)) continue;
      for (const contribution of spec.contributions) {
        const entry = {
          ...contribution,
          pluginId:
            (contribution as { pluginId?: string }).pluginId ?? spec.key,
        };
        switch (contribution.kind) {
          case "page":
            out.pages.push(entry);
            break;
          case "panel":
            out.panels.push(entry);
            break;
          case "theme":
            out.theme.push(entry);
            break;
          case "llmProvider":
            out.llmProviders.push(entry);
            break;
          default:
            (out.byKind[contribution.kind] ??= []).push(entry);
        }
      }
    }
    return out;
  };

  await pageRef.route("**/harness-api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/harness-api/, "");
    const method = request.method();

    if (path === "/plugins" && method === "GET") {
      return json(route, 200, statuses());
    }

    if (path === "/plugins/ui-contributions" && method === "GET") {
      revision += 1;
      return json(route, 200, catalog());
    }

    const toggle = /^\/plugins\/([^/]+)\/(enable|disable)$/.exec(path);
    if (toggle && method === "POST") {
      const name = decodeURIComponent(toggle[1]);
      const spec = SPECS.find(
        (entry) => entry.name === name || entry.key === name
      );
      if (spec) {
        if (toggle[2] === "enable") enabled.add(spec.key);
        else enabled.delete(spec.key);
      }
      return json(
        route,
        200,
        statuses().find((entry) => entry["name"] === name) ?? statuses()[0]
      );
    }

    for (const spec of SPECS) {
      if (!spec.endpoint) continue;
      if (path === spec.endpoint.path) {
        if (!enabled.has(spec.key)) {
          return json(route, 404, { message: "plugin is not mounted" });
        }
        if (spec.endpoint.kind === "text") {
          return route.fulfill({
            status: 200,
            contentType: "text/plain",
            body: String(spec.endpoint.body),
          });
        }
        return json(route, 200, spec.endpoint.body);
      }
    }

    if (path === "/ai/cost/totals" && method === "GET") {
      return enabled.has("usage")
        ? json(route, 200, {
            totalCost: 1.25,
            currency: "USD",
            inputTokens: 100,
            outputTokens: 50,
            calls: 2,
          })
        : json(route, 404, { message: "Cost plugin is not mounted" });
    }
    if (path === "/graph" && method === "GET") {
      // The chat inspector's mini graph loads `GET /graph`. It is board-gated,
      // so a non-board plugin (including board-github / board-jira) must never
      // mount the inspector or trigger this request.
      return enabled.has("board")
        ? json(route, 200, { nodes: [], edges: [], order: [] })
        : json(route, 404, { message: "Board plugin is not mounted" });
    }
    if (path === "/files/settings" && method === "GET") {
      return enabled.has("files")
        ? json(route, 200, FILES_SETTINGS)
        : json(route, 404, { message: "Files plugin is not mounted" });
    }
    if (path === "/files/search" && method === "GET") {
      return enabled.has("files")
        ? json(route, 200, { files: [], truncated: false })
        : json(route, 404, { message: "Files plugin is not mounted" });
    }
    if (path === "/workflow/settings" && method === "GET") {
      return enabled.has("workflow")
        ? json(route, 200, WORKFLOW_SETTINGS)
        : json(route, 404, { message: "Workflow plugin is not mounted" });
    }

    if (LIST_PATHS[path] !== undefined)
      return json(route, 200, LIST_PATHS[path]);
    if (OBJECT_PATHS[path] !== undefined)
      return json(route, 200, OBJECT_PATHS[path]);

    return route.fallback();
  });

  return { enabled };
}

async function fetchCatalog(
  pageRef: Page
): Promise<{
  revision: number;
  entries: Array<{ kind: string; id: string; pluginId?: string }>;
}> {
  return pageRef.evaluate(async (base) => {
    const response = await fetch(`${base}/plugins/ui-contributions`, {
      headers: { Accept: "application/json" },
    });
    const body = (await response.json()) as Record<string, unknown>;
    const entries: Array<{ kind: string; id: string; pluginId?: string }> = [];
    const push = (kind: string, list: unknown) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        const entry = item as Record<string, unknown>;
        if (typeof entry["id"] === "string") {
          entries.push({
            kind,
            id: entry["id"],
            pluginId: entry["pluginId"] as string | undefined,
          });
        }
      }
    };
    push("page", body["pages"]);
    push("panel", body["panels"]);
    push("theme", body["theme"]);
    push("llmProvider", body["llmProviders"]);
    const byKind = body["byKind"] as Record<string, unknown> | undefined;
    for (const [kind, list] of Object.entries(byKind ?? {})) push(kind, list);
    return {
      revision: Number(body["catalogRevision"] ?? 0),
      entries,
    };
  }, HARNESS_API_BASE);
}

async function fetchEndpoint(
  pageRef: Page,
  path: string
): Promise<{ status: number; text: string }> {
  return pageRef.evaluate(
    async ({ base, path: endpoint }) => {
      const response = await fetch(`${base}${endpoint}`);
      return { status: response.status, text: await response.text() };
    },
    { base: HARNESS_API_BASE, path }
  );
}

async function openApp(pageRef: Page, path: string): Promise<void> {
  await pageRef.goto(path, { waitUntil: "domcontentloaded" });
  await pageRef.waitForSelector(".harness-shell", { timeout: 30_000 });
}

async function screenshot(pageRef: Page, name: string): Promise<void> {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await pageRef.screenshot({
    path: resolve(SCREENSHOT_DIR, `${name}.png`),
    animations: "disabled",
  });
}

function pluginCard(pageRef: Page, name: string) {
  return pageRef.locator(`article[data-plugin-name="${name}"]`);
}

function switchFor(pageRef: Page, name: string) {
  return pluginCard(pageRef, name).locator('button[role="switch"]');
}

function expectIds(
  entries: Array<{ kind: string; id: string }>,
  expected: Contribution[]
): void {
  for (const contribution of expected) {
    expect(
      entries.some(
        (entry) =>
          entry.kind === contribution.kind && entry.id === contribution.id
      ),
      `expected catalog to contain ${contribution.kind}:${contribution.id}`
    ).toBe(true);
  }
}

function expectAbsent(
  entries: Array<{ kind: string; id: string }>,
  expected: Contribution[]
): void {
  for (const contribution of expected) {
    expect(
      entries.some(
        (entry) =>
          entry.kind === contribution.kind && entry.id === contribution.id
      ),
      `expected catalog to omit ${contribution.kind}:${contribution.id}`
    ).toBe(false);
  }
}

async function expectNoRailDestination(
  pageRef: Page,
  label: string
): Promise<void> {
  await openApp(pageRef, "/chat");
  await expect(pageRef.locator('[data-testid="harness-shell"]')).toBeVisible();
  await expect(
    pageRef.locator(`ngx-decaf-harness-rail button[aria-label="${label}"]`),
    `rail must not offer destination "${label}"`
  ).toHaveCount(0);
}

async function expectNoCommand(pageRef: Page, label: string): Promise<void> {
  await openApp(pageRef, "/chat");
  await pageRef.locator('[data-testid="command-palette-trigger"]').click();
  const dialog = pageRef.getByRole("dialog", { name: "Command palette" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("option").filter({ hasText: label }),
    `command palette must not offer "${label}"`
  ).toHaveCount(0);
  await pageRef.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
}

async function expectNoRouterLinkTo(
  pageRef: Page,
  route: string
): Promise<void> {
  for (const host of ["/chat", "/plugins"]) {
    await openApp(pageRef, host);
    await expect(
      pageRef.locator(`a[href="${route}"], a[href^="${route}/"]`),
      `no anchor may target ${route}`
    ).toHaveCount(0);
  }
}

async function expectNoContributionOutsidePlugins(
  pageRef: Page,
  spec: PluginSpec
): Promise<void> {
  const ids = new Set<string>();
  if (spec.panelId) ids.add(spec.panelId);
  for (const contribution of spec.contributions) {
    ids.add(contribution.id);
  }
  for (const host of ["/chat", "/plugin-demo", "/settings"]) {
    await openApp(pageRef, host);
    expect(new URL(pageRef.url()).pathname.startsWith("/plugins")).toBe(false);
    for (const id of ids) {
      await expect(
        pageRef.locator(`[data-contribution-id="${id}"]`),
        `${id} must not render outside /plugins`
      ).toHaveCount(0);
    }
  }
}

async function assertEnabledSurface(
  pageRef: Page,
  spec: PluginSpec
): Promise<void> {
  const catalog = await fetchCatalog(pageRef);
  expectIds(catalog.entries, spec.contributions);

  if (spec.endpoint) {
    const response = await fetchEndpoint(pageRef, spec.endpoint.path);
    expect(
      response.status,
      `${spec.endpoint.path} should serve while enabled`
    ).toBe(200);
    if (spec.endpoint.kind === "text") {
      expect(response.text).toBe(String(spec.endpoint.body));
    }
  }

  if (spec.route && spec.routeSelector) {
    await openApp(pageRef, spec.route);
    expect(new URL(pageRef.url()).pathname.startsWith(spec.route)).toBe(true);
    await expect(pageRef.locator(spec.routeSelector).first()).toBeVisible();
  }

  if (spec.tabLabel) {
    await openApp(pageRef, "/plugins");
    await expect(
      pageRef.getByRole("tab", { name: spec.tabLabel, exact: true })
    ).toBeVisible();
  }

  if (spec.panelId) {
    if (spec.panelInDemo) {
      await openApp(pageRef, "/plugin-demo");
    } else {
      await openApp(pageRef, "/plugins");
    }
    const panelLocator = pageRef.locator(
      `[data-contribution-id="${spec.panelId}"]`
    );
    await expect(panelLocator).toBeVisible();

    const panelContribution = spec.contributions.find(
      (contribution) => contribution.kind === "panel"
    );
    const manifestId = panelContribution?.["pluginId"];
    if (typeof manifestId === "string") {
      await expect(panelLocator).toHaveAttribute("data-plugin-id", manifestId);
    }

    if (spec.panelFieldLabel) {
      // The panel must render the plugin's real decorated model form, not the
      // per-contribution error boundary. This is the regression SAA-3566 fixes:
      // the settings model is resolved from the plugin's `./ui` module and its
      // `@panel` metadata, so `ngx-decaf-crud-form` renders with model fields.
      await expect(panelLocator.locator("ngx-decaf-crud-form")).toBeVisible();
      await expect(
        panelLocator.getByLabel(spec.panelFieldLabel, { exact: true })
      ).toBeVisible();
      await expect(
        panelLocator.locator(".decaf-contribution__state--error")
      ).toHaveCount(0);
      await expect(panelLocator).not.toContainText(
        "This plugin contribution could not be loaded."
      );
    }
  }

  if (!spec.route && !spec.tabLabel && !spec.panelId) {
    await openApp(pageRef, "/plugins");
  }

  await screenshot(pageRef, `${spec.key}-enabled`);
}

async function assertDisabledSurface(
  pageRef: Page,
  spec: PluginSpec,
  sentinel: PluginSpec
): Promise<void> {
  const catalog = await fetchCatalog(pageRef);
  expectAbsent(catalog.entries, spec.contributions);
  // No orphan: the sentinel plugin's contributions survive the disable.
  expectIds(catalog.entries, sentinel.contributions);

  // Encapsulation: no rail item, command, routerLink, or contribution from the
  // disabled plugin may remain anywhere in the shell.
  const railLabel = spec.route ? RAIL_LABEL_BY_ROUTE[spec.route] : undefined;
  if (railLabel) await expectNoRailDestination(pageRef, railLabel);
  const commandLabel = spec.route
    ? COMMAND_LABEL_BY_ROUTE[spec.route]
    : undefined;
  if (commandLabel) await expectNoCommand(pageRef, commandLabel);
  if (spec.route) await expectNoRouterLinkTo(pageRef, spec.route);
  await expectNoContributionOutsidePlugins(pageRef, spec);

  if (spec.endpoint) {
    const response = await fetchEndpoint(pageRef, spec.endpoint.path);
    expect(
      response.status,
      `${spec.endpoint.path} should 404 while disabled`
    ).toBe(404);
  }

  if (spec.route && spec.routeSelector) {
    await openApp(pageRef, spec.route);
    await expect(pageRef).toHaveURL(/\/chat(?:\/|$)/);
    await expect(pageRef.locator(spec.routeSelector)).toHaveCount(0);
    const main = pageRef.locator('[data-testid="harness-main"]');
    if (await main.count()) {
      await expect(main).not.toContainText(
        /plugin (?:is )?(?:not enabled|disabled)/i
      );
    }
  }

  if (spec.tabLabel) {
    await openApp(pageRef, "/plugins");
    await expect(
      pageRef.getByRole("tab", { name: spec.tabLabel, exact: true })
    ).toHaveCount(0);
    await expect(pluginCard(pageRef, spec.name)).toHaveAttribute(
      "data-plugin-state",
      "inactive"
    );
  }

  if (spec.panelId) {
    // Force the client contribution registry to refetch the reduced catalog.
    await openApp(pageRef, "/plugins");
    await pageRef.reload({ waitUntil: "domcontentloaded" });
    await pageRef.waitForSelector(".harness-shell", { timeout: 30_000 });
    await openApp(pageRef, spec.panelInDemo ? "/plugin-demo" : "/plugins");
    await expect(
      pageRef.locator(`[data-contribution-id="${spec.panelId}"]`)
    ).toHaveCount(0);
  }

  // No orphan, part 2: the sentinel route still renders after the disable.
  if (sentinel.route && sentinel.routeSelector) {
    await openApp(pageRef, sentinel.route);
    await expect(pageRef.locator(sentinel.routeSelector).first()).toBeVisible();
  }
}

for (const spec of SPECS) {
  test(`${spec.key}: enable shows exactly its surfaces, disable removes them with no orphan`, async ({
    page: pageRef,
  }) => {
    const sentinelKey = spec.key === "board" ? "projects" : "board";
    const sentinel = SPECS.find((entry) => entry.key === sentinelKey)!;
    const initial = new Set<string>([spec.key, sentinelKey]);
    // Panel plugins render on `/plugin-demo`, which is gated by the dummy plugin.
    if (spec.key !== "dummy") initial.add("dummy");

    const state = await installMatrix(pageRef, [...initial]);
    expect(state.enabled.has(spec.key)).toBe(true);

    // Track every request so the post-disable window can prove no background
    // poll re-hits the disabled plugin's optional endpoint.
    const requests: string[] = [];
    pageRef.on("request", (request) => {
      requests.push(new URL(request.url()).pathname);
    });

    await assertEnabledSurface(pageRef, spec);

    await openApp(pageRef, "/plugins");
    const toggle = switchFor(pageRef, spec.name);
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(state.enabled.has(spec.key)).toBe(false);

    await assertDisabledSurface(pageRef, spec, sentinel);

    // Navigation after the disable must not re-request the plugin's optional
    // endpoint in the background.
    const guarded = new Set<string>();
    if (spec.endpoint) guarded.add(spec.endpoint.path);
    for (const path of BACKGROUND_PATHS_BY_KEY[spec.key] ?? []) {
      guarded.add(path);
    }
    const backgroundStart = requests.length;
    await openApp(pageRef, "/chat");
    await openApp(pageRef, "/plugins");
    await openApp(pageRef, "/chat");
    await pageRef.waitForTimeout(300);
    const repeats = requests
      .slice(backgroundStart)
      .filter((path) => guarded.has(path.replace(/^\/harness-api/, "")));
    expect(
      repeats,
      `disabled ${spec.key} must not re-request ${[...guarded].join(", ")}`
    ).toEqual([]);
  });
}

// --- Explicit encapsulation journeys (SAA-3621) -----------------------------
//
// The data-driven matrix above proves every plugin's catalog/route/panel
// removal. These tests pin the surfaces the matrix cannot infer generically:
// creator, terminal, files, cost, and the plugin screen's `/integrations` link.

async function pluginSpecFor(key: string): Promise<PluginSpec> {
  const spec = SPECS.find((entry) => entry.key === key);
  if (!spec) throw new Error(`unknown plugin spec "${key}"`);
  return spec;
}

test("creator: tab, route, onboarding link and command all disappear with the plugin", async ({
  page: pageRef,
}) => {
  const creator = await pluginSpecFor("creator");
  const sentinel = await pluginSpecFor("board");
  await installMatrix(pageRef, ["creator", "board"]);

  await openApp(pageRef, "/creator");
  await expect(pageRef.locator(creator.routeSelector!).first()).toBeVisible();
  await openApp(pageRef, "/plugins");
  await expect(
    pageRef.getByRole("tab", { name: "Creator", exact: true })
  ).toBeVisible();
  await expect(
    pageRef.locator('[data-onboarding-surface="creator"]')
  ).toBeVisible();
  await pageRef.locator('[data-testid="command-palette-trigger"]').click();
  await expect(
    pageRef
      .getByRole("dialog", { name: "Command palette" })
      .getByRole("option")
      .filter({ hasText: "Creator console" })
  ).toHaveCount(1);
  await pageRef.keyboard.press("Escape");

  await openApp(pageRef, "/plugins");
  const toggle = switchFor(pageRef, creator.name);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  await openApp(pageRef, "/creator");
  await expect(pageRef).toHaveURL(/\/chat(?:\/|$)/);
  await expect(pageRef.locator(creator.routeSelector!)).toHaveCount(0);
  await openApp(pageRef, "/plugins");
  await expect(
    pageRef.getByRole("tab", { name: "Creator", exact: true })
  ).toHaveCount(0);
  await expect(
    pageRef.locator('[data-onboarding-surface="creator"]')
  ).toHaveCount(0);
  await expect(
    pageRef.locator('a[href="/creator"], a[href^="/creator/"]')
  ).toHaveCount(0);
  await expectNoCommand(pageRef, "Creator console");

  await openApp(pageRef, sentinel.route!);
  await expect(pageRef.locator(sentinel.routeSelector!).first()).toBeVisible();
  await screenshot(pageRef, "creator-disabled-encapsulated");
});

test("terminal: route, rail, command and interactions endpoint stop with the plugin", async ({
  page: pageRef,
}) => {
  const terminal = await pluginSpecFor("terminal");
  const sentinel = await pluginSpecFor("board");
  await installMatrix(pageRef, ["terminal", "board", "dummy"]);

  const requests: string[] = [];
  pageRef.on("request", (request) => {
    requests.push(new URL(request.url()).pathname);
  });

  await openApp(pageRef, "/terminal");
  await expect(pageRef.locator(terminal.routeSelector!).first()).toBeVisible();
  await openApp(pageRef, "/chat");
  await expect(
    pageRef.locator('ngx-decaf-harness-rail button[aria-label="Terminal"]')
  ).toHaveCount(1);
  await pageRef.waitForTimeout(300);

  await openApp(pageRef, "/plugins");
  const toggle = switchFor(pageRef, terminal.name);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  await openApp(pageRef, "/terminal");
  await expect(pageRef).toHaveURL(/\/chat(?:\/|$)/);
  await expect(pageRef.locator(terminal.routeSelector!)).toHaveCount(0);
  await expectNoRailDestination(pageRef, "Terminal");
  await expectNoCommand(pageRef, "Open terminal");
  await expect(
    pageRef.locator('a[href="/terminal"], a[href^="/terminal/"]')
  ).toHaveCount(0);

  const backgroundStart = requests.length;
  await openApp(pageRef, "/chat");
  await openApp(pageRef, "/plugin-demo");
  await openApp(pageRef, "/plugins");
  await pageRef.waitForTimeout(300);
  expect(
    requests
      .slice(backgroundStart)
      .filter((path) => path === "/harness-api/terminal/interactions")
  ).toEqual([]);

  await openApp(pageRef, sentinel.route!);
  await expect(pageRef.locator(sentinel.routeSelector!).first()).toBeVisible();
  await screenshot(pageRef, "terminal-disabled-encapsulated");
});

test("files: composer and settings panel disappear and /files/settings is not polled", async ({
  page: pageRef,
}) => {
  const files = await pluginSpecFor("files");
  const sentinel = await pluginSpecFor("board");
  await installMatrix(pageRef, ["files", "board", "dummy"]);

  const requests: string[] = [];
  pageRef.on("request", (request) => {
    requests.push(new URL(request.url()).pathname);
  });

  await openApp(pageRef, "/chat");
  await expect(
    pageRef.locator("[data-testid='chat-composer-input'] textarea").first()
  ).toBeVisible();
  await openApp(pageRef, "/plugin-demo");
  await expect(
    pageRef.locator('[data-contribution-id="files.settings"]')
  ).toBeVisible();

  await openApp(pageRef, "/plugins");
  const toggle = switchFor(pageRef, files.name);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  await openApp(pageRef, "/chat");
  await expect(pageRef.locator("[data-testid='workspace-composer']")).toBeVisible();
  await expect(
    pageRef.locator("[data-testid='harness-at-file-picker']")
  ).toHaveCount(0);
  await openApp(pageRef, "/plugin-demo");
  await expect(
    pageRef.locator('[data-contribution-id="files.settings"]')
  ).toHaveCount(0);
  expect(
    await fetchEndpoint(pageRef, "/files/settings").then(
      (response) => response.status
    )
  ).toBe(404);

  const backgroundStart = requests.length;
  await openApp(pageRef, "/chat");
  await openApp(pageRef, "/plugin-demo");
  await openApp(pageRef, "/plugins");
  await pageRef.waitForTimeout(300);
  expect(
    requests
      .slice(backgroundStart)
      .filter(
        (path) =>
          path === "/harness-api/files/settings" ||
          path === "/harness-api/files/search"
      )
  ).toEqual([]);

  await openApp(pageRef, sentinel.route!);
  await expect(pageRef.locator(sentinel.routeSelector!).first()).toBeVisible();
  await screenshot(pageRef, "files-disabled-encapsulated");
});

test("usage: live badge, usage route, rail, command and /ai/cost/totals stop with the plugin", async ({
  page: pageRef,
}) => {
  const cost = await pluginSpecFor("usage");
  const sentinel = await pluginSpecFor("board");
  await installMatrix(pageRef, ["usage", "board"]);

  const requests: string[] = [];
  pageRef.on("request", (request) => {
    requests.push(new URL(request.url()).pathname);
  });

  await openApp(pageRef, "/chat");
  await expect(pageRef.locator('[data-testid="live-cost"]')).toBeVisible();
  expect(
    requests.filter((path) => path === "/harness-api/ai/cost/totals").length
  ).toBeGreaterThan(0);
  await expect(
    pageRef.locator('ngx-decaf-harness-rail button[aria-label="Usage"]')
  ).toHaveCount(1);

  await openApp(pageRef, "/plugins");
  const toggle = switchFor(pageRef, cost.name);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  await openApp(pageRef, "/chat");
  await expect(pageRef.locator('[data-testid="live-cost"]')).toHaveCount(0);
  await openApp(pageRef, "/usage");
  await expect(pageRef).toHaveURL(/\/chat(?:\/|$)/);
  await expectNoRailDestination(pageRef, "Usage");
  await expectNoCommand(pageRef, "Open usage");
  await expect(
    pageRef.locator('a[href="/usage"], a[href^="/usage/"]')
  ).toHaveCount(0);

  const backgroundStart = requests.length;
  await openApp(pageRef, "/chat");
  await openApp(pageRef, "/plugins");
  await openApp(pageRef, "/chat");
  await pageRef.waitForTimeout(300);
  expect(
    requests
      .slice(backgroundStart)
      .filter((path) => path === "/harness-api/ai/cost/totals")
  ).toEqual([]);

  await openApp(pageRef, sentinel.route!);
  await expect(pageRef.locator(sentinel.routeSelector!).first()).toBeVisible();
  await screenshot(pageRef, "cost-disabled-encapsulated");
});

test("plugins screen: /integrations link follows extensions-marketplace and board-jira", async ({
  page: pageRef,
}) => {
  await installMatrix(pageRef, ["board"]);

  await openApp(pageRef, "/plugins");
  const link = pageRef.locator('[data-testid="extensions-integrations-link"]');
  await expect(link).toHaveCount(0);

  const marketplace = await pluginSpecFor("extensions-marketplace");
  await switchFor(pageRef, marketplace.name).click();
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("href", "/integrations");

  await switchFor(pageRef, marketplace.name).click();
  await expect(link).toHaveCount(0);

  const jira = await pluginSpecFor("board-jira");
  await switchFor(pageRef, jira.name).click();
  await expect(link).toHaveCount(1);

  await switchFor(pageRef, jira.name).click();
  await expect(link).toHaveCount(0);
  await screenshot(pageRef, "integrations-link-gated");
});

// --- Exact board requirement (SAA-3621 prefix-collision fix) ----------------
//
// `pluginSatisfies` / `isHarnessDestinationEnabled` used substring matching, so
// enabling `@decaf-ts/harness-board-github` or `@decaf-ts/harness-board-jira`
// alone also satisfied the `harness-board` requirement and leaked `/board`,
// `/graph`, the chat inspector's Graph panel, and its `GET /graph` request.
// These tests pin exact scope-stripped matching from the UI down.

function graphRequests(requests: readonly string[]): string[] {
  return requests.filter((path) => path === "/harness-api/graph");
}

test("board-github alone: no board/graph rail, routes, inspector or graph request", async ({
  page: pageRef,
}) => {
  await installMatrix(pageRef, ["board-github", "dummy"]);

  const requests: string[] = [];
  pageRef.on("request", (request) => {
    requests.push(new URL(request.url()).pathname);
  });

  await openApp(pageRef, "/chat");
  await expect(pageRef.locator('[data-testid="harness-shell"]')).toBeVisible();
  await expectNoRailDestination(pageRef, "Board");
  await expectNoRailDestination(pageRef, "Graph");
  await expect(
    pageRef.locator('[data-testid="chat-inspector"]'),
    "chat inspector must not mount without the board plugin"
  ).toHaveCount(0);
  await expect(
    pageRef.locator('[data-testid="chat-run-graph-link"]'),
    "chat inspector graph link must not mount without the board plugin"
  ).toHaveCount(0);
  await expect(
    pageRef.locator(
      'a[href="/board"], a[href^="/board/"], a[href="/graph"], a[href^="/graph/"]'
    )
  ).toHaveCount(0);

  await openApp(pageRef, "/board");
  await expect(pageRef).toHaveURL(/\/chat(?:\/|$)/);
  await expect(pageRef.locator('[data-testid="board-page"]')).toHaveCount(0);
  await openApp(pageRef, "/graph");
  await expect(pageRef).toHaveURL(/\/chat(?:\/|$)/);
  await expect(pageRef.locator("ngx-harness-graph-page")).toHaveCount(0);

  await openApp(pageRef, "/plugins");
  await expect(pluginCard(pageRef, "@decaf-ts/harness-board")).toHaveAttribute(
    "data-plugin-state",
    "inactive"
  );
  await expect(
    pageRef.locator('[data-testid="extensions-integrations-link"]'),
    "board-github must not satisfy the board-jira /integrations requirement"
  ).toHaveCount(0);

  await pageRef.waitForTimeout(300);
  expect(graphRequests(requests)).toEqual([]);
  await screenshot(pageRef, "board-github-only-no-board");
});

test("board-jira alone: /integrations enabled, board stays absent, no graph request", async ({
  page: pageRef,
}) => {
  await installMatrix(pageRef, ["board-jira", "dummy"]);

  const requests: string[] = [];
  pageRef.on("request", (request) => {
    requests.push(new URL(request.url()).pathname);
  });

  await openApp(pageRef, "/chat");
  await expectNoRailDestination(pageRef, "Board");
  await expectNoRailDestination(pageRef, "Graph");
  await expect(pageRef.locator('[data-testid="chat-inspector"]')).toHaveCount(
    0
  );
  await expect(
    pageRef.locator('[data-testid="chat-run-graph-link"]')
  ).toHaveCount(0);

  await openApp(pageRef, "/board");
  await expect(pageRef).toHaveURL(/\/chat(?:\/|$)/);
  await expect(pageRef.locator('[data-testid="board-page"]')).toHaveCount(0);

  await openApp(pageRef, "/plugins");
  await expect(
    pageRef.locator('[data-testid="extensions-integrations-link"]'),
    "board-jira must satisfy the /integrations requirement"
  ).toHaveCount(1);
  await expect(pluginCard(pageRef, "@decaf-ts/harness-board")).toHaveAttribute(
    "data-plugin-state",
    "inactive"
  );

  await pageRef.waitForTimeout(300);
  expect(graphRequests(requests)).toEqual([]);
  await screenshot(pageRef, "board-jira-only-integrations-no-board");
});

test("chat inspector Graph panel tracks board enablement and targets /graph", async ({
  page: pageRef,
}) => {
  await installMatrix(pageRef, ["dummy"]);

  const requests: string[] = [];
  pageRef.on("request", (request) => {
    requests.push(new URL(request.url()).pathname);
  });

  await openApp(pageRef, "/chat");
  await expect(pageRef.locator('[data-testid="chat-inspector"]')).toHaveCount(
    0
  );
  await expect(
    pageRef.locator('[data-testid="chat-run-graph-link"]')
  ).toHaveCount(0);
  await pageRef.waitForTimeout(300);
  expect(graphRequests(requests)).toEqual([]);

  await openApp(pageRef, "/plugins");
  const board = await pluginSpecFor("board");
  const toggle = switchFor(pageRef, board.name);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await openApp(pageRef, "/chat");
  await expect(pageRef.locator('[data-testid="chat-inspector"]')).toBeVisible();
  const link = pageRef.locator('[data-testid="chat-run-graph-link"]');
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/graph");
  await expect
    .poll(() => graphRequests(requests).length, {
      message: "the board-enabled chat inspector should load GET /graph",
      timeout: 10_000,
    })
    .toBeGreaterThan(0);

  await screenshot(pageRef, "chat-inspector-board-enabled");
});

test("board alone keeps board + graph after github and jira are also enabled", async ({
  page: pageRef,
}) => {
  await installMatrix(pageRef, ["board", "dummy"]);

  await openApp(pageRef, "/chat");
  await expect(
    pageRef.locator('ngx-decaf-harness-rail button[aria-label="Board"]')
  ).toHaveCount(1);
  await expect(
    pageRef.locator('ngx-decaf-harness-rail button[aria-label="Graph"]')
  ).toHaveCount(1);
  await expect(pageRef.locator('[data-testid="chat-inspector"]')).toBeVisible();

  await openApp(pageRef, "/board");
  await expect(pageRef.locator('[data-testid="board-page"]')).toBeVisible();
  await openApp(pageRef, "/graph");
  await expect(pageRef).toHaveURL(/\/graph(?:\/|$)/);
  await expect(pageRef.locator("ngx-harness-graph-page")).toBeVisible();

  await openApp(pageRef, "/plugins");
  for (const key of ["board-github", "board-jira"]) {
    const spec = await pluginSpecFor(key);
    const toggle = switchFor(pageRef, spec.name);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
  }

  await openApp(pageRef, "/chat");
  await expect(
    pageRef.locator('ngx-decaf-harness-rail button[aria-label="Board"]')
  ).toHaveCount(1);
  await expect(
    pageRef.locator('ngx-decaf-harness-rail button[aria-label="Graph"]')
  ).toHaveCount(1);
  await expect(pageRef.locator('[data-testid="chat-inspector"]')).toBeVisible();
  await openApp(pageRef, "/board");
  await expect(pageRef.locator('[data-testid="board-page"]')).toBeVisible();
  await screenshot(pageRef, "board-with-github-jira-still-present");
});
