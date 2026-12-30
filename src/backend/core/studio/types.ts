/**
 * @description Agent roster view and request types, re-exported from `src/shared/agents`
 * @summary The one definition lives in the shared module; this file keeps the core and
 * server imports that read `studio/types` unchanged.
 * @module harness/core/studio/types
 */
export type {
  AgentApprovalMode,
  AgentModelRoute,
  AgentProfileFillInput,
  AgentProfileSnapshot,
  AgentProfileState,
  AgentProfileVersionView,
  AgentProfileView,
  AgentReplyStyle,
  AgentRuntime,
  AgentTestBenchRequest,
  AgentTestBenchResult,
  AgentToolsMode,
  CreateAgentProfileRequest,
  UpdateAgentProfileRequest,
} from "../../../shared/agents";
