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
 * any other command reaches the gate as a command. The command text is the input of the call,
 * never part of its name.
 * @param {Record<string, unknown>} params - the params of `item/commandExecution/requestApproval`.
 * @param {AbortSignal} [signal] - aborts when the turn stops waiting.
 * @return {CliToolCall} the call.
 * @function commandApprovalCall
 * @category Providers
 */
export function commandApprovalCall(
  params: Record<string, unknown>,
  signal?: AbortSignal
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
  return {
    id: itemId,
    name: "shell",
    input: {
      command,
      ...(typeof params["cwd"] === "string" ? { cwd: params["cwd"] } : {}),
    },
    access: "command",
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
 * @description The answer of the legacy approval requests: Codex is told the request was denied
 * @param {string} reason - why, as Codex reads it.
 * @return {CodexServerAnswer} the response of `execCommandApproval` and `applyPatchApproval`.
 * @function legacyDenied
 * @category Providers
 */
export function legacyDenied(reason = "The harness declined the request"): CodexServerAnswer {
  return { result: { decision: { denied: { rejection: reason } } } };
}
