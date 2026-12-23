import { Component, DestroyRef, InjectionToken, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import {
  DcfHarnessRightPanelStateService,
  HarnessPreferencesService,
  HarnessRightPanelComponent,
  WorkspaceService,
  rightPanelEntries,
  setActivePlugins,
  workspaceBranchEntry,
} from "@harness/ui";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessPlugin } from "./plugin";
import { provideHarnessPlugins } from "./provide";

const NOTE = new InjectionToken<string>("NOTE");
const log: string[] = [];

/** A screen that needs a provider of its plugin and one of the application. */
@Component({ selector: "ngx-decaf-test-note", template: "{{ note }}{{ page ? '' : ' alone' }}" })
class NoteScreen {
  readonly note = inject(NOTE);
  readonly page = inject(WorkspaceService);
}

@panel({ id: "notes.tab", pluginId: "notes", slot: "sidebar.right.pane.tab", title: "notes.title", component: "NoteScreen" })
class NotePanel {
  static readonly components = { NoteScreen: async () => NoteScreen };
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
    log.push(`start ${inject(NOTE)}`);
    inject(DestroyRef).onDestroy(() => log.push("destroyed"));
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
        {
          provide: WorkspaceService,
          useValue: { activeSessionId: signal(null), activeWorkspaceId: signal(null), activeWorkspace: signal(null) },
        },
        { provide: HarnessPreferencesService, useValue: { workspace: signal({ defaultEditor: "" }) } },
        provideHarnessPlugins([new NotesPlugin()]),
      ],
    });
  });
  afterEach(() => setActivePlugins(null));

  const turn = (...ids: string[]): void => {
    setActivePlugins(ids);
    TestBed.tick();
  };
  const text = () => TestBed.inject(TranslateService).instant("notes.title");

  it("turns a plugin on, off and on again, and undoes all but its texts", () => {
    TestBed.inject(TranslateService).setTranslation("en", {});
    turn("notes");
    expect(log).toEqual(["start from the plugin"]);
    // The slot without a host is not an entry of any other.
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
    expect(entries()).toEqual([]);
    expect(workspaceBranchEntry()).toBeNull();
    expect(() => injector?.get(NOTE)).toThrow();
    expect(text()).toBe("Notes");

    turn("notes");
    expect(log).toEqual(["start from the plugin", "destroyed", "start from the plugin"]);
    expect(entries()).toHaveLength(1);
    expect(entries()[0].injector).not.toBe(injector);
  });

  it("does not start a plugin that is off, but its texts are there", () => {
    TestBed.inject(TranslateService).setTranslation("en", {});
    turn();
    expect(log).toEqual([]);
    expect(entries()).toEqual([]);
    expect(text()).toBe("Notes");
  });

  it("draws the screen of a plugin with the injector of the plugin", async () => {
    turn("notes");
    const fixture = TestBed.createComponent(HarnessRightPanelComponent);
    fixture.detectChanges();
    const store = TestBed.inject(DcfHarnessRightPanelStateService);
    store.patch(store.key(), { open: true });
    TestBed.tick();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('[data-testid="harness-right-panel-card-notes.tab"]')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector("ngx-decaf-test-note")?.textContent).toBe("from the plugin");
    });
    turn();
    fixture.detectChanges();
    expect(el.querySelector("ngx-decaf-test-note")).toBeNull();
    turn("notes");
    fixture.detectChanges();
    expect(el.querySelector("ngx-decaf-test-note")?.textContent).toBe("from the plugin");
    fixture.destroy();
  });
});
