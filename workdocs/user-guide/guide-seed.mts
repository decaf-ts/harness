#!/usr/bin/env node
/**
 * @module workdocs/user-guide/guide-seed
 * @description Deterministic, idempotent provisioning for the live user-guide
 * environment.
 *
 * The guide recorder walks a multi-surface scenario (project, workspace, scoped
 * credentials/integrations, agents, hierarchy, workflow, task DAG, board cards)
 * that a clean RAM boot does not contain. This module creates that environment
 * over the real harness REST API, then removes the transient state a rerun
 * needs to recreate (disabled dummy plugin, a fresh `Guide Reviewer` agent, no
 * leftover hierarchy besides `Guide Team`, no applied creator requests), so
 * `run-guide-recorder.mts` resolves every step from a clean boot.
 *
 * It is safe to run repeatedly: every resource is found by its stable guide name
 * and only created when missing. It never touches application source and only
 * mutates the ephemeral guide environment.
 *
 * Usage:
 *   GUIDE_API_URL=http://127.0.0.1:3595 npx tsx workdocs/user-guide/guide-seed.mts
 *
 * @summary Idempotent seeder for the full live guide environment.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

/** Stable names the scenario selects by label. Do not rename casually. */
const WORKSPACE_TITLE = "Guide Workspace";
const EMPTY_WORKSPACE_TITLE = "Empty Workspace";
const PROJECT_KEY = "ATLAS";
const PROJECT_NAME = "Atlas Program";
const ORG_KEY = "GUIDE_ORG_KEY";
const PROJECT_KEY_NAME = "GUIDE_PROJECT_KEY";
const WORKSPACE_ONLY_KEY = "GUIDE_WORKSPACE_ONLY";
const ORCHESTRATOR = "Guide Director";
const RESEARCHER = "Guide Researcher";
const REVIEWER = "Guide Reviewer";
const HIERARCHY_NAME = "Guide Team";
const WORKFLOW_NAME = "Guide LLM workflow";
const SUBMITTED_AGENT = REVIEWER;
const ROOT_TASK_TITLE = "Guide: ship the harness release";

const WORKFLOW_PROMPT =
  "Write five short sentences explaining why deterministic workflows matter. " +
  "Include the exact token GUIDE-WORKFLOW-OK in the answer.";

interface WorkspaceView {
  workspaceId: string;
  title: string;
  path: string;
}

interface ProjectView {
  id: string;
  key: string;
  name: string;
  workspaceId?: string;
}

interface AgentView {
  id: string;
  name: string;
  persona?: string;
}

interface HierarchyView {
  id: string;
  name: string;
}

interface WorkflowView {
  id: string;
  name: string;
  document?: { nodes?: Array<{ id?: string; kind?: string; prompt?: string }> };
}

interface CredentialView {
  id: string;
  key: string;
}

interface IntegrationView {
  id: string;
  provider: string;
}

interface TaskView {
  id: string;
  title: string;
  status?: string;
  parentId?: string;
}

interface CreatorRequestView {
  id: string;
  status?: string;
}

export interface SeedSummary {
  api: string;
  workspaces: { guide: string; empty: string };
  projectId: string;
  credentials: string[];
  integrations: string[];
  agents: string[];
  hierarchyId: string;
  workflowId: string;
  taskRootId: string;
  boardTasks: number;
  disabledPlugins: string[];
  removedAgents: number;
  removedHierarchies: number;
  rolledBackRequests: number;
}

