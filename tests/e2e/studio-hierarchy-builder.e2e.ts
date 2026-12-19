// SAA-3696 (DECAF-895 P9-Q): Studio hierarchy builder e2e.
//
// Enables the `studio.agents` plugin against a stateful harness REST fixture,
// then proves the full journey through the real built client:
//   1. the empty builder at `/studio/hierarchy`;
//   2. creating a hierarchy with a root orchestrator;
//   3. adding one child agent;
//   4. the resolved two-level tree;
//   5. the deep link to `/studio/team-run?hierarchy=<id>`;
//   6. the team run posting `hierarchyId` in `POST /agents/runs`;
//   7. disabling the plugin removes the route (redirect to `/chat`, no page).
//
// Every request under `/harness-api` is served by this fixture, so the spec is
// hermetic: no live model, backend, filesystem, or network is touched.

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const SCREENSHOT_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/studio-hierarchy",
);

const NOW = 1_760_000_000_000;
const PLUGIN_NAME = "@decaf-ts/harness-studio-agents";

interface AgentFixture {
  id: string;
  name: string;
}

const AGENTS: AgentFixture[] = [
  { id: "agent-root", name: "Orchestrator" },
  { id: "agent-alpha", name: "Researcher" },
  { id: "agent-beta", name: "Writer" },
];

function agentBody(agent: AgentFixture): Record<string, unknown> {
  return {
    id: agent.id,
    name: agent.name,
    description: `${agent.name} fixture`,
    persona: "",
    provider: undefined,
    model: "mock-model",
    cheapModel: undefined,
    fallbackModel: undefined,
    tools: [],
    memory: undefined,
    handoff: undefined,
    settings: undefined,
    revision: 0,
    publishedRevision: undefined,
    createdAt: NOW,
    updatedAt: NOW,
    publishedAt: undefined,
  };
}

interface NodeFixture {
  id: string;
  hierarchyId: string;
  agentProfileId: string;
  parentNodeId?: string;
  parentAgentProfileId?: string;
  depth: number;
  order: number;
  instructions?: string;
  label?: string;
  createdAt: number;
  updatedAt: number;
}

interface HierarchyFixture {
  id: string;
  name: string;
  description?: string;
  rootAgentId: string;
  maxDepth: number;
  maxNodes: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
  nodes: NodeFixture[];
}

function view(hierarchy: HierarchyFixture): Record<string, unknown> {
  return { ...hierarchy, nodeCount: hierarchy.nodes.length };
}

function agentName(agentProfileId: string): string {
  return AGENTS.find((agent) => agent.id === agentProfileId)?.name ?? agentProfileId;
}

function resolvedNode(node: NodeFixture, nodes: NodeFixture[]): Record<string, unknown> {
  return {
    nodeId: node.id,
    agentProfileId: node.agentProfileId,
    name: agentName(node.agentProfileId),
    description: undefined,
    persona: "",
    provider: undefined,
    model: "mock-model",
    cheapModel: undefined,
    fallbackModel: undefined,
    tools: [],
    memory: undefined,
    handoff: undefined,
    settings: undefined,
    instructions: node.instructions,
    label: node.label,
    depth: node.depth,
    order: node.order,
    children: nodes
      .filter((entry) => entry.parentNodeId === node.id)
      .sort((left, right) => left.order - right.order)
      .map((entry) => resolvedNode(entry, nodes)),
  };
}

function resolveHierarchy(hierarchy: HierarchyFixture): Record<string, unknown> {
  const root = hierarchy.nodes.find((node) => !node.parentNodeId);
  return {
    hierarchyId: hierarchy.id,
    name: hierarchy.name,
    rootAgentId: hierarchy.rootAgentId,
    maxDepth: hierarchy.maxDepth,
    maxNodes: hierarchy.maxNodes,
    root: root ? resolvedNode(root, hierarchy.nodes) : undefined,
  };
}

