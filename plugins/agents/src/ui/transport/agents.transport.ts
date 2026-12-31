/**
 * @module harness-agents/ui/transport/agents.transport
 * @description How the agent screens reach the server.
 */
import { InjectionToken, inject } from "@angular/core";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
} from "@decaf-ts/harness-core/ui/common";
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
  AgentApprovalAccess,
  AgentApprovalHeaders,
  AgentRuleView,
  AgentTeamView,
  AgentToolView,
  CreateAgentRuleRequest,
  UpdateAgentRuleRequest,
} from "../../shared/contracts.js";
import { AgentsClient } from "./agents.client";

/**
 * @description Requests of the agents plugin, for its screen
 * @interface AgentsTransport
 * @category Plugins
 */
export interface AgentsTransport {
  /** The agent profiles. */
  list(): Promise<AgentProfileView[]>;
  /** Creates an agent; `approval` carries the human credential when a wide approval mode is asked for. */
  create(body: CreateAgentProfileRequest, approval?: AgentApprovalHeaders): Promise<AgentProfileView>;
  /** Changes the fields sent; `approval` carries the human credential when a wide approval mode is asked for. */
  update(id: string, body: UpdateAgentProfileRequest, approval?: AgentApprovalHeaders): Promise<AgentProfileView>;
  /** Deletes an agent and its versions; refuses `409` when a team still uses it. */
  remove(id: string): Promise<{ id: string; removed: boolean }>;
  /** Publishes the draft as a new version. */
  publish(id: string): Promise<AgentProfileVersionView>;
  /** The published versions, newest first. */
  versions(id: string): Promise<AgentProfileVersionView[]>;
  /** Copies a published version onto the draft; `approval` carries the human credential for a wide mode. */
  restore(id: string, revision: number, approval?: AgentApprovalHeaders): Promise<AgentProfileView>;
  /** Pauses an agent, with a reason or none; a limited remote device is refused `403`. */
  pause(id: string, reason?: string): Promise<AgentProfileView>;
  /** Resumes a paused agent; a limited remote device is refused `403`. */
  resume(id: string): Promise<AgentProfileView>;
  /** Runs one test of the draft. */
  test(id: string, input: string): Promise<AgentTestBenchResult>;
  /** The tools an agent may be given, without the ones of delegation. */
  tools(): Promise<AgentToolView[]>;
  /** The catalogue of skills (`GET /skills`). */
  skills(): Promise<SkillCatalogEntry[]>;
  /** The teams, to know where an agent stands. */
  teams(): Promise<AgentTeamView[]>;
  /** The limits of team runs and of the test bench. */
  settings(): Promise<AgentsSettingsValues>;
  /** Saves the fields of the limits sent. */
  saveSettings(patch: Partial<AgentsSettingsValues>): Promise<AgentsSettingsValues>;
  /** The rules of the agent conversations, the built-in one first. */
  rules(): Promise<AgentRuleView[]>;
  /** Creates a rule; it comes on and not Global. */
  createRule(body: CreateAgentRuleRequest): Promise<AgentRuleView>;
  /** Changes the fields of a rule sent. */
  updateRule(id: string, body: UpdateAgentRuleRequest): Promise<AgentRuleView>;
  /** Deletes a rule; the built-in one is refused. */
  deleteRule(id: string): Promise<{ id: string; removed: boolean }>;
  /** Restores the default text of the built-in rule. */
  restoreRule(id: string): Promise<AgentRuleView>;
  /** What the page has to type to approve a wide mode: the PIN, the configured credential or nothing. */
  approvalAccess(): Promise<AgentApprovalAccess>;
  /** The teams (hierarchies), optionally filtered. */
  hierarchies(filter?: {
    namespace?: string;
    ownerId?: string;
    rootAgentId?: string;
  }): Promise<AgentHierarchyView[]>;
  /** One team with its nodes. */
  hierarchy(id: string): Promise<AgentHierarchyView>;
  /** Creates a team; the root node is implicit. */
  createHierarchy(body: CreateAgentHierarchyRequest): Promise<AgentHierarchyView>;
  /** Copies a team with its rules, places and limits under a new name. */
  copyHierarchy(id: string): Promise<AgentHierarchyView>;
  /** Changes the fields of a team sent. */
  updateHierarchy(id: string, body: UpdateAgentHierarchyRequest): Promise<AgentHierarchyView>;
  /** Deletes a team and its nodes. */
  deleteHierarchy(id: string): Promise<{ id: string; removed: boolean }>;
  /** Adds a child node under an agent of the team. */
  addHierarchyNode(id: string, body: AddAgentHierarchyNodeRequest): Promise<AgentHierarchyView>;
  /** Changes the label, instructions, parent or order of a node. */
  updateHierarchyNode(
    id: string,
    nodeId: string,
    body: UpdateAgentHierarchyNodeRequest
  ): Promise<AgentHierarchyView>;
  /** Removes a node and its subtree. */
  removeHierarchyNode(id: string, nodeId: string): Promise<AgentHierarchyView>;
  /** Applies a new sibling order under one parent. */
  reorderHierarchyNodes(id: string, body: ReorderAgentHierarchyRequest): Promise<AgentHierarchyView>;
  /** The runnable tree of a team. */
  resolveHierarchy(id: string): Promise<ResolvedAgentHierarchy>;
  /** Starts a team run; `approval` carries the human credential when a wide mode is asked for. */
  startRun(body: AgenticRunRequest, approval?: AgentApprovalHeaders): Promise<AgenticRunView>;
  /** The current view of a run. */
  run(runId: string): Promise<AgenticRunView>;
  /** Stops a running run. */
  cancelRun(runId: string, reason?: string): Promise<AgenticCancelResult>;
  /** The durable events of a conversation (`GET /sessions/:id/events`). */
  sessionEvents(sessionId: string): Promise<AgenticSessionEvent[]>;
  /** The tool calls of a conversation and of its children waiting for a human. */
  sessionApprovals(sessionId: string): Promise<WorkspaceApprovalRequest[]>;
  /** The workspaces a run may work in. */
  workspaces(): Promise<WorkspaceView[]>;
}

/**
 * @description The transport of the agents plugin
 * @summary `AgentsClient` on the address and the token the application already gives to the harness
 * components; provide another one to replace it.
 * @const AGENTS_TRANSPORT
 */
export const AGENTS_TRANSPORT = new InjectionToken<AgentsTransport>("AGENTS_TRANSPORT", {
  providedIn: "root",
  factory: () =>
    new AgentsClient(inject(HARNESS_UI_API_BASE), {
      token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
    }),
});
