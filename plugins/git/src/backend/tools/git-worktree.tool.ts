import "reflect-metadata";
import { resolve } from "node:path";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { removalLosses } from "../../shared/contracts.js";
import { GitForbiddenError } from "../../shared/errors.js";
import { insideRoot, pathIdentity } from "../workspace-gate.js";
import type { GitBranchService } from "../services/GitBranchService.js";
import type { GitRepositoryService } from "../services/GitRepositoryService.js";

/** The registered tool name. */
export const GIT_WORKTREE_TOOL = "git_worktree";

interface SandboxPolicy {
  mode: "read-only" | "workspace-write" | "danger-full-access";
  workspaceRoot: string;
  additionalWritableRoots?: ReadonlyArray<string>;
}

interface ToolExecutionContextLike {
  sessionId: string;
  workspaceRoot: string;
  workingDirectory?: string;
  signal?: AbortSignal;
}

async function workspaceIdFor(root: string): Promise<string | undefined> {
  try {
    const registry = Service.get<any>("harness-workspace-registry");
    if (typeof registry?.resolveByPath === "function") {
      const view = await registry.resolveByPath(root).catch(() => undefined);
      if (typeof view?.workspaceId === "string") return view.workspaceId;
    }
    if (typeof registry?.list === "function") {
      const list = (await registry.list()) as Array<{
        workspaceId?: string;
        path?: string;
      }>;
      const found = list.find(
        (item) =>
          typeof item.path === "string" &&
          pathIdentity(item.path) === pathIdentity(root)
      );
      if (typeof found?.workspaceId === "string") return found.workspaceId;
    }
  } catch {
    // Registry unavailable: reported as an unknown workspace below.
  }
  return undefined;
}

function sandboxPolicyFor(
  context: ToolExecutionContextLike
): SandboxPolicy | undefined {
  try {
    const service = Service.get<any>("harness-sandbox-policy");
    if (
      service &&
      typeof service.isConfigured === "function" &&
      service.isConfigured() &&
      typeof service.resolve === "function"
    ) {
      try {
        return service.resolve({
          sessionId: context.sessionId,
          workspaceRoot: context.workspaceRoot,
        }) as SandboxPolicy;
      } catch {
        // A policy that cannot be resolved never allows a write.
        return {
          mode: "read-only",
          workspaceRoot: context.workspaceRoot,
        } as SandboxPolicy;
      }
    }
  } catch {
    // No configured sandbox: the tool keeps its workspace-confinement checks.
  }
  return undefined;
}

function assertWriteAllowed(
  policy: SandboxPolicy | undefined,
  target: string,
  subject: string
): void {
  if (!policy || policy.mode === "danger-full-access") return;
  if (policy.mode === "read-only") {
    throw new GitForbiddenError(
      `[sandbox: file access denied under read-only mode] ${subject} is not writable in read-only mode`
    );
  }
  const roots = [
    policy.workspaceRoot,
    ...(policy.additionalWritableRoots ?? []),
  ];
  if (!roots.some((root) => insideRoot(resolve(root), resolve(target)))) {
    throw new GitForbiddenError(
      `[sandbox: file access denied under workspace-write mode] ${subject} resolves outside the writable workspace`
    );
  }
}

function output(value: unknown): { content: string } {
  return { content: JSON.stringify(value) };
}

/**
 * @description Opt-in model tool `git_worktree`
 * @summary Lets the agent create, list and remove managed worktrees of the
 * calling session's repository. Registered only while the `agentTool` setting
 * is on. Creating registers the worktree as a workspace; removing unregisters
 * it. Create and remove follow the `fs_write` sandbox rule, and approval is
 * required for every call.
 * @class GitWorktreeTool
 */
export class GitWorktreeTool {
  readonly name = GIT_WORKTREE_TOOL;

  readonly description = [
    "Manage isolated git worktrees of the current session's repository.",
    "create makes a new worktree under the harness-managed worktrees home on a new wt/<name> branch and registers it as a workspace;",
    "the returned path is ready for a new session (or for direct use when the sandbox permits).",
    "list shows every worktree; remove deletes a managed worktree (it is refused while something would be lost that acceptLosses does not name).",
  ].join(" ");

  readonly parameters = {
    type: "object",
    additionalProperties: false,
    properties: {
      action: {
        type: "string",
        enum: ["create", "list", "remove"],
        description: "The worktree operation to perform.",
      },
      name: {
        type: "string",
        description:
          "create: worktree name (sanitized to [a-z0-9._-]); omit for an auto-generated one.",
      },
      baseRef: {
        type: "string",
        description:
          "create: base revision (branch or rev); omit for the checkout's current HEAD. 'origin/HEAD' falls back to HEAD when no remote exists.",
      },
      worktreePath: {
        type: "string",
        description:
          "remove: absolute worktree path, exactly as reported by list/create.",
      },
      acceptLosses: {
        type: "array",
        items: { type: "string", enum: ["uncommitted-files", "own-commits"] },
        description: "remove: the losses the user accepted, as `losses` of a refused removal named them.",
      },
      deleteBranch: {
        type: "boolean",
        description: "remove: also delete the wt/<name> branch after removal.",
      },
    },
    required: ["action"],
  };

