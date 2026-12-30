import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reflectComponentType, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { GitPlugin } from "@decaf-ts/harness-git/ui/shell";
import { HARNESS_UPDATES, provideHarnessPlugins, registerPluginPanels, type HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { TerminalPlugin } from "@decaf-ts/harness-terminal/ui/shell";
import { HARNESS_PLUGINS } from "./plugins.generated";
import { HarnessPreferencesService } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService, workspaceBranchEntry } from "@decaf-ts/harness-workspaces/ui/shell";
import { workspaceBottomEntry } from "@decaf-ts/harness-workspaces/ui";
import { DcfHarnessSidePanelTabsComponent } from "@decaf-ts/harness-side-panel/ui";
import {
  DcfHarnessSidePanelStateService,
  rightPanelEntries,
} from "@decaf-ts/harness-side-panel/ui/shell";
import "./panel-stubs.registration";

vi.mock("@xterm/xterm", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));
vi.mock("@xterm/addon-fit", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));

const TERMINAL_PANELS: HarnessPlugin["panels"] = new TerminalPlugin().panels;
const GIT_PANELS: HarnessPlugin["panels"] = new GitPlugin().panels;

@panel({ id: "x.elsewhere", pluginId: "x", slot: "dock", component: "Any" })
class ElsewherePanel {
  static readonly components = {};
}

/** Entries of one plugin: the registry is shared with the other specs of the worker. */
const entriesOf = (pluginId: string) => rightPanelEntries().filter((entry) => entry.pluginId === pluginId);

