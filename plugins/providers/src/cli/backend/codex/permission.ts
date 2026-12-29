import type { CliRequest } from "../CliDriver";

/** How a thread of Codex is started: its sandbox and its approval policy. */
export interface CodexThreadAccess {
  /** Sandbox mode of the thread; absent when a permission profile selects it. */
  sandbox?: "read-only" | "danger-full-access";
  /** Policy of the approvals of the program. */
  approvalPolicy: "untrusted" | "on-request" | "never";
}

/**
 * @description What the program may do by itself for one request
 * @summary Everything a message is answered with is read only until the approvals slice maps the
 * modes of the chat to the table of Codex: it runs in the `read-only` sandbox and never asks the
 * harness for an approval. Requests without a permission or without a gate are always read only.
 * @param {CliRequest} request - the message to answer.
 * @return {CodexThreadAccess} the sandbox and the approval policy of its thread.
 * @function codexThreadAccess
 * @category Providers
 */
export function codexThreadAccess(request: CliRequest): CodexThreadAccess {
  void request;
  return { sandbox: "read-only", approvalPolicy: "never" };
}
