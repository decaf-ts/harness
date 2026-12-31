import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins, registerPluginPanels } from "@decaf-ts/harness-core/ui/shell";
import { WorkspaceService } from "./services/workspace.service";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { workspaceBottomEntry } from "./components/bottom/bottom.registry";
import { workspaceConversationEntry } from "./components/chat/conversation.registry";
import { workspaceSidebarViewEntry } from "./components/list/view.registry";
import { workspaceBranchEntry } from "./services/workspace-branch.registry";
import { workspaceTopbarEntries } from "./components/harness-workspace-topbar-host/workspace-topbar.registry";
import { workspaceWorktreeEntry } from "./services/workspace-worktree.registry";
import { rightPanelEntries, rightPanelPage } from "@decaf-ts/harness-side-panel/ui/shell";
import { provideTranslateService } from "@ngx-translate/core";
import { getPluginContributions, panel } from "@decaf-ts/ui-decorators/plugin";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspacesPlugin } from "./plugin";

const load = async () => class {};
const components = { Screen: load };

@panel({ id: "x.tab", pluginId: "x", slot: "sidebar.right.pane.tab", component: "Screen", props: { settingsKey: "x-settings" } })
class TabPanel {
  static readonly components = components;
  static readonly hooks = { closed: () => undefined, unsaved: () => true, badge: () => 1 };
}

const loadTitle = async () => class {};
@panel({ id: "x.title", pluginId: "x", slot: "sidebar.right.pane.tab.title", component: "Title", props: { tab: "x.tab" } })
class TitlePanel {
  static readonly components = { Title: loadTitle };
}

@panel({ id: "x.branch", pluginId: "x", slot: "chat-region.footer.branch", component: "Screen" })
class BranchPanel {
  static readonly components = components;
}

@panel({ id: "x.worktree", pluginId: "x", slot: "chat-region.composer.worktree", component: "Screen" })
class WorktreePanel {
  static readonly components = components;
}

@panel({ id: "x.bottom", pluginId: "x", slot: "workspace.dock.bottom", title: "x.name", component: "Screen" })
class BottomPanel {
  static readonly components = components;
}

@panel({ id: "x.action", pluginId: "x", slot: "workspace.topbar.action", title: "x.name", component: "Screen", order: 100, props: { hostInputs: ["workspaceId", "apiToken"] } })
class ActionPanel {
  static readonly components = components;
}

@panel({ id: "x.view", pluginId: "x", slot: "workspace.sidebar.view", title: "x.name", component: "Screen" })
class ViewPanel {
  static readonly components = components;
}

@panel({ id: "x.talk", pluginId: "x", slot: "workspace.conversation", title: "x.name", component: "Screen" })
class TalkPanel {
  static readonly components = components;
}

const PANELS = [TabPanel, TitlePanel, BranchPanel, WorktreePanel, BottomPanel, ActionPanel, ViewPanel, TalkPanel];

