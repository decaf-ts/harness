/**
 * @module harness-agents/ui/transport/agents.client
 * @description HTTP client of the agents plugin.
 * @summary The one place the agent screens reach the server. A refused request throws the server's
 * own message with its status, which the screen shows.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type {
  AgentProfileVersionView,
  AgentProfileView,
  AgentTestBenchResult,
  AgentsSettingsValues,
  CreateAgentProfileRequest,
  SkillCatalogEntry,
  UpdateAgentProfileRequest,
} from "@decaf-ts/harness/shared";
import type {
  AddAgentHierarchyNodeRequest,
  AgentHierarchyView,
  AgenticCancelResult,
  AgenticRunRequest,
  AgenticRunView,
  AgenticSessionEvent,
  CreateAgentHierarchyRequest,
  ReorderAgentHierarchyRequest,
  ResolvedAgentHierarchy,
  UpdateAgentHierarchyNodeRequest,
  UpdateAgentHierarchyRequest,
  WorkspaceApprovalRequest,
  WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
import type {
  AgentApprovalAccess,
  AgentApprovalHeaders,
  AgentRuleView,
  AgentTeamView,
  AgentToolView,
  CreateAgentRuleRequest,
  UpdateAgentRuleRequest,
} from "../../shared/contracts.js";
import type { AgentsTransport } from "./agents.transport";

/** Header that carries the confirmation PIN of one approval. */
export const AGENTS_APPROVAL_PIN_HEADER = "x-harness-approval-pin";
/** Header that carries the configured approval credential. */
export const AGENTS_APPROVAL_TOKEN_HEADER = "x-harness-approval-token";

/** Optional overrides for {@link AgentsClient}. */
export interface AgentsClientOptions {
  /** Bearer token sent with every request when present. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

/**
 * @description Fetch implementation of {@link AgentsTransport}
 * @class AgentsClient
 * @implements AgentsTransport
 * @category Plugins
 */
export class AgentsClient implements AgentsTransport {
  private readonly baseUrl: string;