function runView(hierarchyId: string | undefined): Record<string, unknown> {
  return {
    runId: "run-1",
    rootSessionId: "session-root",
    rootAgentId: "agent-root",
    status: "running",
    ...(hierarchyId ? { hierarchyId } : {}),
    usage: { inputTokens: 12, outputTokens: 8, totalTokens: 20 },
    budget: {
      maxDepth: 3,
      maxChildren: 5,
      maxSteps: 20,
      maxTokens: 100000,
      maxOutputTokensPerCall: 4096,
    },
    sessions: [
      {
        sessionId: "session-root",
        parentSessionId: null,
        agentId: "agent-root",
        label: "Orchestrator",
        depth: 0,
      },
    ],
    budgetExceeded: false,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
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

test("builds a hierarchy, runs it with hierarchyId, and disappears when disabled", async ({
  page,
}) => {
  await mockHarnessApi(page, {
    plugins: [
      {
        name: PLUGIN_NAME,
        version: "0.1.0",
        directory: "/plugins/studio-agents",
        bundles: ["base", "web-app"],
        enabled: true,
      },
    ],
  });

  const hierarchies: HierarchyFixture[] = [];
  const runRequests: Array<Record<string, unknown>> = [];
  let nodeSeq = 0;

  await page.route("**/harness-api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/harness-api/, "");
    const method = request.method();

    if (path === "/agents" && method === "GET") {
      return json(route, 200, AGENTS.map(agentBody));
    }

    if (path === "/agents/runs" && method === "POST") {
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      runRequests.push(body);
      const hierarchyId =
        typeof body["hierarchyId"] === "string"
          ? (body["hierarchyId"] as string)
          : undefined;
      return json(route, 201, runView(hierarchyId));
    }

    if (/^\/agents\/runs\/[^/]+\/stream$/.test(path) && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: 'event: agentic/run-end\ndata: {"runId":"run-1","status":"done"}\n\n',
      });
    }

    if (/^\/agents\/runs\/[^/]+$/.test(path) && method === "GET") {
      return json(route, 200, runView(undefined));
    }

    if (/^\/sessions\/[^/]+\/events$/.test(path) && method === "GET") {
      return json(route, 200, []);
    }

    if (path === "/hierarchies" && method === "GET") {
      return json(route, 200, hierarchies.map(view));
    }

    if (path === "/hierarchies" && method === "POST") {
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      const id = `h-${hierarchies.length + 1}`;
      const rootAgentId = String(body["rootAgentId"] ?? AGENTS[0].id);
      const hierarchy: HierarchyFixture = {
        id,
        name: String(body["name"] ?? "Hierarchy"),
        description:
          typeof body["description"] === "string"
            ? (body["description"] as string)
            : undefined,
        rootAgentId,
        maxDepth: Number(body["maxDepth"] ?? 3),
        maxNodes: Number(body["maxNodes"] ?? 32),
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        nodes: [
          {
            id: `${id}-root`,
            hierarchyId: id,
            agentProfileId: rootAgentId,
            depth: 0,
            order: 0,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      };
      hierarchies.push(hierarchy);
      return json(route, 201, view(hierarchy));
    }

    const hierarchyMatch = /^\/hierarchies\/([^/]+)$/.exec(path);
    if (hierarchyMatch) {
      const id = decodeURIComponent(hierarchyMatch[1]);
      const hierarchy = hierarchies.find((entry) => entry.id === id);
      if (!hierarchy) return json(route, 404, { message: "not found" });
      if (method === "GET") return json(route, 200, view(hierarchy));
      if (method === "PATCH") {
        const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        if (typeof body["name"] === "string") hierarchy.name = body["name"];
        if (typeof body["rootAgentId"] === "string") {
          hierarchy.rootAgentId = body["rootAgentId"];
        }
        if (typeof body["maxDepth"] === "number") {
          hierarchy.maxDepth = body["maxDepth"];
        }
        if (typeof body["maxNodes"] === "number") {
          hierarchy.maxNodes = body["maxNodes"];
        }
        hierarchy.revision += 1;
        hierarchy.updatedAt = NOW;
        return json(route, 200, view(hierarchy));
      }
      if (method === "DELETE") {
        const index = hierarchies.indexOf(hierarchy);
        if (index >= 0) hierarchies.splice(index, 1);
        return json(route, 200, { id, removed: true });
      }
    }

    const resolveMatch = /^\/hierarchies\/([^/]+)\/resolve$/.exec(path);
    if (resolveMatch && method === "GET") {
      const hierarchy = hierarchies.find(
        (entry) => entry.id === decodeURIComponent(resolveMatch[1]),
      );
      if (!hierarchy) return json(route, 404, { message: "not found" });
      return json(route, 200, resolveHierarchy(hierarchy));
    }

    const reorderMatch = /^\/hierarchies\/([^/]+)\/nodes\/reorder$/.exec(path);
    if (reorderMatch && method === "POST") {
      const hierarchy = hierarchies.find(
        (entry) => entry.id === decodeURIComponent(reorderMatch[1]),
      );
      if (!hierarchy) return json(route, 404, { message: "not found" });
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      const nodeIds = Array.isArray(body["nodeIds"])
        ? (body["nodeIds"] as string[])
        : [];
      nodeIds.forEach((nodeId, order) => {
        const node = hierarchy.nodes.find((entry) => entry.id === nodeId);
        if (node) node.order = order;
      });
      return json(route, 200, view(hierarchy));
    }

    const addNodeMatch = /^\/hierarchies\/([^/]+)\/nodes$/.exec(path);
    if (addNodeMatch && method === "POST") {
      const hierarchy = hierarchies.find(
        (entry) => entry.id === decodeURIComponent(addNodeMatch[1]),
      );
      if (!hierarchy) return json(route, 404, { message: "not found" });
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      const parentAgentProfileId =
        typeof body["parentAgentProfileId"] === "string"
          ? (body["parentAgentProfileId"] as string)
          : undefined;
      const parent = parentAgentProfileId
        ? hierarchy.nodes.find(
            (entry) => entry.agentProfileId === parentAgentProfileId,
          )
        : hierarchy.nodes.find((entry) => !entry.parentNodeId);
      nodeSeq += 1;
      const siblings = hierarchy.nodes.filter(
        (entry) => entry.parentNodeId === parent?.id,
      );
      hierarchy.nodes.push({
        id: `n-${nodeSeq}`,
        hierarchyId: hierarchy.id,
        agentProfileId: String(body["agentProfileId"]),
        parentNodeId: parent?.id,
        parentAgentProfileId,
        depth: (parent?.depth ?? -1) + 1,
        order: siblings.length,
        createdAt: NOW,
        updatedAt: NOW,
      });
      return json(route, 201, view(hierarchy));
    }

    const nodeMatch = /^\/hierarchies\/([^/]+)\/nodes\/([^/]+)$/.exec(path);
    if (nodeMatch) {
      const hierarchy = hierarchies.find(
        (entry) => entry.id === decodeURIComponent(nodeMatch[1]),
      );
      if (!hierarchy) return json(route, 404, { message: "not found" });
      const nodeId = decodeURIComponent(nodeMatch[2]);
      const node = hierarchy.nodes.find((entry) => entry.id === nodeId);
      if (!node) return json(route, 404, { message: "not found" });
      if (method === "PATCH") {
        const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        if ("instructions" in body) {
          node.instructions =
            typeof body["instructions"] === "string"
              ? (body["instructions"] as string)
              : undefined;
        }
        if ("label" in body) {
          node.label =
            typeof body["label"] === "string"
              ? (body["label"] as string)
              : undefined;
        }
        node.updatedAt = NOW;
        return json(route, 200, view(hierarchy));
      }
      if (method === "DELETE") {
        const removed = new Set<string>([nodeId]);
        let grew = true;
        while (grew) {
          grew = false;
          for (const entry of hierarchy.nodes) {
            if (
              entry.parentNodeId &&
              removed.has(entry.parentNodeId) &&
              !removed.has(entry.id)
            ) {
              removed.add(entry.id);
              grew = true;
            }
          }
        }
        hierarchy.nodes = hierarchy.nodes.filter(
          (entry) => !removed.has(entry.id),
        );
        return json(route, 200, view(hierarchy));
      }
    }

    return route.fallback();
  });

  await openApp(page, "/studio/hierarchy");

  await expect(page.locator('[data-testid="studio-hierarchy-page"]')).toBeVisible();
  await expect(page.locator('[data-testid="hierarchy-empty"]')).toBeVisible();

  await page.locator('[data-testid="hierarchy-new"]').click();
  await expect(page.locator('[data-testid="hierarchy-create"]')).toBeVisible();
  const rootSelect = page.locator('[data-testid="hierarchy-root"]');
  await rootSelect.locator('[role="combobox"]').click();
  const rootOption = rootSelect
    .locator('[role="option"]')
    .filter({ hasText: /^Orchestrator$/ });
  await expect(rootOption).toHaveCount(1);

  await page
    .locator('[data-testid="hierarchy-name"] input')
    .fill("Support team");
  await rootOption.click();
  await page.locator('[data-testid="hierarchy-max-depth"] input').fill("3");

  await page.locator('[data-testid="hierarchy-create"]').click();

  await expect(
    page.locator('[data-testid="hierarchy-item"][data-hierarchy-id="h-1"]'),
  ).toBeVisible();
  await expect(page.locator('[data-testid="hierarchy-metadata"]')).toBeVisible();
  await expect(page.locator('[data-testid="hierarchy-node"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="hierarchy-resolved-node"]')).toHaveCount(1);
  await screenshot(page, "hierarchy-created");

  const addAgent = page.locator('[data-testid="hierarchy-add-agent"]');
  await addAgent.locator('[role="combobox"]').click();
  await addAgent
    .locator('[role="option"]')
    .filter({ hasText: /^Researcher$/ })
    .click();
  await page.locator('[data-testid="hierarchy-add-child"]').click();

  await expect(page.locator('[data-testid="hierarchy-node"]')).toHaveCount(2);
  const nodeRows = page.locator('[data-testid="hierarchy-node"]');
  await expect(nodeRows.nth(0)).toHaveAttribute("data-depth", "0");
  await expect(nodeRows.nth(1)).toHaveAttribute("data-depth", "1");

  await expect(page.locator('[data-testid="hierarchy-resolved-node"]')).toHaveCount(2);
  const resolvedRows = page.locator('[data-testid="hierarchy-resolved-node"]');
  await expect(resolvedRows.nth(0)).toHaveAttribute("data-depth", "0");
  await expect(resolvedRows.nth(1)).toHaveAttribute("data-depth", "1");
  await expect(resolvedRows.nth(0)).toContainText("Orchestrator");
  await expect(resolvedRows.nth(1)).toContainText("Researcher");
  await screenshot(page, "hierarchy-two-level");

  await page.locator('[data-testid="hierarchy-run"]').click();
  await expect(page).toHaveURL(/\/studio\/team-run\?hierarchy=h-1$/);
  await expect(page.locator('[data-testid="studio-agentic-page"]')).toBeVisible();
  await expect(page.locator('[data-testid="agentic-hierarchy"]')).toContainText(
    "Support team",
  );

  const requestInput = page.locator('[data-testid="agentic-request"] textarea');
  await requestInput.fill("Summarise the repository status");
  const runButton = page.locator('[data-testid="agentic-run"] button');
  await expect(runButton).toBeEnabled();
  await runButton.click();

  await expect
    .poll(() => runRequests.length, { timeout: 10_000 })
    .toBe(1);
  expect(runRequests[0]).toMatchObject({
    rootAgentId: "agent-root",
    prompt: "Summarise the repository status",
    hierarchyId: "h-1",
  });
  await screenshot(page, "team-run-with-hierarchy");

  await page.evaluate(async (name) => {
    await fetch(`/harness-api/plugins/${encodeURIComponent(name)}/disable`, {
      method: "POST",
    });
  }, PLUGIN_NAME);

  await openApp(page, "/studio/hierarchy");
  await expect(page).toHaveURL(/\/chat(?:\/|$)/);
  await expect(page.locator('[data-testid="studio-hierarchy-page"]')).toHaveCount(0);
  await screenshot(page, "hierarchy-disabled-redirect");
});
