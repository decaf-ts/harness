/**
 * @module harness-git/ui/panels
 * @description What the git plugin adds to the application, declared with `@panel`.
 * @summary `GitPlugin` lists these classes and each host draws the slots it has; a slot nobody
 * draws is ignored. `components` holds the loader of the component each class names, so a screen is
 * downloaded when it is first drawn. Nothing here may import a component.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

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
      import("./components/changes/changes.component").then((m) => m.DcfHarnessGitChangesComponent),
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
      import("./components/diff/diff.component").then((m) => m.DcfHarnessGitDiffComponent),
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
      import("./components/branch/branch.component").then((m) => m.DcfHarnessGitBranchComponent),
  };
}

/** The worktree checkbox of a new conversation. */
@panel({
  id: "git.worktree.toggle",
  pluginId: "git",
  slot: "chat-region.composer.worktree",
  title: "harness.git.selector.worktree.toggle.label",
  component: "DcfHarnessGitWorktreeToggleComponent",
})
export class GitWorktreeTogglePanel {
  static readonly components = {
    DcfHarnessGitWorktreeToggleComponent: () =>
      import("./components/worktree-toggle/worktree-toggle.component").then((m) => m.DcfHarnessGitWorktreeToggleComponent),
  };
}

/** The branch, a line of the Environment group of the session info box. */
@panel({
  id: "git.info.branch",
  pluginId: "git",
  slot: "workspace.info.environment",
  title: "harness.git.info.branch",
  order: 10,
  component: "DcfHarnessGitBranchLineComponent",
  props: { hostInputs: ["workspaceId"] },
})
export class GitInfoBranchPanel {
  static readonly components = {
    DcfHarnessGitBranchLineComponent: () =>
      import("./components/branch-line/branch-line.component").then((m) => m.DcfHarnessGitBranchLineComponent),
  };
}

/** The Changes group of the session info box. */
@panel({
  id: "git.info.changes",
  pluginId: "git",
  slot: "workspace.info.group",
  title: "harness.git.info.changes",
  order: 30,
  component: "DcfHarnessGitChangesSummaryComponent",
  props: { hostInputs: ["workspaceId"] },
})
export class GitInfoChangesPanel {
  static readonly components = {
    DcfHarnessGitChangesSummaryComponent: () =>
      import("./components/changes-summary/changes-summary.component").then((m) => m.DcfHarnessGitChangesSummaryComponent),
  };
}

/** What `GitPlugin` lists. */
export const GIT_PANELS = [GitChangesPanel, GitChangesTitlePanel, GitDiffPanel, GitBranchPanel, GitWorktreeTogglePanel, GitInfoBranchPanel, GitInfoChangesPanel] as const;