describe("WorkspacesPlugin", () => {
  let dispose: (() => void) | undefined;
  afterEach(() => {
    dispose?.();
    setActivePlugins(null);
  });

  const tab = () => rightPanelEntries().find(({ id }) => id === "x.tab");
  const start = (): void => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideHarnessPlugins([new WorkspacesPlugin()], true)] });
    setActivePlugins(["workspaces"]);
    TestBed.tick();
  };

  it("draws the panels of the three slots registered before it starts, and takes them back when the application ends", () => {
    dispose = registerPluginPanels(PANELS);
    expect(tab()).toBeUndefined();
    start();
    expect(tab()).toMatchObject({ ...TabPanel.hooks, loadComponent: load, loadTitle, icon: "puzzle", order: 0, settingsKey: "x-settings" });
    expect(workspaceBranchEntry()).toMatchObject({ id: "x.branch", loadComponent: load });
    expect(workspaceWorktreeEntry()).toMatchObject({ id: "x.worktree", loadComponent: load });
    expect(workspaceBottomEntry()).toMatchObject({ id: "x.bottom", labelKey: "x.name", loadComponent: load });
    expect(workspaceSidebarViewEntry()).toMatchObject({ id: "x.view", icon: "folders", loadComponent: load });
    expect(workspaceConversationEntry()).toMatchObject({ id: "x.talk", loadComponent: load });
    TestBed.resetTestingModule();
    expect([tab(), workspaceBranchEntry(), workspaceBottomEntry(), workspaceConversationEntry()]).toEqual([undefined, null, null, null]);
  });

  it("keeps the card, the close and unsaved hooks and the name of the bottom part of a plugin that is off", () => {
    start();
    dispose = registerPluginPanels(PANELS, null);
    expect(tab()).toMatchObject({ closed: TabPanel.hooks.closed, unsaved: TabPanel.hooks.unsaved, settingsKey: "x-settings" });
    expect([tab()?.loadComponent, tab()?.loadTitle, tab()?.badge]).toEqual([undefined, undefined, undefined]);
    expect(workspaceBranchEntry()).toBeNull();
    expect(workspaceWorktreeEntry()).toBeNull();
    expect(workspaceSidebarViewEntry()).toBeNull();
    expect(workspaceConversationEntry()).toBeNull();
    expect(workspaceBottomEntry()).toMatchObject({ id: "x.bottom", labelKey: "x.name" });
    expect(workspaceBottomEntry()?.loadComponent).toBeUndefined();
    dispose();
    expect([tab(), workspaceBottomEntry()]).toEqual([undefined, null]);
  });

  it("gives an action to the top bar", () => {
    dispose = registerPluginPanels([ActionPanel]);
    start();
    expect(workspaceTopbarEntries()).toEqual([
      expect.objectContaining({
        id: "x.action",
        pluginId: "x",
        order: 100,
        loadComponent: load,
        hostInputs: ["workspaceId", "apiToken"],
      }),
    ]);
    dispose();
    TestBed.resetTestingModule();
    expect(workspaceTopbarEntries()).toEqual([]);
    dispose = registerPluginPanels([ActionPanel], null);
    expect(workspaceTopbarEntries()).toEqual([]);
  });

  it("gives the Workspace to the side panel", () => {
    const activeSessionId = signal<string | null>("s1");
    const draftSessionId = signal<string | null>(null);
    const activeWorkspaceId = signal<string | null>("w1");
    const activeWorkspace = signal<{ path: string } | null>({ path: "/repo" });
    const sessions = signal([{ sessionId: "s1" }]);
    let built = 0;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideHarnessPlugins([new WorkspacesPlugin()], true),
        {
          provide: WorkspaceService,
          useFactory: () => {
            built += 1;
            return { activeSessionId, draftSessionId, activeWorkspaceId, activeWorkspace, sessions };
          },
        },
      ],
    });
    setActivePlugins(["workspaces"]);
    TestBed.tick();
    // The start registers the page without building the Workspace: the first reading builds it.
    expect(built).toBe(0);
    const page = rightPanelPage();
    expect(page).toBeDefined();
    expect(page!.sessionId()).toBe("s1");
    expect(page!.draftSessionId?.()).toBeNull();
    expect(page!.workspaceId()).toBe("w1");
    expect(page!.workspacePath()).toBe("/repo");
    expect(page?.hasSession?.("s1")).toBe(true);
    expect(page?.hasSession?.("s2")).toBe(false);
    expect(built).toBe(1);
    TestBed.resetTestingModule();
    expect(rightPanelPage()).toBeUndefined();
  });

  it("the tab of the checks is of the workspaces plugin", () => {
    start();
    const entry = rightPanelEntries().find(({ id }) => id === "workspaces.checks");
    expect(entry).toMatchObject({
      id: "workspaces.checks",
      pluginId: "workspaces",
      labelKey: "settings.menu.checks",
      descriptionKey: "harness.workspaces.checks.panel",
      icon: "checklist",
      order: 120,
      hostInputs: ["workspaceId"],
    });
    expect(typeof entry?.loadComponent).toBe("function");
    expect(entry?.settingsKey).toBeUndefined();
  });

  it("adds no settings section: its settings are a group of the general ones", () => {
    const plugin = new WorkspacesPlugin();
    expect([plugin.settings, plugin.layout]).toEqual([undefined, undefined]);
    expect(getPluginContributions(WorkspacesPlugin, "panel")).toEqual([]);
  });

  it("keeps the old close-pane keys and a browser-free key for a new conversation", () => {
    const shortcuts = new Map(
      new WorkspacesPlugin().shortcuts.map((entry) => [entry.id, entry as { defaults?: Record<string, unknown> }])
    );
    expect(shortcuts.get("workspace.closePane")?.defaults).toMatchObject({
      "web:windows": { code: "KeyW", modifiers: ["primary", "alt"] },
      "web:linux": { code: "KeyW", modifiers: ["primary", "alt"] },
      "desktop:windows": { code: "KeyW", modifiers: ["primary", "alt"] },
      "desktop:linux": { code: "KeyW", modifiers: ["primary", "alt"] },
      "web:macos": { code: "KeyW", modifiers: ["primary", "control"] },
      "desktop:macos": { code: "KeyW", modifiers: ["primary", "control"] },
    });
    expect(shortcuts.get("workspace.newConversation")?.defaults).toMatchObject({
      "web:windows": { code: "KeyN", modifiers: ["primary", "alt"] },
      "web:linux": { code: "KeyN", modifiers: ["primary", "alt"] },
      "web:macos": { code: "KeyN", modifiers: ["primary", "alt"] },
    });
  });
});
