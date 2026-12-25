/**
 * @module harness-workspaces/ui/slots
 * @description The slots of the Workspace page: the tabs of its right panel, the branch and worktree seats of the
 * new-conversation row, the microphone seat of the composer and its bottom part.
 * @summary Each function hands a panel to the registry its host reads. While the plugin of the panel is off, the right
 * panel keeps its card, with no screen and, of the hooks, only `closed` and `unsaved`, so that closing a tab with unsaved
 * text still asks; the bottom part keeps its name and settings; the
 * branch, worktree and microphone seats keep nothing.
 */
import type { PanelSlots, PluginPanel } from "@decaf-ts/harness-core/ui/shell";
import { registerRightPanelEntry, registerWorkspaceBottomEntry, registerWorkspaceBranchEntry, registerWorkspaceComposerMicEntry, registerWorkspaceWorktreeEntry, type RightPanelEntry } from "@harness/ui";

/** The functions of a right panel entry. */
type PanelHooks = Pick<
  RightPanelEntry,
  "badge" | "unsaved" | "newInstance" | "unavailable" | "closed" | "tabActions" | "restore"
>;

/** What the hosts read of the `props` of a panel. */
interface PanelProps extends Pick<RightPanelEntry, "hostInputs" | "showInLauncher" | "settingsKey" | "shortcut"> {
  readonly icon?: string;
  /** Id of the tab a title belongs to. */
  readonly tab?: string;
}

const propsOf = ({ panel }: PluginPanel): PanelProps => (panel.props ?? {}) as PanelProps;

/** What every host takes; the screen only while the plugin is on. */
const entryOf = (entry: PluginPanel) => ({
  id: entry.panel.id,
  pluginId: entry.panel.pluginId,
  registrant: entry.panel.pluginId,
  ...(entry.injector !== null && { loadComponent: entry.load, hostInputs: propsOf(entry).hostInputs, injector: entry.injector }),
});

/** Slots of the Workspace page. `sidebar.right.pane.tab.title` is read with the tab it belongs to. */
export const WORKSPACE_SLOTS: PanelSlots = {
  "sidebar.right.pane.tab": (entry) => {
    const { panel, injector, siblings } = entry;
    const { icon, settingsKey, showInLauncher, shortcut } = propsOf(entry);
    const hooks = entry.hooks as PanelHooks | undefined;
    return registerRightPanelEntry({
      ...(injector === null ? { closed: hooks?.closed, unsaved: hooks?.unsaved } : hooks),
      ...entryOf(entry),
      labelKey: panel.title ?? panel.id,
      descriptionKey: panel.description ?? "",
      icon: icon ?? "puzzle",
      order: panel.order ?? 0,
      settingsKey,
      showInLauncher,
      shortcut,
      loadTitle:
        injector === null
          ? undefined
          : siblings.find((other) => other.panel.slot === "sidebar.right.pane.tab.title" && propsOf(other).tab === panel.id)?.load,
    });
  },
  "chat-region.footer.branch": (entry) => (entry.injector === null ? undefined : registerWorkspaceBranchEntry(entryOf(entry))),
  "chat-region.composer.microphone": (entry) =>
    entry.injector === null ? undefined : registerWorkspaceComposerMicEntry(entryOf(entry)),
  "chat-region.composer.worktree": (entry) =>
    entry.injector === null ? undefined : registerWorkspaceWorktreeEntry(entryOf(entry)),
  "workspace.dock.bottom": (entry) =>
    registerWorkspaceBottomEntry({
      ...entryOf(entry),
      labelKey: entry.panel.title ?? entry.panel.id,
      settingsKey: propsOf(entry).settingsKey,
    }),
};
