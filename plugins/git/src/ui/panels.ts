/**
 * @module harness-git/ui/panels
 * @description What the git plugin adds to the application, declared with `@panel`.
 * @summary The application lists these classes and each host draws the slots it has; a slot nobody
 * draws is ignored. `components` holds the loader of the component each class names, so a screen is
 * downloaded when it is first drawn. Nothing here may import a component.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { GitSettings } from "../shared/models/GitSettings";
import { loadGitSettings, saveGitSettings } from "./helpers/settings-section";

/** Changes tab of the right panel. */
export const GIT_CHANGES_ID = "git.changes";

/** Diff tab of the right panel. */
export const GIT_DIFF_ID = "git.diff";

/** The Changes card and tab. */
@panel({
  id: GIT_CHANGES_ID,
  pluginId: "git",
  slot: "sidebar.right.pane.tab",
  title: "harness.git.panel.label",
  description: "harness.git.panel.description",
  order: 110,
  component: "DcfHarnessGitChangesComponent",
  props: {
    icon: "file-diff",
    settingsKey: "git",
    hostInputs: ["sessionId", "workspaceId", "workspacePath", "apiBaseUrl", "apiToken", "savedState", "saveState"],
  },
})
export class GitChangesPanel {
  static readonly components = {
    DcfHarnessGitChangesComponent: () =>
      import("./components/harness-git-changes/harness-git-changes.component").then((m) => m.DcfHarnessGitChangesComponent),
  };
}

/** The count beside the title of the Changes tab. */
@panel({
  id: "git.changes.title",
  pluginId: "git",
  slot: "sidebar.right.pane.tab.title",
  title: "harness.git.panel.label",
  component: "DcfHarnessGitChangesTitleComponent",
  props: { tab: GIT_CHANGES_ID },
})
export class GitChangesTitlePanel {
  static readonly components = {
    DcfHarnessGitChangesTitleComponent: () =>
      import("./components/changes-title/changes-title.component").then((m) => m.DcfHarnessGitChangesTitleComponent),
  };
}

/** The diff tab, opened only from the preview of the changes tab. */
@panel({
  id: GIT_DIFF_ID,
  pluginId: "git",
  slot: "sidebar.right.pane.tab",
  title: "harness.git.panel.diff",
  description: "harness.git.panel.description",
  order: 111,
  component: "DcfHarnessGitDiffComponent",
  props: { icon: "file-diff", settingsKey: "git", showInLauncher: false, hostInputs: ["apiBaseUrl", "apiToken"] },
})
export class GitDiffPanel {
  static readonly components = {
    DcfHarnessGitDiffComponent: () =>
      import("./components/harness-git-diff/harness-git-diff.component").then((m) => m.DcfHarnessGitDiffComponent),
  };
}

/** The branch selector under the chat. */
@panel({
  id: "git.branch",
  pluginId: "git",
  slot: "chat-region.footer.branch",
  title: "harness.git.selector.aria",
  component: "DcfHarnessGitBranchComponent",
  props: { hostInputs: ["workspaceId", "apiBaseUrl", "apiToken"] },
})
export class GitBranchPanel {
  static readonly components = {
    DcfHarnessGitBranchComponent: () =>
      import("./components/harness-git-branch/harness-git-branch.component").then((m) => m.DcfHarnessGitBranchComponent),
  };
}

/** The settings section: the form of its model. It opens with the plugin off, so it is never asked of the server. */
@panel({ id: "git.settings", pluginId: "git", slot: "sidebar.settings", title: "Git" })
export class GitSettingsPanel {
  static readonly model = GitSettings;
  static readonly load = loadGitSettings;
  static readonly save = saveGitSettings;
}

/** What the workspace page lists. */
export const GIT_PANELS = [GitChangesPanel, GitChangesTitlePanel, GitDiffPanel, GitBranchPanel] as const;