/** Minimal JSON client bound to the live harness API. */
class GuideApi {
  constructor(readonly base: string) {}

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.base}${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${method} ${path} -> ${response.status}: ${text.slice(0, 300)}`);
    }
    return (text ? JSON.parse(text) : null) as T;
  }

  get<T>(path: string): Promise<T> {
    return this.call<T>("GET", path);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.call<T>("POST", path, body ?? {});
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.call<T>("PATCH", path, body);
  }

  async list<T>(path: string): Promise<T[]> {
    const value = await this.call<T[] | { items?: T[] }>("GET", path);
    return Array.isArray(value) ? value : (value?.items ?? []);
  }
}

async function ensureWorkspace(
  api: GuideApi,
  title: string,
  path: string
): Promise<string> {
  await mkdir(path, { recursive: true });
  const workspaces = await api.list<WorkspaceView>("/workspaces");
  const existing = workspaces.find((entry) => entry.title === title);
  if (existing) return existing.workspaceId;
  const created = await api.post<{ workspace: WorkspaceView }>("/workspaces", {
    path,
    title,
  });
  return created.workspace.workspaceId;
}

async function ensureCredential(
  api: GuideApi,
  listPath: string,
  createPath: string,
  key: string,
  provider?: string,
  description?: string
): Promise<string> {
  const existing = (await api.list<CredentialView>(listPath)).find(
    (entry) => entry.key === key
  );
  if (existing) return existing.id;
  const body: Record<string, unknown> = {
    key,
    secretRef: `secretRef:${key}`,
  };
  if (provider) body.provider = provider;
  if (description) body.description = description;
  const created = await api.post<CredentialView>(createPath, body);
  return created.id;
}

async function ensureIntegration(
  api: GuideApi,
  listPath: string,
  createPath: string,
  provider: string,
  config: Record<string, unknown>,
  description: string
): Promise<string> {
  const existing = (await api.list<IntegrationView>(listPath)).find(
    (entry) => entry.provider === provider
  );
  if (existing) return existing.id;
  const created = await api.post<IntegrationView>(createPath, {
    provider,
    config,
    enabled: true,
    description,
  });
  return created.id;
}

async function ensureAgent(
  api: GuideApi,
  name: string,
  persona: string
): Promise<string> {
  const existing = (await api.list<AgentView>("/agents")).find(
    (entry) => entry.name === name
  );
  if (existing) {
    if (existing.persona !== persona) {
      await api.patch(`/agents/${existing.id}`, { persona });
    }
    return existing.id;
  }
  const created = await api.post<AgentView>("/agents", { name, persona });
  return created.id;
}

async function ensureHierarchy(
  api: GuideApi,
  rootAgentId: string,
  childAgentId: string
): Promise<string> {
  const existing = (await api.list<HierarchyView>("/hierarchies")).find(
    (entry) => entry.name === HIERARCHY_NAME
  );
  if (existing) return existing.id;
  const created = await api.post<HierarchyView>("/hierarchies", {
    name: HIERARCHY_NAME,
    description: "Guide review team: one orchestrator and one researcher.",
    rootAgentId,
    nodes: [
      {
        agentProfileId: childAgentId,
        parentAgentProfileId: rootAgentId,
        label: "Researcher",
      },
    ],
  });
  return created.id;
}

async function ensureWorkflow(api: GuideApi): Promise<string> {
  const workflows = await api.list<WorkflowView>("/workflows");
  const existing = workflows.find((entry) => entry.name === WORKFLOW_NAME);
  if (!existing) {
    const created = await api.post<WorkflowView>("/workflows", {
      name: WORKFLOW_NAME,
      document: {
        entry: "trigger",
        nodes: [
          { id: "trigger", kind: "trigger", label: "Start" },
          { id: "llm", kind: "llm", label: "Summarise", prompt: WORKFLOW_PROMPT },
          { id: "notify", kind: "notify", label: "Notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm" },
          { from: "llm", to: "notify" },
        ],
      },
    });
    return created.id;
  }
  const llmNode = existing.document?.nodes?.find((node) => node.kind === "llm");
  if (llmNode && llmNode.prompt !== WORKFLOW_PROMPT) {
    llmNode.prompt = WORKFLOW_PROMPT;
    await api.patch(`/workflows/${existing.id}`, { document: existing.document });
    await api.post(`/workflows/${existing.id}/publish`, {});
  }
  return existing.id;
}

async function ensureTask(
  api: GuideApi,
  body: Record<string, unknown>
): Promise<string | undefined> {
  const created = await api.post<TaskView>("/tasks", body);
  return created?.id;
}

async function ensureTaskDag(
  api: GuideApi,
  projectId: string
): Promise<{ rootId: string; boardTasks: number }> {
  const tasks = await api.list<TaskView>(`/tasks?projectId=${projectId}`);
  const existingRoot = tasks.find((entry) => entry.title === ROOT_TASK_TITLE);
  if (existingRoot) {
    const boardTasks = ["Guide: blocked intake", "Guide: done research"].filter(
      (title) => tasks.some((entry) => entry.title === title)
    ).length;
    return { rootId: existingRoot.id, boardTasks };
  }

  const rootId = await ensureTask(api, {
    title: ROOT_TASK_TITLE,
    description: "Root of the guide task DAG.",
    projectId,
    status: "in_progress",
    priority: "high",
  });
  if (!rootId) throw new Error("failed to create the guide DAG root task");

  const children = [
    "Guide: record the click-through walkthrough",
    "Guide: review the live guide",
  ];
  await api.post(`/tasks/${rootId}/decompose`, {
    items: children.map((title) => ({ title })),
  });

  const after = await api.list<TaskView>(`/tasks?projectId=${projectId}`);
  const recordTask = after.find((entry) => entry.title === children[0]);
  if (recordTask) {
    await api.post(`/tasks/${recordTask.id}/dependencies`, {
      dependsOnTaskIds: [rootId],
    });
  }

  await ensureTask(api, {
    title: "Guide: blocked intake",
    projectId,
    status: "blocked",
    priority: "high",
  });
  await ensureTask(api, {
    title: "Guide: done research",
    projectId,
    status: "done",
    priority: "low",
  });

  const boardTasks = ["Guide: blocked intake", "Guide: done research"].filter(
    (title) => after.some((entry) => entry.title === title)
  ).length;
  return { rootId, boardTasks: boardTasks || 2 };
}

/**
 * Removes the transient state a fresh rerun recreates: the dummy plugin must
 * start disabled, `Guide Reviewer` must not exist (the studio chapter creates
 * it), only `Guide Team` may remain, and applied creator requests are rolled
 * back and deleted.
 */
async function resetTransient(api: GuideApi): Promise<{
  disabledPlugins: string[];
  removedAgents: number;
  removedHierarchies: number;
  rolledBackRequests: number;
}> {
  const disabledPlugins: string[] = [];
  const dummyName = "@decaf-ts/harness-dummy";
  const plugins = await api
    .list<{ name: string; enabled: boolean }>("/plugins")
    .catch(() => []);
  const dummy = plugins.find((entry) => entry.name === dummyName);
  if (dummy?.enabled !== false) {
    await api.post(`/plugins/${encodeURIComponent(dummyName)}/disable`).catch(() => undefined);
    disabledPlugins.push(dummyName);
  }

  let removedAgents = 0;
  for (const agent of await api.list<AgentView>("/agents").catch(() => [])) {
    if (agent.name === SUBMITTED_AGENT) {
      await api.call("DELETE", `/agents/${agent.id}`).catch(() => undefined);
      removedAgents += 1;
    }
  }

  let removedHierarchies = 0;
  for (const hierarchy of await api.list<HierarchyView>("/hierarchies").catch(() => [])) {
    if (hierarchy.name !== HIERARCHY_NAME) {
      await api.call("DELETE", `/hierarchies/${hierarchy.id}`).catch(() => undefined);
      removedHierarchies += 1;
    }
  }

  let rolledBackRequests = 0;
  for (const request of await api
    .list<CreatorRequestView>("/creator/requests")
    .catch(() => [])) {
    if (request.status === "applied") {
      await api.post(`/creator/requests/${request.id}/rollback`).catch(() => undefined);
      rolledBackRequests += 1;
    }
    await api.call("DELETE", `/creator/requests/${request.id}`).catch(() => undefined);
  }

  return { disabledPlugins, removedAgents, removedHierarchies, rolledBackRequests };
}

/**
 * Ensures the full live guide environment exists and resets transient state.
 *
 * @param apiBase live harness API base URL (for example `http://127.0.0.1:3495`).
 * @param roots filesystem roots for the two guide workspaces.
 * @returns a summary of the ensured resources.
 */
export async function seedGuideEnvironment(
  apiBase: string,
  roots: { guide: string; empty: string } = {
    guide: "/tmp/guide-ws/guide",
    empty: "/tmp/guide-ws/empty",
  }
): Promise<SeedSummary> {
  const api = new GuideApi(apiBase.replace(/\/+$/, ""));

  const guideWorkspaceId = await ensureWorkspace(api, WORKSPACE_TITLE, roots.guide);
  const emptyWorkspaceId = await ensureWorkspace(
    api,
    EMPTY_WORKSPACE_TITLE,
    roots.empty
  );
  await writeFile(
    resolve(roots.guide, "README.md"),
    "Guide workspace readme for the harness user guide.\n",
    "utf8"
  );
  await mkdir(resolve(roots.guide, "docs"), { recursive: true });
  await writeFile(
    resolve(roots.guide, "docs", "design.md"),
    "Design notes for the harness user guide walkthrough.\n",
    "utf8"
  );

  const projects = await api.list<ProjectView>("/projects");
  let project = projects.find((entry) => entry.key === PROJECT_KEY);
  if (!project) {
    project = await api.post<ProjectView>("/projects", {
      name: PROJECT_NAME,
      key: PROJECT_KEY,
      description: "Project the guide's scoping chapter edits.",
      workspaceId: guideWorkspaceId,
      visibility: "team",
    });
  } else if (project.workspaceId !== guideWorkspaceId) {
    await api.call("PUT", `/projects/${project.id}/workspaces`, {
      workspaceId: guideWorkspaceId,
    });
  }

  const credentials: string[] = [];
  credentials.push(
    await ensureCredential(
      api,
      "/credentials",
      "/credentials",
      ORG_KEY,
      "github",
      "Organization fallback credential."
    )
  );
  credentials.push(
    await ensureCredential(
      api,
      `/workspaces/${guideWorkspaceId}/credentials`,
      `/workspaces/${guideWorkspaceId}/credentials`,
      PROJECT_KEY_NAME,
      "github",
      "Workspace credential inherited by Atlas Program."
    )
  );
  credentials.push(
    await ensureCredential(
      api,
      `/workspaces/${guideWorkspaceId}/credentials`,
      `/workspaces/${guideWorkspaceId}/credentials`,
      WORKSPACE_ONLY_KEY,
      undefined,
      "Workspace-only credential with no project override."
    )
  );
  credentials.push(
    await ensureCredential(
      api,
      `/projects/${project.id}/credentials`,
      `/projects/${project.id}/credentials`,
      PROJECT_KEY_NAME,
      "jira",
      "Project override credential."
    )
  );

  const integrations: string[] = [];
  integrations.push(
    await ensureIntegration(
      api,
      `/workspaces/${guideWorkspaceId}/integrations`,
      `/workspaces/${guideWorkspaceId}/integrations`,
      "github",
      { repo: "decaf-ts/decaf-ts" },
      "Workspace GitHub binding."
    )
  );
  integrations.push(
    await ensureIntegration(
      api,
      `/projects/${project.id}/integrations`,
      `/projects/${project.id}/integrations`,
      "jira",
      { projectKey: "DECAF" },
      "Project Jira override."
    )
  );

  const orchestratorId = await ensureAgent(
    api,
    ORCHESTRATOR,
    "You orchestrate the guide review team. Always delegate the user's task to the " +
      "Guide Researcher child with the delegation tool, then summarise the child's " +
      "result. Never answer the task yourself."
  );
  const researcherId = await ensureAgent(
    api,
    RESEARCHER,
    "Researches the request and reports a concise result."
  );
  const hierarchyId = await ensureHierarchy(api, orchestratorId, researcherId);
  const workflowId = await ensureWorkflow(api);
  const dag = await ensureTaskDag(api, project.id);
  const transient = await resetTransient(api);

  return {
    api: apiBase,
    workspaces: { guide: guideWorkspaceId, empty: emptyWorkspaceId },
    projectId: project.id,
    credentials,
    integrations,
    agents: [orchestratorId, researcherId],
    hierarchyId,
    workflowId,
    taskRootId: dag.rootId,
    boardTasks: dag.boardTasks,
    ...transient,
  };
}

/** Resolve the API base from the environment, failing loudly when absent. */
function resolveApiBase(): string {
  const base = process.env.GUIDE_API_URL?.replace(/\/+$/, "");
  if (!base) {
    throw new Error(
      "GUIDE_API_URL is required (for example GUIDE_API_URL=http://127.0.0.1:3495)"
    );
  }
  return base;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]).endsWith("guide-seed.mts");

if (invokedDirectly) {
  const summary = await seedGuideEnvironment(resolveApiBase());
  console.log(`guide seed: ${JSON.stringify(summary)}`);
}
