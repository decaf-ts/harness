import type { CliRequest } from "../CliDriver";
import type { CliPermission } from "../permission";

/** Name of the permission profile the harness defines for Codex. */
export const CODEX_HARNESS_PROFILE = "harness";

/** Approval policy of a Codex thread or turn. */
export type CodexApprovalPolicy = "untrusted" | "on-request" | "never";

/** How a thread of Codex is started: its sandbox or permission profile, and its approval policy. */
export interface CodexThreadAccess {
  /** Sandbox mode of the thread; absent when a permission profile selects it. */
  sandbox?: "read-only" | "danger-full-access";
  /** Named permission profile of the thread; absent when the sandbox mode selects it. */
  permissions?: string;
  /** Policy of the approvals of the program. */
  approvalPolicy: CodexApprovalPolicy;
}

/**
 * The mode of the chat a request runs under: absent permission or gate is read only and never asks.
 * @param {Pick<CliRequest, "permission" | "gate">} request - the message.
 * @return {CliPermission | undefined} the mode, `undefined` when no gate decides it.
 * @function codexRequestMode
 * @category Providers
 */
export function codexRequestMode(
  request: Pick<CliRequest, "permission" | "gate">
): CliPermission | undefined {
  return request.permission && request.gate ? request.permission : undefined;
}

/**
 * The sandbox and approval policy of one mode of the chat (the table of S4).
 * @param {CliPermission | undefined} mode - what the mode lets the CLI do by itself.
 * @return {CodexThreadAccess} the sandbox or permission profile and approval policy.
 * @function codexAccessForMode
 * @category Providers
 */
export function codexAccessForMode(mode: CliPermission | undefined): CodexThreadAccess {
  switch (mode) {
    case "full":
      return { sandbox: "danger-full-access", approvalPolicy: "untrusted" };
    case "edits":
      return { permissions: CODEX_HARNESS_PROFILE, approvalPolicy: "untrusted" };
    case "auto":
      return { permissions: CODEX_HARNESS_PROFILE, approvalPolicy: "on-request" };
    case "read-only":
    case "ask":
      return { sandbox: "read-only", approvalPolicy: "untrusted" };
    default:
      return { sandbox: "read-only", approvalPolicy: "never" };
  }
}

/**
 * @description What the program may do by itself for one request
 * @summary Decided by the mode of the chat and the table of S4: `read-only` and `ask` run in the
 * `read-only` sandbox and ask the harness about everything; `edits` and `auto` select the permission
 * profile `harness` (`untrusted` and `on-request`); `full` runs without a sandbox and asks the
 * harness, which allows without a question. A request without a permission or without a gate runs
 * read only and never asks.
 * @param {CliRequest} request - the message to answer.
 * @return {CodexThreadAccess} the sandbox or profile and the approval policy of its thread.
 * @function codexThreadAccess
 * @category Providers
 */
export function codexThreadAccess(request: CliRequest): CodexThreadAccess {
  return codexAccessForMode(codexRequestMode(request));
}

/**
 * @description The configuration overrides that define the `harness` permission profile
 * @summary Extends `:workspace` and gives each folder of `protectedFolders` only `read`; the
 * configuration is passed with the thread, never written to `config.toml`.
 * @param {readonly string[]} [folders] - real paths no write of the program may reach.
 * @return {Record<string, unknown>} the `permissions` table of the profile.
 * @function codexPermissionProfile
 * @category Providers
 */
export function codexPermissionProfile(
  folders: readonly string[] = []
): Record<string, unknown> {
  const filesystem: Record<string, "read"> = {};
  for (const folder of folders) {
    if (typeof folder === "string" && folder.length > 0) filesystem[folder] = "read";
  }
  return {
    permissions: {
      [CODEX_HARNESS_PROFILE]: {
        extends: ":workspace",
        filesystem,
      },
    },
  };
}

/**
 * @description The access overrides of a turn that replaces the mode of its thread
 * @summary Used when the mode of the chat gets narrower while a message is answered and the turn
 * goes on in the same thread: the turn carries the sandbox policy or profile of its new mode. A
 * thread started with the `harness` profile keeps it for `edits` and `auto`; one started without it
 * takes the workspace-write sandbox, because the profile table belongs to the thread configuration.
 * @param {CliPermission} mode - the new mode.
 * @param {boolean} hasProfile - whether the thread was started with the `harness` profile.
 * @return {Record<string, unknown>} `approvalPolicy` and `sandboxPolicy` or `permissions`.
 * @function codexTurnModeOverrides
 * @category Providers
 */
export function codexTurnModeOverrides(
  mode: CliPermission,
  hasProfile: boolean
): Record<string, unknown> {
  const access = codexAccessForMode(mode);
  switch (mode) {
    case "read-only":
    case "ask":
      return {
        approvalPolicy: access.approvalPolicy,
        sandboxPolicy: { type: "readOnly", networkAccess: false },
      };
    case "full":
      return {
        approvalPolicy: access.approvalPolicy,
        sandboxPolicy: { type: "dangerFullAccess" },
      };
    case "edits":
    case "auto":
      return {
        approvalPolicy: access.approvalPolicy,
        ...(hasProfile
          ? { permissions: CODEX_HARNESS_PROFILE }
          : {
              sandboxPolicy: {
                type: "workspaceWrite",
                writableRoots: [],
                networkAccess: false,
                excludeTmpdirEnvVar: false,
                excludeSlashTmp: false,
              },
            }),
      };
  }
}
