/**
 * @description Request body for creating an agent profile.
 * @summary `persona` is optional and defaults to an empty string. `model` is
 * also optional, but a missing or blank value is resolved from the server's
 * default LLM selection (falling back to its active provider/model); when no
 * server default model exists the create is rejected, so a profile is never
 * persisted without a usable model. Publishing later requires `persona` and
 * `model` to be non-empty.
 * @interface CreateAgentProfileRequest
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface CreateAgentProfileRequest {
  name: string;
  description?: string;
  persona?: string;
  provider?: string;
  model?: string;
  cheapModel?: string;
  fallbackModel?: string;
  tools?: string[];
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
}

/**
 * @description Request body for patching an agent profile; every field is
 * optional. Omitting `model` keeps the current one, but if the current model is
 * empty the value is resolved from the server's default LLM selection; a blank
 * `model` always triggers that resolution. When no server default exists the
 * update is rejected rather than persisting a model-less profile.
 * @interface UpdateAgentProfileRequest
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface UpdateAgentProfileRequest {
  name?: string;
  description?: string;
  persona?: string;
  provider?: string;
  model?: string;
  cheapModel?: string;
  fallbackModel?: string;
  tools?: string[];
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
}

/**
 * @description Serialised agent profile returned by the service and API.
 * @summary The public projection of an {@link AgentProfile} row with revision
 * and publication metadata.
 * @interface AgentProfileView
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface AgentProfileView {
  id: string;
  name: string;
  description?: string;
  persona: string;
  provider?: string;
  model: string;
  cheapModel?: string;
  fallbackModel?: string;
  tools: string[];
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
  revision: number;
  publishedRevision?: number;
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
}

/**
 * @description Serialised published agent profile version.
 * @summary Immutable snapshot identified by `revision` and `contentHash`.
 * @interface AgentProfileVersionView
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface AgentProfileVersionView {
  id: string;
  agentProfileId: string;
  revision: number;
  contentHash: string;
  snapshot: {
    name: string;
    persona: string;
    provider?: string;
    model: string;
    cheapModel?: string;
    fallbackModel?: string;
    tools: string[];
    memory?: string;
    handoff?: string;
  };
  createdAt: number;
}

/**
 * @description Request body for a single test-bench invocation.
 * @summary `model`/`provider` override the stored profile selection.
 * @interface AgentTestBenchRequest
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface AgentTestBenchRequest {
  input: string;
  model?: string;
  provider?: string;
}

/**
 * @description Result of a test-bench invocation.
 * @summary Reports the resolved provider/model, the streamed output, token
 * usage, and the recorded cost for the call.
 * @interface AgentTestBenchResult
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface AgentTestBenchResult {
  agentProfileId: string;
  provider: string;
  model: string;
  output: string;
  inputTokens: number;
  outputTokens: number;
  totalCost: number;
  currency: string;
}