describe("panels a plugin declares", () => {
  let dispose: (() => void) | undefined;
  // The plugin that owns the slots, as the application lists it.
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideHarnessPlugins(HARNESS_PLUGINS.filter(({ id }) => id === "workspaces"), true),
        provideRouter([]),
        {
          provide: WorkspaceService,
          useValue: {
            activeSessionId: signal(null),
            draftSessionId: signal(null),
            activeWorkspaceId: signal(null),
            activeWorkspace: signal(null),
            sessions: signal([]),
          },
        },
        { provide: HarnessPreferencesService, useValue: { workspace: signal({ defaultEditor: "" }) } },
        // The terminal follows its items through the updates entry; nothing is sent here.
        { provide: HARNESS_UPDATES, useValue: { observe: () => () => undefined } },
      ],
    });
    TestBed.tick();
  });
  afterEach(() => dispose?.());

  it("ignores a slot the application does not have", () => {
    dispose = registerPluginPanels([ElsewherePanel]);
    expect(entriesOf("x")).toEqual([]);
    expect(workspaceBranchEntry()?.pluginId).not.toBe("x");
  });

  it("gives the git panels to the right panel and to the chat footer, and takes them back", () => {
    dispose = registerPluginPanels(GIT_PANELS);
    const [changes, diff, ...others] = entriesOf("git");
    expect(others).toEqual([]);
    expect(changes).toMatchObject({
      id: "git.changes",
      labelKey: "harness.git.panel.label",
      descriptionKey: "harness.git.panel.description",
      icon: "file-diff",
      order: 110,
      pluginId: "git",
      settingsKey: "git",
      hostInputs: ["sessionId", "workspaceId", "workspacePath", "apiBaseUrl", "apiToken", "savedState", "saveState"],
    });
    expect(changes.showInLauncher).not.toBe(false);
    expect(diff).toMatchObject({
      id: "git.diff",
      labelKey: "harness.git.panel.diff",
      order: 111,
      pluginId: "git",
      settingsKey: "git",
      showInLauncher: false,
      hostInputs: ["apiBaseUrl", "apiToken"],
    });
    expect(diff.loadTitle).toBeUndefined();
    expect(workspaceBranchEntry()).toMatchObject({
      id: "git.branch",
      pluginId: "git",
      hostInputs: ["workspaceId", "apiBaseUrl", "apiToken"],
    });
    dispose();
    expect(entriesOf("git")).toEqual([]);
    expect(workspaceBranchEntry()).toBeNull();
  });

  it("loads the component each git panel names", async () => {
    dispose = registerPluginPanels(GIT_PANELS);
    const [changes, diff] = entriesOf("git");
    const loaded = await Promise.all(
      [changes.loadComponent, changes.loadTitle, diff.loadComponent, workspaceBranchEntry()?.loadComponent].map((load) => load?.())
    );
    expect(loaded.map((type) => type && reflectComponentType(type)?.selector)).toEqual([
      "ngx-decaf-harness-git-changes",
      "ngx-decaf-harness-git-changes-title",
      "ngx-decaf-harness-git-diff",
      "ngx-decaf-harness-git-branch",
    ]);
  });

  it("gives the terminal panel to the right panel, with the functions its class carries", async () => {
    dispose = registerPluginPanels(TERMINAL_PANELS);
    const [entry, ...others] = entriesOf("terminal");
    expect(others).toEqual([]);
    expect(entry).toMatchObject({
      id: "terminal.panel",
      labelKey: "harness.workspace.rightPanel.terminal.label",
      descriptionKey: "harness.workspace.rightPanel.terminal.description",
      icon: "terminal-2",
      order: 30,
      pluginId: "terminal",
      settingsKey: "terminal",
      hostInputs: ["sessionId", "workspaceId", "apiBaseUrl", "apiToken", "savedState", "saveState", "instanceKey"],
    });
    expect(entry).toMatchObject(TERMINAL_PANELS[0].hooks!);
    // One tab per terminal: each pick has a key of its own.
    expect(entry.newInstance?.().key).not.toBe(entry.newInstance?.().key);
    const type = await entry.loadComponent?.();
    expect(type && reflectComponentType(type)?.selector).toBe("ngx-decaf-harness-terminal");
    expect(rightPanelEntries().some(({ id }) => id === "stub.terminal" || id === "terminal")).toBe(false);
    dispose();
    expect(entriesOf("terminal")).toEqual([]);
  });

  it("gives the terminal to the bottom part of the page, and only its name and settings while the plugin is off", async () => {
    const own = {
      id: "terminal.bottom",
      labelKey: "harness.workspace.rightPanel.terminal.label",
      pluginId: "terminal",
      settingsKey: "terminal",
    };
    dispose = registerPluginPanels(TERMINAL_PANELS, null);
    expect(workspaceBottomEntry()).toMatchObject(own);
    expect(workspaceBottomEntry()?.loadComponent).toBeUndefined();
    dispose();
    expect(workspaceBottomEntry()).toBeNull();

    dispose = registerPluginPanels(TERMINAL_PANELS);
    const entry = workspaceBottomEntry();
    expect(entry).toMatchObject(own);
    const type = await entry?.loadComponent?.();
    const mirror = type && reflectComponentType(type);
    expect(mirror?.selector).toBe("ngx-decaf-harness-terminal");
    // Setting an input the component does not have is an error.
    expect(mirror?.inputs.map(({ templateName }) => templateName)).toEqual(expect.arrayContaining([...(entry?.hostInputs ?? [])]));
  });

  it("C1 the terminal card mounts the terminal panel", async () => {
    dispose = registerPluginPanels(TERMINAL_PANELS);
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    const fixture = TestBed.createComponent(DcfHarnessSidePanelTabsComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // The panel shows its launcher once the person opens it.
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    store.patch(store.key(), { open: true });
    TestBed.tick();
    fixture.detectChanges();
    const card = el.querySelector<HTMLButtonElement>('[data-testid="harness-right-panel-card-terminal.panel"]');
    expect(card).not.toBeNull();
    card?.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector("ngx-decaf-harness-terminal")).not.toBeNull();
    }, 15_000);
    fixture.destroy();
    vi.unstubAllGlobals();
  });
});
