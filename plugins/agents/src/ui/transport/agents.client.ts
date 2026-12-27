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
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
import type {
  AgentApprovalAccess,
  AgentApprovalHeaders,
  AgentTeamView,
  AgentToolView,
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

  approvalAccess(): Promise<AgentApprovalAccess> {
    return this.request("GET", "/approvals/access");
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
