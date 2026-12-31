/**
 * @module harness-workspaces/ui/slots
 * @description The slots of the Workspace page: the action of its top bar, the tabs of its right panel, the other view
 * of its side menu, the branch and worktree seats of the new-conversation row, the microphone seat of the composer, its bottom part, its read-only
 * conversation window and the two places of its session info box.
 * @summary Each function hands a panel to the registry its host reads. While the plugin of the panel is off, the right
 * panel keeps its card, with no screen and, of the hooks, only `closed` and `unsaved`, so that closing a tab with unsaved
 * text still asks; the bottom part keeps its name and settings; the
 * top bar action, the view of the side menu, the branch, worktree and microphone seats and the conversation window keep nothing.
 */
import type { PanelSlots, PluginPanel } from "@decaf-ts/harness-core/ui/shell";
import { registerInfoEntry, type InfoPlace } from "./components/info/info.registry";
import { registerWorkspaceBottomEntry } from "./components/bottom/bottom.registry";
import { registerWorkspaceConversationEntry } from "./components/chat/conversation.registry";
import { registerWorkspaceBranchEntry } from "./services/workspace-branch.registry";
import { registerWorkspaceComposerMicEntry } from "@decaf-ts/harness-core/ui/common";
import { registerWorkspaceTopbarEntry } from "./components/harness-workspace-topbar-host/workspace-topbar.registry";
import { registerWorkspaceWorktreeEntry } from "./services/workspace-worktree.registry";
import { registerWorkspaceSidebarViewEntry } from "./components/list/view.registry";
import { registerRightPanelEntry, type RightPanelEntry } from "@decaf-ts/harness-side-panel/ui/shell";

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

/** A panel of the session info box. While its plugin is off it stays only when it has a settings section to lead to. */
const infoSlot = (place: InfoPlace) => (entry: PluginPanel) => {
  const { panel, injector } = entry;
  const { settingsKey } = propsOf(entry);
  if (injector === null && !settingsKey) return undefined;
  return registerInfoEntry(place, {
    ...entryOf(entry),
    pluginId: panel.pluginId ?? "",
    order: panel.order ?? 0,
    labelKey: panel.title ?? panel.id,
    settingsKey,
  });
};

/** Slots of the Workspace page. `sidebar.right.pane.tab.title` is read with the tab it belongs to. */
export const WORKSPACE_SLOTS: PanelSlots = {
  "workspace.topbar.action": (entry) =>
    entry.injector === null ? undefined : registerWorkspaceTopbarEntry({ ...entryOf(entry), order: entry.panel.order ?? 0 }),
  "workspace.info.group": infoSlot("group"),
  "workspace.info.environment": infoSlot("environment"),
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
  "workspace.sidebar.view": (entry) =>
    entry.injector === null
      ? undefined
      : registerWorkspaceSidebarViewEntry({
          ...entryOf(entry),
          labelKey: entry.panel.title ?? entry.panel.id,
          icon: propsOf(entry).icon ?? "folders",
        }),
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
  "workspace.conversation": (entry) =>
    entry.injector === null ? undefined : registerWorkspaceConversationEntry(entryOf(entry)),
};
