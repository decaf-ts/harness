import type { PromptAssemblyContext } from "../prompt/SystemPromptService";

/**
 * @description Session event type carrying the durable plan-mode selection
 * @summary A log-only, whole-value-replace event: the last `plan/mode` in a
 * session log wins. It derives no LLM message; plan guidance is injected by the
 * prompt section instead.
 * @const PLAN_MODE_EVENT
 * @category Plan
 */
export const PLAN_MODE_EVENT = "plan/mode";

/**
 * @description Name of the conditional plan-mode guidance prompt section
 * @const PLAN_POLICY_SECTION
 * @category Plan
 */
export const PLAN_POLICY_SECTION = "plan:policy";

/**
 * @description Name of the plan-mode status prompt section
 * @const PLAN_STATUS_SECTION
 * @category Plan
 */
export const PLAN_STATUS_SECTION = "plan:status";

/**
 * @description Sort order of the plan-mode guidance section
 * @const PLAN_POLICY_SECTION_ORDER
 * @category Plan
 */
export const PLAN_POLICY_SECTION_ORDER = 900;

/**
 * @description Sort order of the plan-mode status section
 * @const PLAN_STATUS_SECTION_ORDER
 * @category Plan
 */
export const PLAN_STATUS_SECTION_ORDER = 901;

/**
 * @description Model-facing tool name that presents a plan for review
 * @const EXIT_PLAN_MODE
 * @category Plan
 */
export const EXIT_PLAN_MODE = "exit_plan_mode";

/**
 * @description Question id echoed in the plan review answer
 * @const PLAN_REVIEW_ID
 * @category Plan
 */
export const PLAN_REVIEW_ID = "plan-review";

/**
 * @description Approve option label in the plan review interaction
 * @const PLAN_APPROVE_LABEL
 * @category Plan
 */
export const PLAN_APPROVE_LABEL = "Approve";

/**
 * @description Keep-planning option label in the plan review interaction
 * @const PLAN_KEEP_PLANNING_LABEL
 * @category Plan
 */
export const PLAN_KEEP_PLANNING_LABEL = "Keep planning";

/**
 * @description Default deployment-owned guidance rendered while plan mode is active
 * @const DEFAULT_PLAN_MODE_SECTION
 * @category Plan
 */
export const DEFAULT_PLAN_MODE_SECTION =
  "You are in plan mode. Explore and design before executing. When the design is complete, present the whole plan by calling exit_plan_mode with the plan written as markdown that starts with a # heading. The user reviews the plan and either approves it (plan mode exits and you carry it out from your next step) or asks you to keep planning (the feedback returns in the tool result; revise and present again).";

/**
 * @description Plan-mode state retained from the durable log
 * @summary `active` is the mode in force from the last `plan/mode` event;
 * `entered` records whether plan mode has ever been activated in the session,
 * so the guidance can be retired with a status notice after the first exit.
 * @interface PlanUnitState
 * @category Plan
 */
export interface PlanUnitState {
  /** Whether plan mode is in force from the last logged `plan/mode` event. */
  active: boolean;
  /** Whether a logged `plan/mode` has ever activated plan mode in this session. */
  entered: boolean;
}

/**
 * @description Wire projection of plan-mode state
 * @summary `pending` is reserved for a selection queued during an open turn;
 * the harness commits selections immediately, so it is currently always
 * `false`. It is kept so clients can render the upstream wire shape.
 * @interface PlanProjection
 * @category Plan
 */
export interface PlanProjection extends PlanUnitState {
  /** Whether a requested mode change still awaits the next accepted step. */
  pending: boolean;
}

/**
 * @description Deployment-owned plan-mode configuration
 * @summary Only `section` is accepted; any other key fails validation so a
 * typo cannot silently drop the guidance.
 * @interface PlanModeConfig
 * @category Plan
 */
export interface PlanModeConfig {
  /** Guidance rendered as the `plan:policy` prompt section while active. */
  section?: string;
}

/**
 * @description Validated, detached plan-mode configuration
 * @interface ResolvedPlanModeConfig
 * @category Plan
 */
export interface ResolvedPlanModeConfig {
  section: string;
}

/**
 * @description Machine-routable plan-mode failure classes
 * @summary Mirrors the upstream plan-mode error vocabulary:
 * - `PLAN_NOT_ACTIVE`: the caller is not in plan mode; exit requires an active plan.
 * - `PLAN_REVIEW_INTERRUPTED`: the review outlived the service; present it again.
 * - `PLAN_REVISION_REQUESTED`: the user chose to keep planning; revise and present again.
 * - `PLAN_STATE_UNAVAILABLE`: plan state cannot be read yet; await initialization.
 * @typedef PlanModeErrorCode
 * @category Plan
 */
export type PlanModeErrorCode =
  | "PLAN_NOT_ACTIVE"
  | "PLAN_REVIEW_INTERRUPTED"
  | "PLAN_REVISION_REQUESTED"
  | "PLAN_STATE_UNAVAILABLE";

/**
 * @description Prompt section text provider context accepted by plan mode
 * @summary Plan sections read the cached, session-scoped plan state; assembly
 * contexts without a `sessionId` render nothing.
 * @typedef PlanPromptContext
 * @category Plan
 */
export type PlanPromptContext = PromptAssemblyContext;
