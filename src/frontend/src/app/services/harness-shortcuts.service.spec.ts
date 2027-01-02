/**
 * @module app/services/harness-shortcuts.service.spec
 * @summary The shortcuts registry: a changed key works and the old one does not, a conflict is
 * refused with the other action, and a plugin that turns off takes its shortcuts away.
 */
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfDialogComponent } from "@decaf-ts/for-angular";
import { HARNESS_SHORTCUTS, shortcutDefaults, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import type { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { HarnessShortcutsService } from "./harness-shortcuts.service";
import { detectEnvironment } from "../runtime/shortcuts";

@Component({ selector: "test-shortcuts-host", standalone: true, template: "" })
class ShortcutsHost {}

@Component({
  selector: "test-shortcuts-dialog-host",
  standalone: true,
  imports: [DcfDialogComponent],
  template: `
    <ngx-decaf-dialog [open]="open()" title="Question" (openChange)="open.set($event)">
      <p>Body</p>
    </ngx-decaf-dialog>
  `,
})
class ShortcutsDialogHost {
  readonly open = signal(true);
}

const press = (init: KeyboardEventInit): KeyboardEvent =>
  new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });

describe("HarnessShortcutsService", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setActivePlugins(null);
  });

  afterEach(() => {
    window.localStorage.clear();
    setActivePlugins(null);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function setup(): HarnessShortcutsService {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    return TestBed.inject(HarnessShortcutsService);
  }

  async function ready(service: HarnessShortcutsService, id: string, binding: { code: string; modifiers: ("control" | "alt")[] }): Promise<void> {
    await vi.waitFor(async () => {
      const result = await service.change(id, binding);
      expect(result.ok).toBe(true);
    });
  }

  it("a changed key works and the old one does not", async () => {
    const service = setup();
    const run = vi.fn();
    const dispose = service.register({
      id: "test.one",
      title: "shortcuts.actions.filesOpen",
      group: "shortcuts.groups.files",
      defaults: shortcutDefaults("KeyP", ["primary"]),
      run,
    });
    await vi.waitFor(() => expect(service.rows().some((row) => row.id === "test.one")).toBe(true));
    await ready(service, "test.one", { code: "KeyM", modifiers: ["control", "alt"] });

    window.dispatchEvent(press({ code: "KeyP", key: "p", ctrlKey: true }));
    expect(run).not.toHaveBeenCalled();
    window.dispatchEvent(press({ code: "KeyM", key: "m", ctrlKey: true, altKey: true }));
    expect(run).toHaveBeenCalledOnce();
    expect(service.rows().find((row) => row.id === "test.one")?.modified).toBe(true);
    const reset = await service.reset("test.one");
    expect(reset.ok).toBe(true);
    dispose();
  });

  it("matches the typed bracket character for a default binding on another physical key", async () => {
    const service = setup();
    service.register({
      id: "app.expandPanel",
      title: "shortcuts.actions.expandPanel",
      group: "shortcuts.groups.general",
      defaults: shortcutDefaults("BracketRight", ["control", "shift"]),
    });
    await vi.waitFor(() => expect(service.rows().some((row) => row.id === "app.expandPanel")).toBe(true));
    expect(service.matches("app.expandPanel", press({ code: "IntlRo", key: "]", ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(service.matches("app.expandPanel", press({ code: "IntlRo", key: "}", ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(service.matches("app.expandPanel", press({ code: "IntlRo", key: "]", ctrlKey: true }))).toBe(false);
  });

  it("does not match a stored key that has an issue or a conflict", async () => {
    const env = detectEnvironment(document, navigator);
    window.localStorage.setItem(
      "harness.keybindings.v1",
      JSON.stringify({
        schemaVersion: 2,
        profiles: {
          [`${env.runtime}:${env.platform}`]: {
            "test.one": { code: "KeyC", modifiers: ["control"] },
            "test.a": { code: "KeyM", modifiers: ["control", "alt"] },
            "test.b": { code: "KeyM", modifiers: ["control", "alt"] },
          },
        },
      })
    );
    const service = setup();
    service.register({
      id: "test.one",
      title: "shortcuts.actions.filesOpen",
      group: "shortcuts.groups.files",
      defaults: shortcutDefaults("KeyP", ["primary"]),
      run: vi.fn(),
    });
    service.register({
      id: "test.a",
      title: "shortcuts.actions.workspaceSearch",
      group: "shortcuts.groups.workspace",
      defaults: shortcutDefaults("KeyJ", ["primary", "alt"]),
      run: vi.fn(),
    });
    service.register({
      id: "test.b",
      title: "shortcuts.actions.workspaceNewConversation",
      group: "shortcuts.groups.workspace",
      defaults: shortcutDefaults("KeyL", ["primary", "alt"]),
      run: vi.fn(),
    });
    await vi.waitFor(() => expect(service.rows().find((row) => row.id === "test.one")?.issue).toBe("reserved"));
    await vi.waitFor(() => expect(service.rows().find((row) => row.id === "test.a")?.conflicts).toContain("test.b"));
    expect(service.matches("test.one", press({ code: "KeyC", key: "c", ctrlKey: true }))).toBe(false);
    expect(service.matches("test.a", press({ code: "KeyM", key: "m", ctrlKey: true, altKey: true }))).toBe(false);
  });

  it("refuses a conflicting key with the id and name of the other action", async () => {
    const service = setup();
    service.register({
      id: "test.a",
      title: "shortcuts.actions.filesOpen",
      group: "shortcuts.groups.files",
      defaults: shortcutDefaults("KeyP", ["primary"]),
      run: vi.fn(),
    });
    service.register({
      id: "test.b",
      title: "shortcuts.actions.workspaceSearch",
      group: "shortcuts.groups.workspace",
      defaults: shortcutDefaults("KeyK", ["primary"]),
      run: vi.fn(),
    });
    await vi.waitFor(() => expect(service.rows()).toHaveLength(2));
    // Wait for the stored snapshot to be ready before editing.
    await vi.waitFor(async () => {
      const probe = await service.change("test.a", { code: "KeyP", modifiers: ["control"] });
      if (!probe.ok) throw new Error("not ready");
    }).catch(() => undefined);
    await service.reset("test.a");
    const result = await service.change("test.a", { code: "KeyK", modifiers: ["control"] });
    expect(result.ok).toBe(false);
    expect(result.conflicts).toEqual(["test.b"]);
    const other = service.rows().find((row) => row.id === "test.b")!;
    expect(other.title).toBe("shortcuts.actions.workspaceSearch");
    expect(service.rows().find((row) => row.id === "test.a")?.modified).toBe(false);
  });

  it("finds a fixed row by the keys it shows and refuses a reserved key with its reason", async () => {
    const service = setup();
    service.register({
      id: "voice.dictate",
      title: "shortcuts.actions.voiceDictate",
      group: "shortcuts.groups.voice",
      fixed: [{ code: "F8", modifiers: [] }],
      keys: ["F8"],
    });
    service.register({
      id: "chat.alternateSend",
      title: "shortcuts.actions.chatAlternateSend",
      group: "shortcuts.groups.chat",
      fixed: [{ code: "Enter", modifiers: ["primary"] }],
    });
    service.register({
      id: "test.one",
      title: "shortcuts.actions.filesOpen",
      group: "shortcuts.groups.files",
      defaults: shortcutDefaults("KeyP", ["primary"]),
      run: vi.fn(),
    });
    await vi.waitFor(() => expect(service.rows()).toHaveLength(3));
    expect(service.rowFor(press({ code: "F8", key: "F8" }))).toBe("voice.dictate");
    expect(service.rowFor(press({ code: "Enter", key: "Enter", ctrlKey: true }))).toBe("chat.alternateSend");
    await vi.waitFor(async () => {
      const result = await service.change("test.one", { code: "KeyC", modifiers: ["control"] });
      expect(result).toMatchObject({ ok: false, status: "conflict", issue: "reserved" });
    });
  });

  it("blocks a page shortcut while a dialog is open and lets it run after the dialog closes", async () => {
    TestBed.configureTestingModule({
      imports: [ShortcutsDialogHost],
      providers: [provideTranslateService()],
    });
    const service = TestBed.inject(HarnessShortcutsService);
    const run = vi.fn();
    const dispose = service.register({
      id: "test.dialog",
      title: "shortcuts.actions.filesOpen",
      group: "shortcuts.groups.files",
      defaults: shortcutDefaults("KeyP", ["primary"]),
      run,
    });
    const fixture = TestBed.createComponent(ShortcutsDialogHost);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await vi.waitFor(() => expect(service.rows().some((row) => row.id === "test.dialog")).toBe(true));
      expect(document.querySelector('[role="dialog"]')).not.toBeNull();
      window.dispatchEvent(press({ code: "KeyP", key: "p", ctrlKey: true }));
      expect(run).not.toHaveBeenCalled();

      fixture.componentInstance.open.set(false);
      fixture.detectChanges();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      window.dispatchEvent(press({ code: "KeyP", key: "p", ctrlKey: true }));
      expect(run).toHaveBeenCalledOnce();
    } finally {
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      dispose();
    }
  });

  it("a plugin off takes its shortcuts away and they do nothing", async () => {
    const run = vi.fn();
    const plugin = {
      id: "fake",
      panels: [],
      components: [],
      providers: [],
      texts: {},
      connection: { own: false },
      shortcuts: [
        {
          id: "fake.do",
          title: "shortcuts.actions.filesOpen",
          group: "shortcuts.groups.files",
          defaults: shortcutDefaults("KeyL", ["primary", "alt"]),
          run,
        },
      ],
      start() {},
      page() {},
    } as unknown as HarnessPlugin;
    TestBed.configureTestingModule({
      imports: [ShortcutsHost],
      providers: [
        provideTranslateService(),
        provideHarnessPlugins([plugin], true),
        { provide: HARNESS_SHORTCUTS, useExisting: HarnessShortcutsService },
      ],
    });
    setActivePlugins(["fake"]);
    TestBed.createComponent(ShortcutsHost);
    TestBed.tick();
    const service = TestBed.inject(HarnessShortcutsService);
    await vi.waitFor(() => expect(service.rows().some((row) => row.id === "fake.do")).toBe(true));
    await vi.waitFor(async () => {
      const probe = await service.change("fake.do", { code: "KeyL", modifiers: ["control", "alt"] });
      if (!probe.ok) throw new Error("not ready");
    }).catch(() => undefined);
    window.dispatchEvent(press({ code: "KeyL", key: "l", ctrlKey: true, altKey: true }));
    expect(run).toHaveBeenCalledOnce();

    setActivePlugins([]);
    TestBed.tick();
    await vi.waitFor(() => expect(service.rows().some((row) => row.id === "fake.do")).toBe(false));
    window.dispatchEvent(press({ code: "KeyL", key: "l", ctrlKey: true, altKey: true }));
    expect(run).toHaveBeenCalledOnce();
  });
});
