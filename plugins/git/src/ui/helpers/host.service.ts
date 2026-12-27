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
  HARNESS_WORKSPACE_PAGE,
  isPluginActive,
  registerNewSessionIsolation,
} from "@decaf-ts/harness-core/ui/common";
import type { HarnessWorkspacePage } from "@decaf-ts/harness-core/ui/common";
import { requestRightPanelEntry } from "@decaf-ts/harness-side-panel/ui/shell";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { GIT_DIFF_ID } from "../panels";
import { GitClient } from "../transport/git.client";
import type { GitDiffRef, IGitHost } from "../transport/git-host";
import { autoIsolationProvider } from "./auto-isolation";
import { diffTabOf } from "./diff-target";
import { gitErrorMessage } from "./error-copy";

/**
 * @description The host of the git screens, with the actions that need the workspaces
 * @summary Built when the plugin is turned on, in its injector. A new conversation asks it for the
 * worktree choice and its creation, so `autoIsolate` can offer a fresh worktree before any git
 * screen is loaded.
 * @class DcfHarnessGitHostService
 */
@Injectable()
export class DcfHarnessGitHostService implements IGitHost {
  private readonly api = inject(HarnessUiApi);
  private readonly page = inject(HARNESS_WORKSPACE_PAGE);
  private readonly files = inject(WORKSPACE_FILES_TABS, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });

  constructor() {
    const isolation = autoIsolationProvider({
      transport: new GitClient(inject(HARNESS_UI_API_BASE), {
        token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
      }),
      workspacePath: (id) =>
        this.page.workspaces().find((workspace) => workspace.workspaceId === id)?.path,
      createWorkspace: (path) => this.register(path),
      removeWorkspace: async (workspaceId) => {
        await firstValueFrom(this.api.deleteWorkspace(workspaceId));
        await this.page.refresh();
      },
      text: (key, params) => {
        const translated = this.translate?.instant(key, params);
        return translated && translated !== key ? translated : key;
      },
      errorText: (error) =>
        gitErrorMessage(error, (key, params) => this.translate?.instant(key, params) ?? key),
    });
    inject(DestroyRef).onDestroy(registerNewSessionIsolation(isolation));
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

  /** Registers a worktree as a workspace, goes to it and starts a session there in the pane that asked. */
  async openSessionAt(path: string, page?: HarnessWorkspacePage): Promise<void> {
    const target = page ?? this.page;
    const id = await this.register(path);
    await target.refresh();
    await target.selectWorkspace(id);
    // The user may have stayed because of unsaved work.
    if (target.activeWorkspaceId() === id) await target.newSession();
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
