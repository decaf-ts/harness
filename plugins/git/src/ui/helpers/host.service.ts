/**
 * @module harness-git/ui/helpers/host.service
 * @description Host of the git screens in the harness application.
 * @summary No component imports it: they ask for {@link GIT_HOST}, so that another application can
 * draw them with a host of its own.
 */
import { DestroyRef, Injectable, inject } from "@angular/core";
import { WORKSPACE_FILES_TABS } from "@decaf-ts/harness-files/ui/shell";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessUiApi,
  WorkspaceService,
  isPluginActive,
  registerNewSessionTarget,
  requestRightPanelEntry,
} from "@harness/ui";
import { firstValueFrom } from "rxjs";
import { GIT_DIFF_ID } from "../panels";
import { GitClient } from "../transport/git.client";
import type { GitDiffRef, IGitHost } from "../transport/git-host";
import { autoIsolationTarget } from "./auto-isolation";
import { diffTabOf } from "./diff-target";

/**
 * @description The host of the git screens, with the actions that need the workspaces
 * @summary Built when the plugin is turned on, in its injector. A new session asks it first, so that
 * `autoIsolate` can open it in a fresh worktree, also before any git screen is loaded.
 * @class DcfHarnessGitHostService
 */
@Injectable()
export class DcfHarnessGitHostService implements IGitHost {
  private readonly api = inject(HarnessUiApi);
  private readonly page = inject(WorkspaceService);
  private readonly files = inject(WORKSPACE_FILES_TABS, { optional: true });

  constructor() {
    const isolate = autoIsolationTarget({
      transport: new GitClient(inject(HARNESS_UI_API_BASE), {
        token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
      }),
      workspacePath: (id) =>
        this.page.workspaces().find((workspace) => workspace.workspaceId === id)?.path,
      createWorkspace: (path) => this.register(path),
    });
    inject(DestroyRef).onDestroy(registerNewSessionTarget(isolate));
  }

  /** Absent while the files plugin cannot open a file, so its control is not drawn. */
  get openFile(): IGitHost["openFile"] {
    const files = this.files;
    return files && isPluginActive("files") ? (path) => files.openFile(path) : undefined;
  }

  /** Opens a change in its own tab of the lower pane. */
  openDiff(workspaceId: string, ref: GitDiffRef): void {
    requestRightPanelEntry(GIT_DIFF_ID, { diff: ref, workspaceId }, { ...diffTabOf(ref), side: "down" });
  }

  /** Registers a worktree as a workspace, goes to it and starts a session there. */
  async openSessionAt(path: string): Promise<void> {
    const id = await this.register(path);
    await this.page.refresh();
    await this.page.selectWorkspace(id);
    // The user may have stayed because of unsaved work.
    if (this.page.activeWorkspaceId() === id) await this.page.newSession();
  }

  /** Removes the registration of a folder; one that was never registered is left alone. */
  async forgetWorkspace(path: string): Promise<void> {
    const found = this.page.workspaces().find((workspace) => workspace.path === path);
    if (!found) return;
    await firstValueFrom(this.api.deleteWorkspace(found.workspaceId));
    await this.page.refresh();
  }

  private async register(path: string): Promise<string> {
    const { workspace } = await firstValueFrom(this.api.createWorkspace({ path }));
    return workspace.workspaceId;
  }
}
