import type { LockOwner } from "../persistence/lockOwner";
import type { SandboxMode } from "../tools/SandboxPolicy";
import { AGENT_APPROVAL_MODE_PRESETS } from "../../../shared/agents";

/**
 * Interaction kinds supported by the interaction service.
 */
export const INTERACTION_KINDS = ["question", "approval"] as const;
/**
 * One supported interaction kind.
 */
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

/**
 * Lifecycle statuses an interaction can hold.
 */
export const INTERACTION_STATUSES = [
  "pending",
  "answered",
  "approved",
  "rejected",
  "cancelled",
] as const;
/**
 * One lifecycle status an interaction can hold.
 */
export type InteractionStatus = (typeof INTERACTION_STATUSES)[number];

/**
 * Why a pending interaction ended as cancelled.
 */
export const INTERACTION_END_REASONS = [
  "cancelled",
  "timed_out",
  "stopped",
  "aborted",
] as const;
/**
 * One reason a cancelled interaction ended, kept apart from its human-readable reason.
 */
export type InteractionEndReason = (typeof INTERACTION_END_REASONS)[number];

/**
 * Identity of the server that waits for one pending interaction.
 * @summary The identity of the persistence locks, with the token of the owning
 * InteractionService instance. It tells a row left by a crash from a row another
 * live server is still waiting for.
 */
export type InteractionWaiter = LockOwner;

/**
 * Approval policies accepted by the permission layer.
 */
export const APPROVAL_POLICIES = ["ask", "never"] as const;
/**
 * One approval policy mode.
 */
export type ApprovalPolicy = (typeof APPROVAL_POLICIES)[number];

/**
 * One selectable option on an interaction question.
 */
export interface InteractionQuestionOption {
  label: string;
  description?: string;
}

/**
 * One question posed to the user.
 */
export interface InteractionQuestion {
  id?: string;
  question: string;
  header?: string;
  options?: InteractionQuestionOption[];
  multiSelect?: boolean;
  secret?: boolean;
}

/**
 * The user's answer to one question.
 */
export interface InteractionAnswer {
  id?: string;
  selected: string[];
  custom?: string;
  /** The question was secret: the value is not here. */
  secret?: true;
  /** Environment variable that holds the secret in the commands of the session. */
  variable?: string;
  /** The secret was too short to hide, so it was not kept. */
  tooShort?: true;
}

/**
 * Resolved answers for a question interaction.
 */
export interface InteractionQuestionResult {
  answers: InteractionAnswer[];
}

/**
 * Payload carried by a question or approval interaction.
 */
export interface InteractionPayload {
  questions?: InteractionQuestion[];
  toolName?: string;
  toolDescription?: string;
  arguments?: Record<string, any>;
  reason?: string;
}

/**
 * Persisted state of one interaction.
 */
export interface InteractionSnapshot {
  id: string;
  sessionId: string;
  kind: InteractionKind;
  status: InteractionStatus;
  payload: InteractionPayload;
  answer?: Record<string, any>;
  reason?: string;
  /** Verified human actor recorded on an approval decision. */
  actor?: string;
  /** Credential source that authorized an approval decision. */
  credentialSource?: string;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number;
}

/**
 * Input for creating an interaction.
 */
export interface InteractionCreateInput {
  id?: string;
  sessionId: string;
  kind: InteractionKind;
  payload: InteractionPayload;
  timeoutMs?: number;
  reason?: string;
  /** Aborts opening while its pending event is being stored, cancelling the row. */
  signal?: AbortSignal;
}

/**
 * Server-derived human authorization recorded with an approval decision.
 */
export interface InteractionAuthorization {
  actor: string;
  credentialSource?: string;
}

/**
 * An answer submitted for a pending interaction.
 */
export interface InteractionSubmission {
  answer: Record<string, any>;
  reason?: string;
  /** Verified human identity for approval-kind submissions only. */
  authorization?: InteractionAuthorization;
}

/**
 * Options for waiting on an interaction to resolve.
 */
export interface InteractionWaitOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Input for requesting approval of a tool call.
 */
export interface ApprovalRequestInput {
  sessionId?: string;
  toolName: string;
  toolDescription?: string;
  arguments?: Record<string, any>;
  reason?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Resolved approval decision.
 */
export interface ApprovalDecision {
  approved: boolean;
  reason?: string;
}

/**
 * Access mode a tool requires.
 */
export type ToolAccess = "read" | "write";
/**
 * Kind of decision produced by a permission preset.
 */
export type PresetDecisionKind = "allow" | "ask" | "deny";

/**
 * A named permission preset.
 */
export interface PermissionPresetSpec {
  /**
   * Calls that run without a prompt under `ask`: `edits` the file edit tools,
   * `all` every guarded tool except plugin changes and, without an OS sandbox,
   * commands.
   */
  allow?: "edits" | "all";
  name: string;
  sandbox: SandboxMode;
  approval: ApprovalPolicy;
  description?: string;
}

/**
 * One selectable option in the permission catalog.
 */
export interface PermissionCatalogOption {
  value: string;
  name: string;
  description?: string;
}

/**
 * Permission catalog exposed to clients.
 */
export interface PermissionCatalog {
  options: PermissionCatalogOption[];
  defaultOptions: PermissionCatalogOption[];
  defaultPreset: string;
}

/**
 * Persisted permission selection for a session.
 */
export interface PermissionSelectionSnapshot {
  sessionId: string;
  preset: string;
  updatedAt: number;
}

/**
 * Resolved permission decision for a tool call.
 */
export interface PresetDecision {
  kind: PresetDecisionKind;
  preset: string;
  access: ToolAccess;
  reason: string;
  code?: string;
}

/**
 * Tool target evaluated by a preset gate.
 */
export interface PresetGateTarget {
  name: string;
  requiresApproval?: boolean;
}

/**
 * Preset name used when a session selects custom permissions.
 */
export const CUSTOM_PRESET = "custom";

/**
 * The approval modes of the composer, narrowest first.
 * The map has one home in `src/shared/agents` (`AGENT_APPROVAL_MODE_PRESETS`), shared with the
 * agents plugin; this name stays for the composer, the controllers and the core callers.
 */
export const PERMISSION_MODE_PRESETS = AGENT_APPROVAL_MODE_PRESETS;

/** One approval mode of the composer. */
export type PermissionMode = keyof typeof PERMISSION_MODE_PRESETS;
