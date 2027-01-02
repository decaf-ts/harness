/**
 * @module harness-core/ui/workspace/workspace-api
 * @description Narrow API contract consumed by the Workspace page components.
 * @summary Declares the subset of harness REST calls and the pure view types the Workspace page
 * pieces use, so `plugins/core/src/ui` never imports the app's `HarnessApiClient`. The host application
 * provides {@link HARNESS_WORKSPACE_API} bound to its own client (for example with `useExisting`).
 */
import type { ILastUsedModels } from '@decaf-ts/harness/shared';
import type { GoalRef, GoalView } from '@decaf-ts/harness/shared';
import { InjectionToken } from '@angular/core';
import type {
  TerminalApprovalDecision,
  TerminalInteractionKind,
  TerminalInteractionSnapshot,
  TerminalQuestionResult,
} from '@decaf-ts/for-angular/terminal';
import type { AtFileSettings } from '../mentions/types';
import type { ProjectView } from "../api/types/projects";

/** One registered workspace as returned by `GET /workspaces`. */
export interface WorkspaceSummary {
  workspaceId: string;
  title: string;
  path: string;
}

/** One durable harness session as returned by `GET /sessions`. */
export interface HarnessSession {
  sessionId: string;
  title: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  model: string;
  /** Provider id associated with the session when known. */
  provider?: string;
  /** Reasoning effort of the last message, when one was chosen. */
  reasoningEffort?: string;
  status: string;
  /** Project scope when the session belongs to a project. */
  projectId?: string;
  /** Workspace scope when the session is bound to a workspace folder. */
  workspaceId?: string;
  /** How the session was created; unset for one the user opened. */
  origin?: string;
  /** Task/graph subtree root when the session was opened from a graph. */
  rootTaskId?: string;
  /** Team whose lead this conversation is, when it is an orchestration. */
  orchestration?: { teamId: string; worktrees: boolean };
  /** Task the conversation belongs to, when it is a task conversation. */
  taskId?: string;
  /** Whether this is the one main conversation of an agent in its workspace. */
  agentMain?: boolean;
  /** Agent profile whose conversation this is, when one owns it. */
  agentProfileId?: string;
  /** Agents of a room and the one that answers when nobody is named; absent outside a room. */
  room?: { members: string[]; lead?: string };
  /** Session-specific settings; absent when the session has none. */
  settings?: Record<string, unknown>;
  /** Whether a turn runs now; only `GET /sessions/:id` tells it. */
  running?: boolean;
  /** Ids of the accepted messages whose turn has not settled; only `GET /sessions/:id` tells them. */
  pendingMessages?: string[];
}

/** Approval mode the server applies; `read-only` comes from a command or the deployment. */
export interface WorkspaceSessionPermission {
  mode: 'agent' | 'edits' | 'auto' | 'full' | 'read-only';
  /** `false` when no OS sandbox confines commands on the server. */
  enforced: boolean;
}

/** One tool call waiting for a human, as `GET /sessions/:id/approvals` returns it. */
export interface WorkspaceApprovalRequest {
  id: string;
  tool: string;
  args?: unknown;
  sessionId?: string;
  /** Why the call asks, written by the server. */
  reason?: string;
  createdAt: number;
}

/** One durable session event as returned by `GET /sessions/:id/events`. */
export interface HarnessSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
}

/** Aggregate cost totals returned by `GET /ai/cost/totals`. */
export interface CostTotals {
  totalCost: number;
  currency: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
}

/**
 * @description About what the next message of a conversation may cost
 * @summary `known` is false when the model has no price or the conversation has no
 * stored call; else `amount` and `currency` are the estimate from the server.
 * @interface WorkspaceNextCallCost
 */
export interface WorkspaceNextCallCost {
  known: boolean;
  amount?: number;
  currency?: string;
}

/** Scope of the effective budget view. */
export type HarnessBudgetScope = 'company' | 'project';
/** Budget state reported by `GET /ai/budget`. */
export type HarnessBudgetState = 'unset' | 'ok' | 'warning' | 'hard-stop';

/** Per-provider cap usage folded into a `GET /ai/budget` view. */
export interface HarnessBudgetProviderUsage {
  provider: string;
  cap: number | null;
  spent: number;
  currency: string;
  usageRatio: number | null;
  state: HarnessBudgetState;
}

