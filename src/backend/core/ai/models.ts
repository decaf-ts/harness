import type { LlmUsage } from "../llm/LlmService";

/**
 * @description Contribution kinds a plugin may expose to the AI surface
 * @summary The AI plane is assembled from plugin contributions rather than a
 * fixed provider list: `modelProvider` contributes an LLM provider descriptor
 * (models, pricing, default model), `agentRunner` contributes a selectable
 * agent-runner descriptor, and `usageWidget` contributes a usage/cost widget.
 * @const AI_CONTRIBUTION_KINDS
 * @category AI
 */
export const AI_CONTRIBUTION_KINDS = {
  modelProvider: "modelProvider",
  agentRunner: "agentRunner",
  usageWidget: "usageWidget",
} as const;

/**
 * @description Union of the AI contribution kinds in {@link AI_CONTRIBUTION_KINDS}
 * @typedef {('modelProvider'|'agentRunner'|'usageWidget')} AiContributionKind
 * @category AI
 */
export type AiContributionKind =
  (typeof AI_CONTRIBUTION_KINDS)[keyof typeof AI_CONTRIBUTION_KINDS];

/**
 * @description Logical role an LLM selection plays in routing
 * @summary `primary` is the default model, `cheap` favors lower cost for
 * auxiliary work, and `fallback` is used when a higher-priority role fails.
 * @typedef {('primary'|'cheap'|'fallback')} LlmModelRole
 * @category AI
 */
export type LlmModelRole = "primary" | "cheap" | "fallback";

/**
 * @description Ordered list of every valid {@link LlmModelRole}
 * @summary Order is `primary`, `cheap`, `fallback` and is used by the routing
 * chain to decide which roles may substitute for a failing one.
 * @const LLM_MODEL_ROLES
 * @category AI
 */
export const LLM_MODEL_ROLES: readonly LlmModelRole[] = [
  "primary",
  "cheap",
  "fallback",
];

/**
 * @description Per-token pricing for a model, expressed per one million tokens
 * @summary `inputPerMillion` and `outputPerMillion` are required rates; the
 * cache, reasoning, and other rates are optional and treated as zero when
 * absent by {@link computeCost}. `currency` labels the resulting costs.
 * @interface LlmTokenPrice
 * @category AI
 */
export interface LlmTokenPrice {
  inputPerMillion: number;
  outputPerMillion: number;
  cacheReadPerMillion?: number;
  cacheWritePerMillion?: number;
  reasoningPerMillion?: number;
  currency: string;
}

/**
 * @description One model offered by an LLM provider
 * @summary `provider` and `model` together form the selection identity; the
 * optional `roles` list maps the model onto routing roles and `pricing` feeds
 * cost computation.
 * @interface LlmModelDescriptor
 * @category AI
 */
export interface LlmModelDescriptor {
  provider: string;
  model: string;
  label?: string;
  contextWindow?: number;
  roles?: LlmModelRole[];
  pricing?: LlmTokenPrice;
}

/**
 * @description An LLM provider and the models it exposes
 * @summary Registered by a `modelProvider` contribution. `defaultModel` is the
 * model used when a routing policy selects the provider but no model, and
 * `order` controls display ordering in provider lists.
 * @interface LlmModelProviderDescriptor
 * @category AI
 */
export interface LlmModelProviderDescriptor {
  id: string;
  label?: string;
  models: LlmModelDescriptor[];
  defaultModel?: string;
  baseUrl?: string;
  order?: number;
  pluginId?: string;
}

/**
 * @description An agent runner a plugin contributes
 * @summary Runners describe how agent turns are executed. `capabilities` is an
 * open vocabulary used for presentation and selection; `order` controls list
 * ordering.
 * @interface AgentRunnerDescriptor
 * @category AI
 */
export interface AgentRunnerDescriptor {
  id: string;
  label?: string;
  description?: string;
  capabilities?: string[];
  order?: number;
  pluginId?: string;
}

/**
 * @description A usage or cost widget a plugin contributes
 * @summary Describes a client-plane widget bound to the usage/cost surface.
 * `order` controls list ordering.
 * @interface UsageWidgetDescriptor
 * @category AI
 */
export interface UsageWidgetDescriptor {
  id: string;
  label?: string;
  description?: string;
  order?: number;
  pluginId?: string;
}

