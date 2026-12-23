import { afterEach, describe, expect, it, vi } from "vitest";
import { reflectComponentType, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { GIT_PANELS } from "@decaf-ts/harness-git/ui/shell";
import { registerPluginPanels } from "@decaf-ts/harness-core/ui/shell";
import { TerminalPlugin } from "@decaf-ts/harness-terminal/ui/shell";
import {
  DcfHarnessRightPanelStateService,
  HarnessPreferencesService,
  HarnessRightPanelComponent,
  WorkspaceService,
  rightPanelEntries,
  workspaceBranchEntry,
} from "@harness/ui";
import "./panel-stubs.registration";

vi.mock("@xterm/xterm", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));
vi.mock("@xterm/addon-fit", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));

const TERMINAL_PANELS = new TerminalPlugin().panels;

@panel({ id: "x.elsewhere", pluginId: "x", slot: "dock", component: "Any" })
class ElsewherePanel {
  static readonly components = {};
}

/** Entries of one plugin: the registry is shared with the other specs of the worker. */
const entriesOf = (pluginId: string) => rightPanelEntries().filter((entry) => entry.pluginId === pluginId);

describe("panels a plugin declares", () => {
  let dispose: (() => void) | undefined;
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
      "ngx-decaf-git-branch",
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
    expect(entry).toMatchObject(TERMINAL_PANELS[0].hooks);
    // One tab per terminal: each pick has a key of its own.
    expect(entry.newInstance?.().key).not.toBe(entry.newInstance?.().key);
    const type = await entry.loadComponent?.();
    expect(type && reflectComponentType(type)?.selector).toBe("ngx-decaf-terminal");
    expect(rightPanelEntries().some(({ id }) => id === "stub.terminal" || id === "terminal")).toBe(false);
    dispose();
    expect(entriesOf("terminal")).toEqual([]);
  });

  it("C1 the terminal card mounts the terminal panel", async () => {
    dispose = registerPluginPanels(TERMINAL_PANELS);
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        {
          provide: WorkspaceService,
          useValue: { activeSessionId: signal(null), activeWorkspaceId: signal(null), activeWorkspace: signal(null) },
        },
        { provide: HarnessPreferencesService, useValue: { workspace: signal({ defaultEditor: "" }) } },
      ],
    });
    const fixture = TestBed.createComponent(HarnessRightPanelComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // The panel shows its launcher once the person opens it.
    const store = TestBed.inject(DcfHarnessRightPanelStateService);
    store.patch(store.key(), { open: true });
    TestBed.tick();
    fixture.detectChanges();
    const card = el.querySelector<HTMLButtonElement>('[data-testid="harness-right-panel-card-terminal.panel"]');
    expect(card).not.toBeNull();
    card?.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector("ngx-decaf-terminal")).not.toBeNull();
    }, 15_000);
    expect(el.querySelector('[data-testid="harness-right-panel-stub"]')).toBeNull();
    fixture.destroy();
    vi.unstubAllGlobals();
  });
});