/** Effective budget view returned by `GET /ai/budget`. */
export interface HarnessBudgetView {
  scope: HarnessBudgetScope;
  projectId: string | null;
  limit: number;
  daily?: number | null;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  spent: number;
  spentToday?: number;
  spentCurrency: string;
  warningAt: number;
  hardStopAt: number;
  usageRatio: number;
  state: HarnessBudgetState;
  dailyState?: HarnessBudgetState;
  month?: string;
  callsWithoutPrice?: number;
  uncounted?: { currency: string; amount: number }[];
  providerUsage: HarnessBudgetProviderUsage[];
  updatedAt: string | null;
}

/** Settings of `GET /files/settings` the chat reads. */
export type HarnessFilesSettings = Pick<AtFileSettings, 'enabled' | 'ignorePastedMentions'>;

/** Request accepted by `POST /sessions/:id/rewind`. */
export interface WorkspaceRewindRequest {
  /** Durable id of the `user/message` event to retract. */
  retractedUserMessageId: string;
}

/** Normalized result of `POST /sessions/:id/rewind`. */
export interface WorkspaceRewindResult {
  sourceSessionId: string;
  childSessionId: string;
  sourceArchived: boolean;
  child?: HarnessSession;
}

/** Request accepted by `POST /sessions/:id/fork`. */
export interface WorkspaceForkRequest {
  /** Durable id of the assistant or user message event to fork at; without it the fork ends after the last finished turn. */
  messageId?: string;
  /** Optional child title; defaults to the source title. */
  title?: string;
}

/** Result of `POST /sessions/:id/fork`. */
export interface WorkspaceForkResult {
  sessionId: string;
  sourceSessionId: string;
  boundarySeq: number;
}

/** One indexed workspace entry returned by `GET /files/search`. */
export interface HarnessFileEntry {
  path: string;
  relative: string;
  kind: 'file' | 'dir';
}

/** Workspace path index returned by `GET /files/search`. */
export interface HarnessWorkspaceIndex {
  files: HarnessFileEntry[];
  truncated: boolean;
}

/**
 * @description Harness REST calls used by the Workspace page pieces.
 * @summary Methods return promises and mirror the signatures of the app's `HarnessApiClient`
 * subset; the host binds the token to that client or to an adapter.
 * @interface HarnessWorkspaceApi
 * @memberOf module:harness-core/ui/workspace/workspace-api
 */
