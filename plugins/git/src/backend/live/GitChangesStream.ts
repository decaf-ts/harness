import { Service } from "@decaf-ts/core";
import { LiveStream, requiredText, type LiveLink } from "@decaf-ts/harness-plugin-sdk/backend";
import type { GitChangePayload } from "../../shared/contracts.js";
import { GitBranchService } from "../services/GitBranchService.js";
import { resolveWorkspaceRoot } from "../workspace-gate.js";

/**
 * @description The git changes of one workspace (`git.changes`)
 * @summary The same change frames as `GET /workspaces/:id/git/events`. The page reads its git state
 * again when the stream opens; the poll loop of the workspace is shared by every reader.
 * @class GitChangesStream
 * @category Plugins
 * @memberOf module:harness-git
 */
export class GitChangesStream extends LiveStream<{ workspaceId: string }, GitChangePayload> {
  readonly name = "git.changes";
  override readonly description = "Live changes to a workspace's git status, branch and worktrees.";

  async params(raw: unknown): Promise<{ workspaceId: string }> {
    const workspaceId = requiredText(raw, "workspaceId");
    await resolveWorkspaceRoot(workspaceId);
    return { workspaceId };
  }

  connect({ workspaceId }: { workspaceId: string }, link: LiveLink<GitChangePayload>): () => void {
    const service = Service.get<GitBranchService>("harness-git-branch");
    return service.watchEvents(workspaceId, (payload) => {
      link.send(payload, { event: "change" });
    });
  }
}
