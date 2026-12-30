import type { CliToolCall } from "../CliDriver";
import type { CodexServerAnswer } from "./server";

/** `accept` or `decline` for a command or a patch; `cancel` when the answer was stopped. */
export type CodexDecision = "accept" | "decline" | "cancel";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/**
 * @description The gate call of a request to run a command
 * @summary A network request of the sandbox asks as a tool named by its host, not as a command;
 * input to a running command (`writeStdin`) is asked as a tool too, because it does not start it
 * again without isolation; any other command reaches the gate as a command. The command text is
 * the input of the call, never part of its name.
 * @param {Record<string, unknown>} params - the params of `item/commandExecution/requestApproval`.
 * @param {AbortSignal} [signal] - aborts when the turn stops waiting.
 * @param {boolean} [withoutIsolation] - whether approving runs the command without isolation;
 * `false` keeps that claim out of the question.
 * @return {CliToolCall} the call.
 * @function commandApprovalCall
 * @category Providers
 */
export function commandApprovalCall(
  params: Record<string, unknown>,
  signal?: AbortSignal,
  withoutIsolation?: boolean
): CliToolCall {
  const itemId = text(params["itemId"]) ?? text(params["approvalId"]) ?? "approval";
  const command = typeof params["command"] === "string" ? params["command"] : "";
  const network = record(params["networkApprovalContext"]);
  const host = text(network["host"]);
  if (host) {
    return {
      id: itemId,
      name: host.slice(0, 200),
      input: { command },
      ...(signal ? { signal } : {}),
    };
  }
  // Input to a running command does not start it again without isolation.
  if (text(params["kind"]) === "writeStdin") {
    return {
      id: itemId,
      name: "shell",
      input: { command },
      ...(signal ? { signal } : {}),
    };
  }
  return {
    id: itemId,
    name: "shell",
    input: {
      command,
      ...(typeof params["cwd"] === "string" ? { cwd: params["cwd"] } : {}),
    },
    access: "command",
    ...(withoutIsolation === undefined ? {} : { withoutIsolation }),
    ...(signal ? { signal } : {}),
  };
}

/**
 * @description Every path a patch changes: each `path` and each `move_path` of it
 * @summary One file of a `fileChange` item can be moved; the target of the move is part of the
 * write and is judged with it.
 * @param {Record<string, unknown>} item - the `fileChange` item of the program.
 * @return {string[]} the paths, in item order.
 * @function patchPaths
 * @category Providers
 */
export function patchPaths(item: Record<string, unknown>): string[] {
  const changes = Array.isArray(item["changes"]) ? item["changes"] : [];
  const paths: string[] = [];
  for (const raw of changes) {
    const change = record(raw);
    const path = text(change["path"]);
    if (path) paths.push(path);
    const kind = record(change["kind"]);
    if (kind["type"] === "update") {
      const move = text(kind["move_path"]);
      if (move) paths.push(move);
    }
  }
  return paths;
}

/**
 * @description The gate call of a request to apply a patch
 * @summary The gate decides the whole patch under the mode of the conversation, with every path
 * of its item, moves included.
 * @param {string} itemId - id of the `fileChange` item.
 * @param {Record<string, unknown>} item - the item the program asked about.
 * @param {AbortSignal} [signal] - aborts when the turn stops waiting.
 * @return {CliToolCall} the call.
 * @function patchApprovalCall
 * @category Providers
 */
export function patchApprovalCall(
  itemId: string,
  item: Record<string, unknown>,
  signal?: AbortSignal
): CliToolCall {
  return {
    id: itemId,
    name: "Write",
    input: { changes: item["changes"] ?? [] },
    access: "write",
    paths: patchPaths(item),
    byMode: true,
    ...(signal ? { signal } : {}),
  };
}

/**
 * @description The gate call of an MCP tool approval request
 * @summary An MCP elicitation that carries the MCP tool approval template in its `_meta` is an
 * approval of an MCP tool: it reaches the gate as a tool named `<server>.<tool>`. Any other form
 * of an MCP server is not an approval and is cancelled by the driver.
 * @param {Record<string, unknown>} params - the params of `mcpServer/elicitation/request`.
 * @param {AbortSignal} [signal] - aborts when the turn stops waiting.
 * @return {CliToolCall | undefined} the call, or `undefined` when the request is not an approval.
 * @function mcpApprovalCall
 * @category Providers
 */
export function mcpApprovalCall(
  params: Record<string, unknown>,
  signal?: AbortSignal
): CliToolCall | undefined {
  const meta = params["_meta"];
  if (meta === undefined || meta === null) return undefined;
  let raw: string;
  try {
    raw = typeof meta === "string" ? meta : JSON.stringify(meta);
  } catch {
    return undefined;
  }
  if (!raw.includes("mcp_tool_call_approval")) return undefined;
  const server = text(params["serverName"]) ?? "mcp";
  const schema = record(params["requestedSchema"]);
  const tool =
    text(schema["tool"]) ??
    text(schema["tool_name"]) ??
    text(schema["toolName"]) ??
    text(schema["name"]) ??
    "tool";
  const id = text(params["itemId"]) ?? text(params["turnId"]) ?? "mcp-approval";
  return {
    id,
    name: `${server.slice(0, 120)}.${tool.slice(0, 120)}`,
    input: params,
    ...(signal ? { signal } : {}),
  };
}

/**
 * @description The answer to give Codex for a gate verdict
 * @param {boolean} allowed - whether the gate allowed the call.
 * @param {boolean} stopped - whether the turn stopped waiting for the answer.
 * @return {CodexDecision} `accept`, `decline` or `cancel`; never a lasting one.
 * @function codexDecision
 * @category Providers
 */
export function codexDecision(allowed: boolean, stopped: boolean): CodexDecision {
  if (stopped) return "cancel";
  return allowed ? "accept" : "decline";
}

/**
 * @description The answer to give Codex for an MCP tool approval request
 * @param {boolean} allowed - whether the gate allowed the tool.
 * @param {boolean} stopped - whether the turn stopped waiting for the answer.
 * @return {CodexServerAnswer} an elicitation answer: `accept`, `decline` or `cancel`.
 * @function codexElicitationAnswer
 * @category Providers
 */
export function codexElicitationAnswer(
  allowed: boolean,
  stopped: boolean
): CodexServerAnswer {
  return {
    result: {
      action: codexDecision(allowed, stopped),
      content: null,
      _meta: null,
    },
  };
}

/**
 * @description The answer of the legacy approval requests: Codex is told the request was denied
 * @param {string} reason - why, as Codex reads it.
 * @return {CodexServerAnswer} the response of `execCommandApproval` and `applyPatchApproval`.
 * @function legacyDenied
 * @category Providers
 */
export function legacyDenied(reason = "The harness declined the request"): CodexServerAnswer {
  return { result: { decision: { denied: { rejection: reason } } } };
}