export interface HarnessWorkspaceApi {
  /** List registered workspaces. */
  listWorkspaces(): Promise<Array<{ workspaceId: string; title: string; path: string }>>;
  /** The project that holds a workspace folder, or `null` when none or more than one does. */
  workspaceProject(workspaceId: string): Promise<ProjectView | null>;
  /** Read the current git branch of one workspace, or `null` when unavailable. */
  branch(workspaceId: string): Promise<{ branch: string | null }>;
  /** List durable sessions newest first. */
  listSessions(): Promise<HarnessSession[]>;
  /** The models the user used last, by workspace and by provider. */
  lastUsedModels(): Promise<ILastUsedModels>;
  /** Read one session, with what it does now. */
  getSession(sessionId: string): Promise<HarnessSession>;
  /** Read a session's durable event history. */
  history(sessionId: string): Promise<HarnessSessionEvent[]>;
  /** Read the current goal of a session with its process-local activation, or `null`. */
  goal(sessionId: string): Promise<GoalView | null>;
  /** Replace the current goal's objective, compare-and-set on `ref`. */
  editGoal(sessionId: string, ref: GoalRef, objective: string): Promise<GoalView>;
  /** Pause the current goal, compare-and-set on `ref`. */
  pauseGoal(sessionId: string, ref: GoalRef): Promise<GoalView>;
  /** Resume the current goal, compare-and-set on `ref`. */
  resumeGoal(sessionId: string, ref: GoalRef): Promise<GoalView>;
  /** Clear the current goal with a tombstone, compare-and-set on `ref`. */
  clearGoal(sessionId: string, ref: GoalRef): Promise<GoalRef>;
  /** Replace the session's stored settings object through `POST /sessions/:id/settings`. */
  setSessionSettings(sessionId: string, settings: Record<string, unknown>): Promise<void>;
  /** Whether a plugin id is enabled. */
  isPluginEnabled(id: string): Promise<boolean>;
  /** Read the resolved files plugin settings. */
  filesSettings(options?: { quiet?: boolean }): Promise<HarnessFilesSettings>;
  /** Read the workspace path index for the `@` picker. */
  filesSearch(sessionId?: string, options?: { quiet?: boolean }): Promise<HarnessWorkspaceIndex>;
  /** Read aggregate cost totals, optionally for one session. */
  costTotals(sessionId?: string): Promise<CostTotals>;
  /** Read the effective budget/cap view. */
  aiBudget(options?: { scope?: HarnessBudgetScope; projectId?: string }): Promise<HarnessBudgetView>;
  /** Read about what the next message of a conversation may cost, for a provider and model. */
  nextCallCost(sessionId: string, provider: string, model: string): Promise<WorkspaceNextCallCost>;
  /** Rewind a session before one of its user messages through the rewind plugin. */
  rewindSession(
    sessionId: string,
    request: WorkspaceRewindRequest
  ): Promise<WorkspaceRewindResult>;
  /** Fork a session at one of its durable messages, or after its last finished turn, through `POST /sessions/:id/fork`. */
  forkSession(
    sessionId: string,
    request?: WorkspaceForkRequest
  ): Promise<WorkspaceForkResult>;
  /** Download the archive of a session (`GET /sessions/:id/export`) and save it under the server's file name. */
  exportSession(sessionId: string): Promise<void>;
  /** Mark a conversation as read, as opening it does; a refusal is silent for the caller. */
  markSessionRead(sessionId: string): Promise<{ unreadSessionIds: string[] }>;
  /** Read the approval mode of a session, started or not. */
  sessionPermission(sessionId: string): Promise<WorkspaceSessionPermission>;
  /** Choose the approval mode; widening rejects with status 401 without the human credential. */
  selectSessionPermission(
    sessionId: string,
    mode: 'agent' | 'edits' | 'auto' | 'full',
    access?: WorkspaceApprovalAccess
  ): Promise<WorkspaceSessionPermission>;
  /** What the page has to type after a refused decision. */
  approvalAccess(): Promise<{ secret: WorkspaceApprovalSecret | null; pinLength?: number }>;
  /** Pending tool approvals of a session and of its children. */
  sessionApprovals(sessionId: string): Promise<WorkspaceApprovalRequest[]>;
  /** Approve or deny one tool call; the server may ask for the PIN or the configured token. */
  respondApproval(
    id: string,
    body: { approved: boolean; reason?: string },
    access?: WorkspaceApprovalAccess
  ): Promise<unknown>;
  /** List the pending core interactions, optionally for one session. */
  pendingInteractions(
    sessionId?: string,
    options?: { quiet?: boolean }
  ): Promise<TerminalInteractionSnapshot[]>;
  /** Answer a core question or record a core approval decision. */
  answerInteraction(
    id: string,
    answer: TerminalQuestionResult | TerminalApprovalDecision,
    reason?: string,
    options?: { quiet?: boolean } & WorkspaceApprovalAccess
  ): Promise<TerminalInteractionSnapshot>;
  /** Cancel a pending core interaction. */
  cancelInteraction(
    id: string,
    reason?: string,
    options?: { kind?: TerminalInteractionKind; quiet?: boolean }
  ): Promise<TerminalInteractionSnapshot>;
  /** List the pending terminal interactions, optionally for one session. */
  terminalInteractions(
    sessionId?: string,
    options?: { quiet?: boolean }
  ): Promise<TerminalInteractionSnapshot[]>;
  /** Answer a terminal question or record an approval decision. */
  answerTerminalInteraction(
    id: string,
    answer: TerminalQuestionResult | TerminalApprovalDecision,
    reason?: string,
    options?: { quiet?: boolean } & WorkspaceApprovalAccess
  ): Promise<TerminalInteractionSnapshot>;
  /** Cancel a pending terminal interaction. */
  cancelTerminalInteraction(
    id: string,
    reason?: string,
    options?: { kind?: TerminalInteractionKind; quiet?: boolean }
  ): Promise<TerminalInteractionSnapshot>;
}

/** What an approval may need typed. */
export type WorkspaceApprovalSecret = 'pin' | 'token';

/** The PIN typed for one decision; never stored. */
export interface WorkspaceApprovalAccess {
  credential?: { pin?: string };
}

/** Injection token of the Workspace page API contract. */
export const HARNESS_WORKSPACE_API = new InjectionToken<HarnessWorkspaceApi>('HARNESS_WORKSPACE_API');
