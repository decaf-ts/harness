/**
 * @module harness-agents/shared/contracts
 * @description Shapes both sides of the agents plugin use for the tool roster, the teams and the approval checks.
 * @summary Pure types: no Node, Nest or Angular import, so the screens and the server read them alike.
 */

/**
 * @description One tool an agent may be given, as `GET /agents/tools` lists it
 * @interface AgentToolView
 * @category Plugins
 */
export interface AgentToolView {
  /** Canonical tool name. */
  readonly name: string;
  /** What the tool does, as the model reads it. */
  readonly description: string;
}

/**
 * @description What the page must type to approve a wide approval mode
 * @summary `"pin"` asks the confirmation PIN of the harness; `"token"` the configured approval
 * credential; `null` when a refused request needs no typed secret.
 * @typedef {("pin"|"token"|null)} AgentApprovalSecret
 * @category Plugins
 */
export type AgentApprovalSecret = "pin" | "token" | null;

/**
 * @description Answer of `GET /approvals/access`: the kind of secret to ask for
 * @interface AgentApprovalAccess
 * @category Plugins
 */
export interface AgentApprovalAccess {
  /** Kind of secret the page must ask for; `null` means no typed secret is needed. */
  readonly secret: AgentApprovalSecret;
  /** Length of the confirmation PIN, when the secret is the PIN. */
  readonly pinLength?: number;
}

/**
 * @description Headers that authenticate a human approval with one typed value
 * @interface AgentApprovalHeaders
 * @category Plugins
 */
export interface AgentApprovalHeaders {
  /** Confirmation PIN typed for one call; never stored. */
  readonly pin?: string;
  /** Configured approval credential typed for this page. */
  readonly token?: string;
}

/**
 * @description The part of a team a screen reads to know where an agent stands
 * @summary Matches the hierarchy views of `GET /hierarchies`; the screens read the name, the
 * places and who reviews the team or a place.
 * @interface AgentTeamView
 * @category Plugins
 */
export interface AgentTeamView {
  readonly id: string;
  readonly name?: string;
  readonly reviewerAgentId?: string;
  readonly nodes?: ReadonlyArray<{
    readonly id?: string;
    readonly agentProfileId?: string;
    readonly reviewerAgentId?: string;
    /** Place above this one in the team; absent at the top. */
    readonly parentNodeId?: string;
  }>;
}

/**
 * @description One rule as `GET /agents/rules` lists it
 * @interface AgentRuleView
 * @category Plugins
 */
export interface AgentRuleView {
  /** Rule id; the built-in rule has the fixed id `ask-user`. */
  readonly id: string;
  /** Readable name of the rule. */
  readonly name: string;
  /** Text the prompt receives when the rule holds. */
  readonly text: string;
  /** Whether the rule is on. */
  readonly on: boolean;
  /** Whether the rule holds in every conversation and comes ticked in every agent. */
  readonly global: boolean;
  /** Whether the rule is the built-in one: it comes first and cannot be deleted. */
  readonly builtin: boolean;
}

/**
 * @description Request body for creating a rule
 * @summary A new rule always comes on and not Global.
 * @interface CreateAgentRuleRequest
 * @category Plugins
 */
export interface CreateAgentRuleRequest {
  /** Readable name, one line. */
  readonly name: string;
  /** Text the prompt receives. */
  readonly text: string;
}

/**
 * @description Request body for patching a rule
 * @interface UpdateAgentRuleRequest
 * @category Plugins
 */
export interface UpdateAgentRuleRequest {
  readonly name?: string;
  readonly text?: string;
  readonly on?: boolean;
  readonly global?: boolean;
}