  /**
   * @param {string} baseUrl - Harness API base URL.
   * @param {AgentsClientOptions} [options] - token and fetch overrides.
   */
  constructor(
    baseUrl: string,
    private readonly options: AgentsClientOptions = {}
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  list(): Promise<AgentProfileView[]> {
    return this.request("GET", "/agents");
  }

  create(
    body: CreateAgentProfileRequest,
    approval?: AgentApprovalHeaders
  ): Promise<AgentProfileView> {
    return this.request("POST", "/agents", body, approval);
  }

  update(
    id: string,
    body: UpdateAgentProfileRequest,
    approval?: AgentApprovalHeaders
  ): Promise<AgentProfileView> {
    return this.request("PATCH", this.path(id), body, approval);
  }

  remove(id: string): Promise<{ id: string; removed: boolean }> {
    return this.request("DELETE", this.path(id));
  }

  publish(id: string): Promise<AgentProfileVersionView> {
    return this.request("POST", `${this.path(id)}/publish`, {});
  }

  versions(id: string): Promise<AgentProfileVersionView[]> {
    return this.request("GET", `${this.path(id)}/versions`);
  }

  restore(
    id: string,
    revision: number,
    approval?: AgentApprovalHeaders
  ): Promise<AgentProfileView> {
    return this.request(
      "POST",
      `${this.path(id)}/versions/${encodeURIComponent(String(revision))}/restore`,
      {},
      approval
    );
  }

  pause(id: string, reason?: string): Promise<AgentProfileView> {
    return this.request("POST", `${this.path(id)}/pause`, reason === undefined ? {} : { reason });
  }

  resume(id: string): Promise<AgentProfileView> {
    return this.request("POST", `${this.path(id)}/resume`, {});
  }

  test(id: string, input: string): Promise<AgentTestBenchResult> {
    return this.request("POST", `${this.path(id)}/test`, { input });
  }

  tools(): Promise<AgentToolView[]> {
    return this.request("GET", "/agents/tools");
  }

  skills(): Promise<SkillCatalogEntry[]> {
    return this.request("GET", "/skills");
  }

  teams(): Promise<AgentTeamView[]> {
    return this.request("GET", "/hierarchies");
  }

  settings(): Promise<AgentsSettingsValues> {
    return this.request("GET", "/agents/settings");
  }

  saveSettings(
    patch: Partial<AgentsSettingsValues>
  ): Promise<AgentsSettingsValues> {
    return this.request("PUT", "/agents/settings", patch);
  }

  rules(): Promise<AgentRuleView[]> {
    return this.request("GET", "/agents/rules");
  }

  createRule(body: CreateAgentRuleRequest): Promise<AgentRuleView> {
    return this.request("POST", "/agents/rules", body);
  }

  updateRule(id: string, body: UpdateAgentRuleRequest): Promise<AgentRuleView> {
    return this.request(
      "PATCH",
      `/agents/rules/${encodeURIComponent(id)}`,
      body
    );
  }

  deleteRule(id: string): Promise<{ id: string; removed: boolean }> {
    return this.request("DELETE", `/agents/rules/${encodeURIComponent(id)}`);
  }

  restoreRule(id: string): Promise<AgentRuleView> {
    return this.request(
      "POST",
      `/agents/rules/${encodeURIComponent(id)}/restore`,
      {}
    );
  }

  approvalAccess(): Promise<AgentApprovalAccess> {
    return this.request("GET", "/approvals/access");
  }

  hierarchies(filter?: {
    namespace?: string;
    ownerId?: string;
    rootAgentId?: string;
  }): Promise<AgentHierarchyView[]> {
    const params = new URLSearchParams();
    if (filter?.namespace) params.set("namespace", filter.namespace);
    if (filter?.ownerId) params.set("ownerId", filter.ownerId);
    if (filter?.rootAgentId) params.set("rootAgentId", filter.rootAgentId);
    const query = params.toString();
    return this.request("GET", query ? `/hierarchies?${query}` : "/hierarchies");
  }

  hierarchy(id: string): Promise<AgentHierarchyView> {
    return this.request("GET", `/hierarchies/${encodeURIComponent(id)}`);
  }

  createHierarchy(body: CreateAgentHierarchyRequest): Promise<AgentHierarchyView> {
    return this.request("POST", "/hierarchies", body);
  }

  copyHierarchy(id: string): Promise<AgentHierarchyView> {
    return this.request("POST", `/hierarchies/${encodeURIComponent(id)}/copy`);
  }

  updateHierarchy(id: string, body: UpdateAgentHierarchyRequest): Promise<AgentHierarchyView> {
    return this.request("PATCH", `/hierarchies/${encodeURIComponent(id)}`, body);
  }

  deleteHierarchy(id: string): Promise<{ id: string; removed: boolean }> {
    return this.request("DELETE", `/hierarchies/${encodeURIComponent(id)}`);
  }

  addHierarchyNode(id: string, body: AddAgentHierarchyNodeRequest): Promise<AgentHierarchyView> {
    return this.request("POST", `/hierarchies/${encodeURIComponent(id)}/nodes`, body);
  }

  updateHierarchyNode(
    id: string,
    nodeId: string,
    body: UpdateAgentHierarchyNodeRequest
  ): Promise<AgentHierarchyView> {
    return this.request(
      "PATCH",
      `/hierarchies/${encodeURIComponent(id)}/nodes/${encodeURIComponent(nodeId)}`,
      body
    );
  }

  removeHierarchyNode(id: string, nodeId: string): Promise<AgentHierarchyView> {
    return this.request(
      "DELETE",
      `/hierarchies/${encodeURIComponent(id)}/nodes/${encodeURIComponent(nodeId)}`
    );
  }

  reorderHierarchyNodes(id: string, body: ReorderAgentHierarchyRequest): Promise<AgentHierarchyView> {
    return this.request("POST", `/hierarchies/${encodeURIComponent(id)}/nodes/reorder`, body);
  }

  resolveHierarchy(id: string): Promise<ResolvedAgentHierarchy> {
    return this.request("GET", `/hierarchies/${encodeURIComponent(id)}/resolve`);
  }

  startRun(body: AgenticRunRequest, approval?: AgentApprovalHeaders): Promise<AgenticRunView> {
    return this.request("POST", "/agents/runs", body, approval);
  }

  run(runId: string): Promise<AgenticRunView> {
    return this.request("GET", `/agents/runs/${encodeURIComponent(runId)}`);
  }

  cancelRun(runId: string, reason?: string): Promise<AgenticCancelResult> {
    return this.request(
      "POST",
      `/agents/runs/${encodeURIComponent(runId)}/cancel`,
      reason ? { reason } : {}
    );
  }

  sessionEvents(sessionId: string): Promise<AgenticSessionEvent[]> {
    return this.request("GET", `/sessions/${encodeURIComponent(sessionId)}/events`);
  }

  sessionApprovals(sessionId: string): Promise<WorkspaceApprovalRequest[]> {
    return this.request("GET", `/sessions/${encodeURIComponent(sessionId)}/approvals`);
  }

  workspaces(): Promise<WorkspaceView[]> {
    return this.request("GET", "/workspaces");
  }

  private path(id: string): string {
    return `/agents/${encodeURIComponent(id)}`;
  }

  private request<T>(
    method: string,
    path: string,
    body?: unknown,
    approval?: AgentApprovalHeaders
  ): Promise<T> {
    return requestJson<T>(this.baseUrl, this.options, method, path, body, approval);
  }
}

/**
 * @description Send one JSON request to the harness
 * @summary A refused one throws the server's own message with its status; it never carries a key.
 * @param {string} baseUrl - Harness API base URL, without a trailing slash.
 * @param {AgentsClientOptions} options - token and fetch overrides.
 * @param {string} method - HTTP method.
 * @param {string} path - path of the route.
 * @param {unknown} [body] - sent as JSON.
 * @param {AgentApprovalHeaders} [approval] - typed PIN or approval credential, when the call is one that asks for it.
 * @return {Promise<T>} the parsed answer.
 * @throws {HarnessError} `AgentsRequestError` with the status of a refused request.
 * @function requestJson
 */
export async function requestJson<T>(
  baseUrl: string,
  { token, fetchImpl }: AgentsClientOptions,
  method: string,
  path: string,
  body?: unknown,
  approval?: AgentApprovalHeaders
): Promise<T> {
  const headers: Record<string, string> = {
    ...(body === undefined ? {} : { "content-type": "application/json" }),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(approval?.pin ? { [AGENTS_APPROVAL_PIN_HEADER]: approval.pin } : {}),
    ...(approval?.token ? { [AGENTS_APPROVAL_TOKEN_HEADER]: approval.token } : {}),
  };
  const response = await (fetchImpl ?? globalThis.fetch.bind(globalThis))(baseUrl + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let answer: unknown;
  try {
    answer = text ? JSON.parse(text) : undefined;
  } catch {
    answer = undefined;
  }
  if (!response.ok) {
    throw new HarnessError(
      failureReason(answer) ?? `HTTP ${response.status}`,
      "AgentsRequestError",
      response.status
    );
  }
  return answer as T;
}
