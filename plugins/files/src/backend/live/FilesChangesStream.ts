import { Service } from "@decaf-ts/core";
import { LiveStream, requiredText, type LiveLink } from "@decaf-ts/harness-plugin-sdk/backend";
import {
  FileWatchService,
  normalizeWatchDirs,
  validateWatchDirs,
} from "../services/FileWatchService";
import { resolveRegisteredWorkspaceRoot } from "../workspace-root";

/** One coalesced change frame of a set of watched folders. */
export interface FilesChangePayload {
  readonly dirs: string[];
}

/**
 * @description The folder changes of one workspace files panel (`files.changes`)
 * @summary The same coalesced `{ dirs }` frames as `GET /workspaces/:id/files/changes`. The page
 * reads the changed folders again when the stream opens; a refusal keeps the route's error.
 * @class FilesChangesStream
 * @category Plugins
 * @memberOf module:harness-files
 */
export class FilesChangesStream extends LiveStream<
  { workspaceId: string; dirs: string[] },
  FilesChangePayload
> {
  readonly name = "files.changes";
  override readonly description = "Live changes to the folders shown in the files panel.";

  async params(raw: unknown): Promise<{ workspaceId: string; dirs: string[] }> {
    const workspaceId = requiredText(raw, "workspaceId");
    const dirs = normalizeWatchDirs((raw as { dirs?: unknown } | undefined)?.dirs);
    await resolveRegisteredWorkspaceRoot(workspaceId);
    await validateWatchDirs(workspaceId, dirs);
    return { workspaceId, dirs };
  }

  async connect(
    { workspaceId, dirs }: { workspaceId: string; dirs: string[] },
    link: LiveLink<FilesChangePayload>,
    ...args: unknown[]
  ): Promise<() => void> {
    const watch = Service.get<FileWatchService>("harness-files-watch");
    const stream = await watch.openChanges(workspaceId, dirs, ...(args as any[]));
    const off = stream.onDirsChanged((changed) => {
      link.send({ dirs: [...changed] }, { event: "change" });
    });
    return () => {
      off();
      stream.close();
    };
  }
}