/**
 * @description A resolved provider/model choice for one routing role
 * @summary Returned by the routing service. `reason` optionally explains why
 * this selection won over others.
 * @interface LlmSelection
 * @category AI
 */
export interface LlmSelection {
  provider: string;
  model: string;
  role: LlmModelRole;
  reason?: string;
}

/**
 * @description A partial provider/model override within a routing policy
 * @summary Either field may be omitted; the routing service merges layers and
 * then falls back to provider defaults for anything missing.
 * @interface LlmRoleSelection
 * @category AI
 */
export interface LlmRoleSelection {
  provider?: string;
  model?: string;
}

/**
 * @description Per-scope selection overrides for each routing role
 * @summary A global policy may be refined by an agent policy and then a block
 * policy; each role entry overrides the same role in the layers below it.
 * @interface LlmRoutingPolicy
 * @category AI
 */
export interface LlmRoutingPolicy {
  primary?: LlmRoleSelection;
  cheap?: LlmRoleSelection;
  fallback?: LlmRoleSelection;
}

/**
 * @description Routing policy layers from broadest to narrowest
 * @summary `global` is always present after resolution; `agent` and `block`
 * are present only when a policy is registered for the current ids.
 * @interface LlmRoutingScopes
 * @category AI
 */
export interface LlmRoutingScopes {
  global?: LlmRoutingPolicy;
  agent?: LlmRoutingPolicy;
  block?: LlmRoutingPolicy;
}

/**
 * @description Routing scopes as resolved by the routing service
 * @summary Differs from {@link LlmRoutingScopes} only in that `global` is
 * guaranteed to be present once the service has resolved the active layers.
 * @interface ResolvedLlmRoutingPolicy
 * @category AI
 */
export interface ResolvedLlmRoutingPolicy {
  global: LlmRoutingPolicy;
  agent?: LlmRoutingPolicy;
  block?: LlmRoutingPolicy;
}

/**
 * @description Why the routing service moved to the next candidate
 * @summary `rate-limit` and `unavailable` are classified from provider error
 * text; `error` covers other failures; `manual` is caller-supplied.
 * @typedef {('rate-limit'|'unavailable'|'error'|'manual'|'budget')} LlmFallbackReason
 * @category AI
 */
export type LlmFallbackReason =
  | "rate-limit"
  | "unavailable"
  | "error"
  | "manual"
  | "budget";

/**
 * @description A recorded routing fallback from one selection to another
 * @summary Captures the requested role, the failed `from` selection (absent on
 * the first attempt), the `to` selection that is tried next, the classified
 * reason, redacted detail text, the scope ids, and the epoch millisecond `at`.
 * @interface LlmFallbackTrigger
 * @category AI
 */
export interface LlmFallbackTrigger {
  sessionId?: string;
  agentId?: string;
  blockId?: string;
  requestedRole: LlmModelRole;
  from?: LlmSelection;
  to: LlmSelection;
  reason: LlmFallbackReason;
  detail?: string;
  at: number;
}

/**
 * @description Cost of one model call broken down by token category
 * @summary Each component is the matching token count multiplied by its
 * per-million rate; `totalCost` is their sum and `currency` labels the amounts.
 * @interface CostComputation
 * @category AI
 */
export interface CostComputation {
  inputCost: number;
  outputCost: number;
  cacheReadCost: number;
  cacheWriteCost: number;
  reasoningCost: number;
  totalCost: number;
  currency: string;
}

/**
 * @description Input accepted by the cost service when recording a call
 * @summary `usage` is priced with `pricing` when supplied, otherwise with the
 * registered price for `provider`/`model`. The identity fields (`id`,
 * `sessionId`, `createdAt`, ...) are optional and defaulted by the service;
 * `blockId` attributes the call to a workflow block when it originates from a
 * workflow run.
 * @interface LlmCostRowInput
 * @category AI
 */
export interface LlmCostRowInput {
  id?: string;
  projectId?: string;
  taskId?: string;
  agentId?: string;
  runId?: string;
  sessionId?: string;
  stepId?: string;
  blockId?: string;
  /** Number of the try of the task; absent is the first (`1`). */
  attempt?: number;
  provider: string;
  model: string;
  usage: LlmUsage;
  pricing?: LlmTokenPrice;
  createdAt?: number;
}