  /** Worktree changes always need approval. */
  readonly requiresApproval = true;

  /**
   * @description Tool definition registered with the harness tool registry
   * @return {object} the definition.
   * @method
   */
  definition(): {
    name: string;
    description: string;
    parameters: Record<string, any>;
    requiresApproval: boolean;
  } {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters as Record<string, any>,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Run one worktree action
   * @param {Record<string, any>} args - `action`, `name`, `baseRef`, `worktreePath`, `acceptLosses`, `deleteBranch`.
   * @param {ToolExecutionContextLike} context - the session and workspace context.
   * @param {...MaybeContextualArg<any>} ctxArgs - trailing decaf contextual arguments.
   * @return {Promise<{ content: string }>} JSON result for the model.
   * @method
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContextLike,
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<{ content: string }> {
    void ctxArgs;
    const action = args?.action;
    const workspaceId = await workspaceIdFor(context.workspaceRoot);
    if (workspaceId === undefined) {
      return output({
        ok: false,
        code: "workspace-unknown",
        message: "git_worktree needs a calling session in a registered workspace",
      });
    }
    const branches = Service.get<GitBranchService>("harness-git-branch");
    const repository = Service.get<GitRepositoryService>(
      "harness-git-repository"
    );
    switch (action) {
      case "list": {
        try {
          const view = await repository.worktrees(workspaceId, {});
          return output({
            ok: true,
            root: view.root,
            worktrees: view.worktrees,
          });
        } catch {
          return output({
            ok: false,
            code: "workspace-unknown",
            message: "not a git workspace",
          });
        }
      }
      case "create": {
        const rawName =
          typeof args?.name === "string" && args.name.trim() !== ""
            ? args.name
            : `agent-${Date.now().toString(36)}`;
        const baseRef =
          typeof args?.baseRef === "string" && args.baseRef.trim() !== ""
            ? args.baseRef
            : undefined;
        const target = await branches.worktreeTarget(workspaceId, rawName);
        if (target === null) {
          return output({
            ok: false,
            code: "invalid-worktree-name",
            message: `invalid worktree name: ${JSON.stringify(rawName)}`,
          });
        }
        assertWriteAllowed(
          sandboxPolicyFor(context),
          target.path,
          `worktree "${target.name}"`
        );
        const result = await branches.addWorktree(
          workspaceId,
          rawName,
          baseRef
        );
        if (!result.ok) {
          return output({
            ok: false,
            code: result.error.code,
            message: result.error.message,
          });
        }
        let workspace = "";
        try {
          const registry = Service.get<any>("harness-workspace-registry");
          if (typeof registry?.create === "function") {
            const created = await registry.create({
              path: result.path,
              title: `wt: ${result.name}`,
            });
            workspace =
              created?.workspace?.workspaceId ??
              created?.workspaceId ??
              "";
          }
        } catch {
          workspace = "";
        }
        return output({
          ok: true,
          path: result.path,
          branch: result.branch,
          name: result.name,
          workspaceId: workspace,
          note: "The current session stays in its original checkout; open a new session on the registered workspace to work inside the worktree.",
        });
      }
      case "remove": {
        if (
          typeof args?.worktreePath !== "string" ||
          args.worktreePath === ""
        ) {
          return output({
            ok: false,
            code: "invalid-worktree-name",
            message: "remove requires worktreePath",
          });
        }
        assertWriteAllowed(
          sandboxPolicyFor(context),
          args.worktreePath,
          `worktree "${args.worktreePath}"`
        );
        const result = await branches.removeWorktree(
          workspaceId,
          args.worktreePath,
          {
            acceptLosses: removalLosses(args?.acceptLosses),
            deleteBranch: args?.deleteBranch === true,
          }
        );
        if (!result.ok) {
          return output({
            ok: false,
            code: result.error.code,
            message: result.error.message,
            ...(result.error.losses ? { losses: result.error.losses } : {}),
          });
        }
        try {
          const registry = Service.get<any>("harness-workspace-registry");
          if (typeof registry?.list === "function") {
            const list = (await registry.list()) as Array<{
              workspaceId?: string;
              id?: string;
              path?: string;
            }>;
            const linked = list.find(
              (item) =>
                typeof item.path === "string" &&
                pathIdentity(item.path) === pathIdentity(args.worktreePath)
            );
            if (linked && typeof registry.delete === "function") {
              await registry.delete(linked.workspaceId ?? linked.id);
            }
          }
        } catch {
          // Workspace unlink is best-effort after the worktree is gone.
        }
        return output({
          ok: true,
          removed: args.worktreePath,
          ...(result.warning ? { warning: result.warning } : {}),
        });
      }
      default:
        return output({
          ok: false,
          code: "internal",
          message: "action must be one of 'create', 'list', 'remove'",
        });
    }
  }
}
