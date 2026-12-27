import { Component, DestroyRef, InjectionToken, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { HarnessPreferencesService } from "../preferences/harness-preferences.service";
import { HARNESS_WORKSPACE_PAGE } from "../workspace/workspace-page";
import { setActivePlugins } from "./plugin-activity";
import { WorkspaceService, workspaceBranchEntry } from "@decaf-ts/harness-workspaces/ui/shell";
import { DcfHarnessSidePanelTabsComponent } from "@decaf-ts/harness-side-panel/ui";
import {
  DcfHarnessSidePanelStateService,
  requestRightPanelEntry,
  rightPanelEntries,
} from "@decaf-ts/harness-side-panel/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessPlugin } from "./plugin";
import { provideHarnessPlugins } from "./provide";

const NOTE = new InjectionToken<string>("NOTE");
const log: string[] = [];

let running = false;
function needsPlugin<T>(answer: T): T {
  if (!running) throw new Error("the plugin is off");
  return answer;
}

/** A screen that needs a provider of its plugin and one of the application. */
@Component({ selector: "ngx-decaf-test-note", template: "{{ note }}{{ page ? '' : ' alone' }}" })
class NoteScreen {
  readonly note = inject(NOTE);
  readonly page = inject(HARNESS_WORKSPACE_PAGE);
}

@panel({ id: "notes.tab", pluginId: "notes", slot: "sidebar.right.pane.tab", title: "notes.title", component: "NoteScreen" })
class NotePanel {
  static readonly components = { NoteScreen: async () => NoteScreen };
  /** Hooks that need the plugin: they throw while it is off. */
  static readonly hooks = {
    badge: () => needsPlugin(""),
    restore: () => needsPlugin(Promise.resolve([])),
    tabActions: () => needsPlugin([]),
    unavailable: () => needsPlugin(null),
    closed: () => void log.push("closed"),
  };
}

@panel({ id: "notes.branch", pluginId: "notes", slot: "chat-region.footer.branch", component: "NoteScreen" })
class NoteBranch {
  static readonly components = NotePanel.components;
}

@panel({ id: "notes.elsewhere", pluginId: "notes", slot: "dock", component: "NoteScreen" })
class NoteElsewhere {
  static readonly components = NotePanel.components;
}

class NotesPlugin extends HarnessPlugin {
  readonly id = "notes";
  override readonly panels = [NotePanel, NoteBranch, NoteElsewhere];
  override readonly texts = { en: { notes: { title: "Notes" } } };
  override readonly providers = [{ provide: NOTE, useValue: "from the plugin" }];
  override start(): void {
    running = true;
    log.push(`start ${inject(NOTE)}`);
    inject(DestroyRef).onDestroy(() => {
      running = false;
      log.push("destroyed");
    });
  }
}

const entries = () => rightPanelEntries().filter(({ pluginId }) => pluginId === "notes");

describe("provideHarnessPlugins", () => {
  beforeEach(() => {
    log.length = 0;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: "en" }),
        provideRouter([]),
        { provide: WorkspaceService, useExisting: HARNESS_WORKSPACE_PAGE },
        {
          provide: HARNESS_WORKSPACE_PAGE,
          useValue: {
            activeSessionId: signal(null),
            draftSessionId: signal(null),
            activeWorkspaceId: signal(null),
            activeWorkspace: signal(null),
            sessions: signal([]),
          },
        },
        { provide: HarnessPreferencesService, useValue: { workspace: signal({ defaultEditor: "" }) } },
        // Notes comes first: its panels wait for the owner of their slots.
        provideHarnessPlugins([new NotesPlugin(), new WorkspacesPlugin()]),
      ],
    });
  });
  afterEach(() => setActivePlugins(null));

  const turn = (...ids: string[]): void => {
    setActivePlugins(["workspaces", ...ids]);
    TestBed.tick();
  };
  const text = () => TestBed.inject(TranslateService).instant("notes.title");

  it("turns a plugin on, off and on again, and leaves only its texts and a card", () => {
    TestBed.inject(TranslateService).setTranslation("en", {});
    turn("notes");
    expect(log).toEqual(["start from the plugin"]);
    // The slot without an owner is not an entry of any other.
    expect(entries().map(({ id }) => id)).toEqual(["notes.tab"]);
    expect(workspaceBranchEntry()?.id).toBe("notes.branch");
    const { injector } = entries()[0];
    expect(injector?.get(NOTE)).toBe("from the plugin");
    expect(workspaceBranchEntry()?.injector).toBe(injector);
    expect(text()).toBe("Notes");

    // The same answer again, and a change of another plugin, touch nothing.
    turn("notes");
    turn("notes", "other");
    expect(log).toHaveLength(1);
    expect(entries()[0].injector).toBe(injector);

    turn("other");
    expect(log).toEqual(["start from the plugin", "destroyed"]);
    expect(entries()).toMatchObject([{ id: "notes.tab", labelKey: "notes.title" }]);
    expect(entries()[0].injector).toBeUndefined();
    expect(entries()[0].loadComponent).toBeUndefined();
    expect(workspaceBranchEntry()).toBeNull();
    expect(() => injector?.get(NOTE)).toThrow();
    expect(text()).toBe("Notes");

    turn("notes");
    expect(log).toEqual(["start from the plugin", "destroyed", "start from the plugin"]);
    expect(entries()).toHaveLength(1);
    expect(entries()[0].injector?.get(NOTE)).toBe("from the plugin");
    expect(entries()[0].injector).not.toBe(injector);
  });

  it("does not start a plugin that is off, but its texts and its card are there", () => {
    TestBed.inject(TranslateService).setTranslation("en", {});
    turn();
    expect(log).toEqual([]);
    expect(entries().map(({ id }) => id)).toEqual(["notes.tab"]);
    expect(text()).toBe("Notes");
  });

  function mountPanel() {
    const fixture = TestBed.createComponent(DcfHarnessSidePanelTabsComponent);
    const el = fixture.nativeElement as HTMLElement;
    const find = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="harness-right-panel-${id}"]`);
    const step = (): void => {
      TestBed.tick();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    store.patch(store.key(), { open: true });
    step();
    return { fixture, el, find, step, screen: () => el.querySelector("ngx-decaf-test-note")?.textContent };
  }

  it("keeps a dimmed card that opens nothing while the plugin is off from the start", () => {
    turn();
    const { fixture, el, find, step, screen } = mountPanel();
    const card = find("card-notes.tab")!;
    expect(card.getAttribute("aria-disabled")).toBe("true");
    expect(card.querySelector("a")?.getAttribute("href")).toBe("/settings/notes");
    card.click();
    requestRightPanelEntry("notes.tab");
    step();
    expect(screen()).toBeUndefined();
    expect(find("off")).toBeNull();
    expect(el.querySelectorAll('[data-testid="harness-right-panel-panel"]')).toHaveLength(0);
    expect(log).toEqual([]);
    fixture.destroy();
  });

  it("draws the screen with the injector of the plugin, and an open tab waits while the plugin is off", async () => {
    turn("notes");
    const { fixture, find, step, screen } = mountPanel();
    find<HTMLButtonElement>("card-notes.tab")!.click();
    await vi.waitFor(() => {
      step();
      expect(screen()).toBe("from the plugin");
    });

    turn();
    step();
    expect(screen()).toBeUndefined();
    expect(find("tab")?.textContent).toContain("Notes");
    expect(find("off")?.querySelector("a")?.getAttribute("href")).toBe("/settings/notes");
    find("tab")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    step();

    turn("notes");
    step();
    expect(find("off")).toBeNull();
    expect(screen()).toBe("from the plugin");
    expect(log).toEqual(["start from the plugin", "destroyed", "start from the plugin"]);

    turn();
    step();
    find("tab-close")!.click();
    await vi.waitFor(() => {
      step();
      expect(find("tab-close")).toBeNull();
    });
    expect(log.at(-1)).toBe("closed");
    fixture.destroy();
  });
});
