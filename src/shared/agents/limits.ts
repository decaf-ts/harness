/**
 * @module shared/agents/limits
 * @description Field limits and fixed constants of an agent profile.
 * @summary The one table of the limits of each stored field, plus the approval modes,
 * tool modes and reply styles accepted and the text of the conversational reply style.
 */
import type {
  AgentApprovalMode,
  AgentReplyStyle,
  AgentToolsMode,
} from "./types";

/**
 * @description Limits of each text and list field of an agent profile
 * @summary Counted on the trimmed value. `min` is 1 where the field is required.
 * @const AGENT_PROFILE_LIMITS
 * @category Agents
 */
export const AGENT_PROFILE_LIMITS = {
  name: { min: 1, max: 160 },
  role: { max: 80 },
  description: { max: 160 },
  department: { max: 40 },
  persona: { max: 50_000 },
  memory: { max: 20_000 },
  handoff: { max: 20_000 },
  provider: { max: 120 },
  model: { max: 200 },
  reasoningEffort: { max: 64 },
  maxTokens: { min: 1, max: 4096 },
  tools: { max: 500 },
  skills: { max: 200 },
} as const;

/**
 * @description Approval modes accepted on an agent profile
 * @const AGENT_APPROVAL_MODES
 * @category Agents
 */
export const AGENT_APPROVAL_MODES: readonly AgentApprovalMode[] = [
  "agent",
  "edits",
  "auto",
  "full",
];

/**
 * @description Ways of reading the `tools` list of an agent
 * @const AGENT_TOOLS_MODES
 * @category Agents
 */
export const AGENT_TOOLS_MODES: readonly AgentToolsMode[] = [
  "all",
  "except",
  "only",
];

/**
 * @description Reply styles accepted on an agent profile
 * @const AGENT_REPLY_STYLES
 * @category Agents
 */
export const AGENT_REPLY_STYLES: readonly AgentReplyStyle[] = ["conversational"];

/**
 * @description Paragraph added to the system text for the `conversational` reply style
 * @const AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT
 * @category Agents
 */
export const AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT =
  "Reply style: conversational. Talk like a person in a chat. Keep replies short unless the person asks for detail. Use plain text with no headings, bullet lists, tables or bold unless the person asks for them or the content truly needs them; code always goes in a fenced code block. When it helps, end with one brief follow-up question. Match the person's language.";

/**
 * @description Output limit used when an agent sets none
 * @summary The default of the settings of the agents plugin until that row exists.
 * @const AGENT_DEFAULT_MAX_OUTPUT_TOKENS
 * @category Agents
 */
export const AGENT_DEFAULT_MAX_OUTPUT_TOKENS = 1024;
