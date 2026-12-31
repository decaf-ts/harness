/**
 * @module harness-workspaces/ui/plugin
 * @description The workspaces plugin in the browser.
 */
import { DestroyRef, Injector, inject, untracked } from "@angular/core";
import { HarnessPlugin, OnboardingStepScope, registerPanelSlots, shortcutDefaults, type WarmRead } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_PREFERENCES_API } from "@decaf-ts/harness-core/ui/common";
import { registerRightPanelPage } from "@decaf-ts/harness-side-panel/ui/shell";
import { WorkspaceService } from "./services/workspace.service";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { ChecksPanel, ConnectorsPanel, ConversationPanel, EnvironmentPanel, TasksPanel, WorkspacesOnboardingPanel } from "./panels";
import { WORKSPACE_SLOTS } from "./slots";

/**
 * @description Owner of the slots of the Workspace page
 * @summary It gives its own groups to the session info box, its first-workspace step to the onboarding window and the Workspace as the page the side panel follows. It has no settings section of its own: the workspace settings are a group of the general ones.
 * @class WorkspacesPlugin
 * @extends HarnessPlugin
 */
export class WorkspacesPlugin extends HarnessPlugin {
  readonly id = "workspaces";
  override readonly settingsGroup = "data";
  override readonly panels = [
    EnvironmentPanel,
    ConnectorsPanel,
    TasksPanel,
    ConversationPanel,
    ChecksPanel,
    WorkspacesOnboardingPanel,
  ];
  override readonly providers = [OnboardingStepScope];
  override readonly texts = { en, pt };
  override readonly shortcuts = [
    {
      id: "workspace.search",
      title: "shortcuts.actions.workspaceSearch",
      group: "shortcuts.groups.workspace",
      defaults: shortcutDefaults("KeyK", ["primary"]),
    },
    {
      id: "workspace.newConversation",
      title: "shortcuts.actions.workspaceNewConversation",
      group: "shortcuts.groups.workspace",
      defaults: shortcutDefaults("KeyN", ["primary", "alt"]),
    },
    {
      id: "workspace.closePane",
      title: "shortcuts.actions.workspaceClosePane",
      group: "shortcuts.groups.workspace",
      defaults: {
        "web:macos": { code: "KeyW", modifiers: ["primary", "control"] as const },
        "desktop:macos": { code: "KeyW", modifiers: ["primary", "control"] as const },
        "web:windows": { code: "KeyW", modifiers: ["primary", "alt"] as const },
        "desktop:windows": { code: "KeyW", modifiers: ["primary", "alt"] as const },
        "web:linux": { code: "KeyW", modifiers: ["primary", "alt"] as const },
        "desktop:linux": { code: "KeyW", modifiers: ["primary", "alt"] as const },
      },
    },
    ...([
      ["conversation.menu.open", "shortcuts.actions.menuOpen", "O"],
      ["conversation.menu.newWindow", "shortcuts.actions.menuNewWindow", "N"],
      ["conversation.menu.pin", "shortcuts.actions.menuPin", "P"],
      ["conversation.menu.unread", "shortcuts.actions.menuUnread", "U"],
      ["conversation.menu.rename", "shortcuts.actions.menuRename", "R"],
      ["conversation.menu.fork", "shortcuts.actions.menuFork", "F"],
      ["conversation.menu.export", "shortcuts.actions.menuExport", "E"],
      ["conversation.menu.archive", "shortcuts.actions.menuArchive", "A"],
      ["conversation.menu.delete", "shortcuts.actions.menuDelete", "D"],
    ] as const).map(([id, title, key]) => ({
      id,
      title,
      group: "shortcuts.groups.workspace",
      fixed: [{ code: `Key${key}`, modifiers: [] }],
      keys: [key],
    })),
  ];
  override readonly sections = [
    {
      key: "checks",
      title: "settings.menu.checks",
      icon: "ti-checklist",
      order: 55,
      group: "agents" as const,
      layout: () => import("./layout/ChecksLayoutModel").then((m) => m.ChecksLayoutModel),
    },
    {
      key: "projects",
      title: "settings.menu.projects",
      icon: "ti-folders",
      order: 20,
      group: "data" as const,
      layout: () => import("./layout/ProjectsLayoutModel").then((m) => m.ProjectsLayoutModel),
    },
    {
      key: "archived",
      title: "settings.menu.archived",
      icon: "ti-archive",
      order: 40,
      group: "data" as const,
      layout: () => import("./layout/ArchivedLayoutModel").then((m) => m.ArchivedLayoutModel),
    },
  ];

  /** The workspace settings hold the splash while they load. */
  override warm(): readonly WarmRead[] {
    const preferences = inject(HARNESS_PREFERENCES_API, { optional: true });
    return preferences ? [{ load: () => preferences.workspaceSettings() }] : [];
  }

  override page(): void {
    const destroyRef = inject(DestroyRef);
    const injector = inject(Injector);
    destroyRef.onDestroy(registerPanelSlots(WORKSPACE_SLOTS));
    // Built by the first reading, as before; untracked, as the service creates effects and a `computed` may be who reads.
    const workspaces = (): WorkspaceService => untracked(() => injector.get(WorkspaceService));
    destroyRef.onDestroy(
      registerRightPanelPage({
        sessionId: () => workspaces().activeSessionId(),
        draftSessionId: () => workspaces().draftSessionId(),
        workspaceId: () => workspaces().activeWorkspaceId(),
        workspacePath: () => workspaces().activeWorkspace()?.path,
        hasSession: (id) => workspaces().sessions().some((session) => session.sessionId === id),
      })
    );
  }
}
