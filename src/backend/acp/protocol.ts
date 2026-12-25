import "reflect-metadata";
import { JsonRpcError, SDK_RPC_ERRORS } from "../sdk/protocol";

/**
 * Supported Agent Client Protocol (ACP) version.
 */
export const ACP_PROTOCOL_VERSION = 1;
/**
 * Agent name advertised in ACP initialize responses.
 */
export const ACP_SERVER_NAME = "decaf-harness-acp";
/**
 * Agent version advertised in ACP initialize responses.
 */
export const ACP_SERVER_VERSION = "0.1.0";

/**
 * JSON-RPC error codes used by the ACP surface.
 */
export const ACP_RPC_ERRORS = {
  parseError: SDK_RPC_ERRORS.parseError,
  invalidRequest: SDK_RPC_ERRORS.invalidRequest,
  methodNotFound: SDK_RPC_ERRORS.methodNotFound,
  invalidParams: -32602,
  internalError: SDK_RPC_ERRORS.internalError,
} as const;

/**
 * Reason an ACP prompt turn stopped.
 */
export type AcpStopReason =
  | "end_turn"
  | "max_tokens"
  | "max_turn_requests"
  | "refusal"
  | "cancelled";

/**
 * One content block in an ACP prompt.
 */
export interface AcpContentBlock {
  type: string;
  text?: string;
  [key: string]: unknown;
}

/**
 * Identity reported by an ACP client.
 */
export interface AcpClientInfo {
  name?: string;
  version?: string;
}

/**
 * Parameters for the ACP `initialize` request.
 */
export interface AcpInitializeParams {
  protocolVersion?: number;
  clientCapabilities?: Record<string, unknown>;
  clientInfo?: AcpClientInfo;
  provider?: string;
  model?: string;
}

/**
 * Agent identity returned by the ACP `initialize` request.
 */
export interface AcpAgentInfo {
  name: string;
  version: string;
}

/**
 * Capability flags advertised by the ACP agent.
 */
export interface AcpAgentCapabilities {
  mcpCapabilities?: {
    http?: boolean;
    sse?: boolean;
    stdio?: boolean;
  };
  promptCapabilities?: {
    image?: boolean;
    audio?: boolean;
    embeddedContext?: boolean;
  };
  sessionCapabilities?: Record<string, unknown>;
}

/**
 * Result of the ACP `initialize` request.
 */
export interface AcpInitializeResult {
  protocolVersion: number;
  agentInfo: AcpAgentInfo;
  agentCapabilities: AcpAgentCapabilities;
  authMethods: Array<Record<string, unknown>>;
}

/**
 * Parameters for the ACP `session/new` request.
 */
export interface AcpNewSessionParams {
  cwd?: string;
  mcpServers?: unknown[];
}

/**
 * Result of the ACP `session/new` request.
 */
export interface AcpNewSessionResult {
  sessionId: string;
  configOptions?: unknown[];
}

/**
 * Parameters for the ACP `session/prompt` request.
 */
export interface AcpPromptParams {
  sessionId: string;
  prompt?: AcpContentBlock[];
}

/**
 * Result of the ACP `session/prompt` request.
 */
export interface AcpPromptResult {
  stopReason: AcpStopReason;
}

/**
 * Parameters for the ACP `session/cancel` request.
 */
export interface AcpCancelParams {
  sessionId: string;
}

/**
 * Parameters for the ACP `session/close` request.
 */
export interface AcpCloseSessionParams {
  sessionId: string;
}

/**
 * One update emitted during an ACP session.
 */
export interface AcpSessionUpdate {
  sessionUpdate: string;
  [key: string]: unknown;
}

/**
 * Notification carrying one ACP session update.
 */
export interface AcpSessionUpdateNotification {
  sessionId: string;
  update: AcpSessionUpdate;
}

/**
 * Base ACP JSON-RPC protocol error.
 */
export class AcpProtocolError extends JsonRpcError {
  constructor(
    message: string,
    jsonRpcCode: number = ACP_RPC_ERRORS.internalError,
    data?: unknown
  ) {
    super(message, jsonRpcCode, data);
  }
}

/**
 * ACP error for invalid request parameters.
 */
export class AcpInvalidParamsError extends AcpProtocolError {
  constructor(message: string, data?: unknown) {
    super(message, ACP_RPC_ERRORS.invalidParams, data);
  }
}

/**
 * ACP error for a malformed request.
 */
export class AcpInvalidRequestError extends AcpProtocolError {
  constructor(message: string, data?: unknown) {
    super(message, ACP_RPC_ERRORS.invalidRequest, data);
  }
}

/**
 * Negotiate the ACP protocol version for a client request.
 */
export function negotiateAcpProtocolVersion(requested?: number): number {
  if (requested === undefined) return ACP_PROTOCOL_VERSION;
  if (!Number.isSafeInteger(requested) || requested < 0) {
    throw new AcpInvalidParamsError(
      `Invalid ACP protocol version "${String(requested)}"; expected a non-negative integer`
    );
  }
  return ACP_PROTOCOL_VERSION;
}

/**
 * Whether a requested ACP protocol version is compatible.
 */
export function isAcpProtocolVersionCompatible(requested?: number): boolean {
  try {
    negotiateAcpProtocolVersion(requested);
    return true;
  } catch {
    return false;
  }
}

/**
 * Concatenate the text blocks of an ACP prompt.
 */
export function promptText(blocks: AcpContentBlock[] | undefined): string {
  if (!Array.isArray(blocks)) return "";
  return blocks
    .filter(
      (block): block is AcpContentBlock & { text: string } =>
        !!block &&
        typeof block === "object" &&
        block.type === "text" &&
        typeof block.text === "string"
    )
    .map((block) => block.text)
    .join("");
}

/**
 * Map an LLM finish reason to an ACP stop reason.
 */
export function toAcpStopReason(
  finishReason: string,
  cancelled: boolean
): AcpStopReason {
  if (cancelled || finishReason === "aborted") return "cancelled";
  switch (finishReason) {
    case "max-tokens":
      return "max_tokens";
    case "max-steps":
      return "max_turn_requests";
    case "content-filter":
      return "refusal";
    default:
      return "end_turn";
  }
}

/**
 * Parse JSON tool arguments when given a string, otherwise pass through.
 */
export function parseToolArguments(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
