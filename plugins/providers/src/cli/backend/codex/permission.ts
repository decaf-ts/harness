import type { CliRequest } from "../CliDriver";
import { isInsideFolder, type WorkspaceGitFolder } from "../git-folder";
import type { CliPermission } from "../permission";

/** Name of the permission profile of Accept edits: the workspace in the sandbox, everything else asks. */
export const CODEX_HARNESS_PROFILE = "harness";

/**
 * Name of the permission profile of Auto-approve: the profile of Accept edits, with the network,
 * the workspace git folder (its hooks read only) and without asking.
 */
export const CODEX_HARNESS_AUTO_PROFILE = "harness-auto";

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
 * The sandbox and approval policy of one mode of the chat (the owner's table of 2026-12-29).
 * @summary Both `edits` and `auto` stay in the sandbox with the permission profiles defined by
 * {@link codexPermissionProfile}: `edits` uses `harness` and `auto` uses `harness-auto`, both with
 * `on-request`, so what the sandbox allows runs without a question and what must leave it asks the
 * harness. Neither mode is ever `danger-full-access` nor `never`.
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
      return { permissions: CODEX_HARNESS_PROFILE, approvalPolicy: "on-request" };
    case "auto":
      return { permissions: CODEX_HARNESS_AUTO_PROFILE, approvalPolicy: "on-request" };
    case "read-only":
    case "ask":
      return { sandbox: "read-only", approvalPolicy: "untrusted" };
    default:
      return { sandbox: "read-only", approvalPolicy: "never" };
  }
}

/**
 * @description What the program may do by itself for one request
 * @summary Decided by the mode of the chat and the owner's table of 2026-12-29: `read-only` and
 * `ask` run in the `read-only` sandbox and ask the harness about everything; `edits` selects the
 * permission profile `harness` and `auto` the profile `harness-auto`, both with `on-request`; `full`
 * runs without a sandbox and asks the harness, which allows without a question. A request without a
 * permission or without a gate runs read only and never asks.
 * @param {CliRequest} request - the message to answer.
 * @return {CodexThreadAccess} the sandbox or profile and the approval policy of its thread.
 * @function codexThreadAccess
 * @category Providers
 */
export function codexThreadAccess(request: CliRequest): CodexThreadAccess {
  return codexAccessForMode(codexRequestMode(request));
}

/**
 * @description The configuration overrides that define the `harness` and `harness-auto` profiles
 * @summary Both extend `:workspace` and give each folder of `protectedFolders` only `read`; they
 * stay in the sandbox. Both keep the hooks folder of the workspace read only (`core.hooksPath`
 * included), so a hook written there cannot run later outside the sandbox. `harness-auto` also
 * enables the network, opens the git folder of the workspace for writing when `git` says it is a
 * plain checkout inside the workspace, and keeps the git `config` and `config.worktree` files read
 * only so `core.hooksPath` cannot be redirected to a writable folder. A worktree keeps its git
 * folder closed, so its commit keeps asking. The configuration is passed with the thread, never
 * written to `config.toml`.
 * @param {readonly string[]} [folders] - real paths no write of the program may reach.
 * @param {WorkspaceGitFolder} [git] - the git folders of the workspace, when it is a repository.
 * @return {Record<string, unknown>} the `permissions` table with both profiles.
 * @function codexPermissionProfile
 * @category Providers
 */
export function codexPermissionProfile(
  folders: readonly string[] = [],
  git?: WorkspaceGitFolder
): Record<string, unknown> {
  const protectedFolders: string[] = [];
  const read: Record<string, "read"> = {};
  for (const folder of folders) {
    if (typeof folder === "string" && folder.length > 0) {
      read[folder] = "read";
      protectedFolders.push(folder);
    }
  }
  const harnessFiles: Record<string, "read"> = { ...read };
  // A hook written in the hooks folder runs later outside the sandbox, in either mode, also when
  // core.hooksPath points to a folder inside the workspace.
  if (git) harnessFiles[git.hooks] = "read";
  const autoFiles: Record<string, "read" | "write"> = { ...harnessFiles };
  const gitInside =
    git !== undefined &&
    git.inside &&
    !protectedFolders.some(
      (folder) => isInsideFolder(folder, git.dir) || isInsideFolder(git.dir, folder)
    );
  if (git && gitInside) {
    autoFiles[git.dir] = "write";
    // Redirection of core.hooksPath through the git configuration would bypass the read-only
    // hooks folder: the configuration files stay read only.
    autoFiles[git.config] = "read";
    autoFiles[git.configWorktree] = "read";
  }
  return {
    permissions: {
      [CODEX_HARNESS_PROFILE]: {
        extends: ":workspace",
        filesystem: harnessFiles,
      },
      [CODEX_HARNESS_AUTO_PROFILE]: {
        extends: ":workspace",
        filesystem: autoFiles,
        network: { enabled: true },
      },
    },
  };
}

/**
 * @description The access overrides of a turn that replaces the mode of its thread
 * @summary Used when the mode of the chat gets narrower while a message is answered and the turn
 * goes on in the same thread: the turn carries the sandbox policy or profile of its new mode. A
 * thread started with the profiles keeps them and the turn picks `harness` for `edits` or
 * `harness-auto` for `auto` (Auto-approve narrowed to Accept edits included); one started without
 * them takes the workspace-write sandbox, because the profile table belongs to the thread
 * configuration.
 * @param {CliPermission} mode - the new mode.
 * @param {boolean} hasProfile - whether the thread was started with the harness profiles.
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
        ...(hasProfile && access.permissions
          ? { permissions: access.permissions }
          : {
              sandboxPolicy: {
                type: "workspaceWrite",
                writableRoots: [],
                networkAccess: access.permissions === CODEX_HARNESS_AUTO_PROFILE,
                excludeTmpdirEnvVar: false,
                excludeSlashTmp: false,
              },
            }),
      };
  }
}
