/**
 * @module harness-agents/ui/transport/agents.transport
 * @description How the agent screens reach the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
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
  AgentTeamView,
  AgentToolView,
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
  /** What the page has to type to approve a wide mode: the PIN, the configured credential or nothing. */
  approvalAccess(): Promise<AgentApprovalAccess>;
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
