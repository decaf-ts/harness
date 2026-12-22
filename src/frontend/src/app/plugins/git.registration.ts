/**
 * @module app/plugins/git.registration
 * @description Git right panel registration.
 * @summary Registers the changes entry (`git.changes`) and the diff tab entry (`git.diff`, not in
 * the launcher) in the Workspace right panel registry and the branch selector in the seat below the
 * chat, and provides what the git screens ask of the
 * application. Importing this module is enough to expose the Changes card and tab.
 */
import { Injectable, inject, type Provider } from "@angular/core";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessUiApi,
  isPluginActive,
  registerNewSessionTarget,
  registerRightPanelEntry,
  registerWorkspaceBranchEntry,
  requestRightPanelEntry,
  WorkspaceService,
} from "@harness/ui";
import type { RightPanelEntry } from "@harness/ui";
import { firstValueFrom } from "rxjs";
import {
  autoIsolationTarget,
  diffTabOf,
  GIT_HOST,
  GitClient,
  gitSessionBadge,
  type IGitHost,
} from "@decaf-ts/harness-git/ui/shell";
import { FILES_PANEL_ID } from "./files-panel.registration";
import { fileTab } from "./files-tabs.provider";

/** Changes entry id of the Workspace right panel. */
export const GIT_CHANGES_ID = "git.changes";

/** Diff tab entry id of the Workspace right panel. */
export const GIT_DIFF_ID = "git.diff";

/** Changes entry of the Workspace right panel. */
export const GIT_CHANGES_ENTRY: RightPanelEntry = {
  id: GIT_CHANGES_ID,
  labelKey: "harness.git.panel.label",
  descriptionKey: "harness.git.panel.description",
  icon: "file-diff",
  order: 110,
  registrant: "git-plugin",
  loadComponent: () => import("@decaf-ts/harness-git/ui").then((ui) => ui.DcfHarnessGitChangesComponent),
  hostInputs: [
    "sessionId",
    "workspaceId",
    "workspacePath",
    "apiBaseUrl",
    "apiToken",
    "savedState",
    "saveState",
  ],
  badge: () => gitSessionBadge(),
  pluginId: "git",
  settingsKey: "git",
};

/** Diff tab entry, opened only from the preview of the changes tab. */
export const GIT_DIFF_ENTRY: RightPanelEntry = {
  id: GIT_DIFF_ID,
  labelKey: "harness.git.panel.diff",
  descriptionKey: "harness.git.panel.description",
  icon: "file-diff",
  order: 111,
  registrant: "git-plugin",
  loadComponent: () => import("@decaf-ts/harness-git/ui").then((ui) => ui.DcfHarnessGitDiffComponent),
  hostInputs: ["apiBaseUrl", "apiToken"],
  showInLauncher: false,
  pluginId: "git",
  settingsKey: "git",
};

let opened = 0;

/** What the git screens ask of this application. */
export const GIT_PANEL_HOST: IGitHost = {
  openDiff(workspaceId, ref) {
    requestRightPanelEntry(
      GIT_DIFF_ID,
      { diff: ref, workspaceId },
      { ...diffTabOf(ref), side: "down" }
    );
  },
  openFile(path) {
    opened += 1;
    requestRightPanelEntry(FILES_PANEL_ID, { openRequest: { path, token: opened } }, fileTab(path));
  },
};

/**
 * @description The host of the git screens, with the actions that need the workspaces
 * @summary Built at application start. A new session asks it first, so that `autoIsolate` can open
 * it in a fresh worktree, also before any git screen is loaded.
 * @class DcfHarnessGitHostService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessGitHostService implements IGitHost {
  private readonly api = inject(HarnessUiApi);
  private readonly page = inject(WorkspaceService);
  readonly openDiff = GIT_PANEL_HOST.openDiff;

  constructor() {
    const isolate = autoIsolationTarget({
      transport: new GitClient(inject(HARNESS_UI_API_BASE), {
        token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
      }),
      workspacePath: (id) =>
        this.page.workspaces().find((workspace) => workspace.workspaceId === id)?.path,
      createWorkspace: (path) => this.register(path),
    });
    registerNewSessionTarget(async (id) => (isPluginActive("git") ? isolate(id) : null));
  }

  /** Opening a file needs the files plugin: absent while it is off. */
  get openFile(): IGitHost["openFile"] {
    return isPluginActive("files") ? GIT_PANEL_HOST.openFile : undefined;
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

/** Provides {@link GIT_HOST}. */
export function provideGitHost(): Provider {
  return { provide: GIT_HOST, useExisting: DcfHarnessGitHostService };
}

registerWorkspaceBranchEntry({
  id: "git.branch",
  pluginId: "git",
  registrant: "git-plugin",
  loadComponent: () => import("@decaf-ts/harness-git/ui").then((ui) => ui.DcfHarnessGitBranchComponent),
  hostInputs: ["workspaceId", "apiBaseUrl", "apiToken"],
});
registerRightPanelEntry(GIT_CHANGES_ENTRY);
registerRightPanelEntry(GIT_DIFF_ENTRY);
