/**
 * @module harness-core/ui/components/shortcuts/shortcuts.component.spec
 * @summary The Keyboard shortcuts section: the cards by owner, the keys, the search by name and by
 * keys, Change with Escape and conflicts, Restore, Restore all and fixed rows.
 */
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { TranslateParser, TranslateService, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HARNESS_SHORTCUTS,
  type HarnessShortcutEditResult,
  type HarnessShortcutRow,
  type HarnessShortcuts,
} from "../../common";
import en from "../../../../../../src/frontend/src/assets/i18n/en.json";
import { DcfHarnessShortcutsComponent } from "./shortcuts.component";
import { ShortcutsHeadingHandler } from "../../handlers/shortcuts-heading.handler";

describe("DcfHarnessShortcutsComponent", () => {
  let fixture: ComponentFixture<DcfHarnessShortcutsComponent>;
  let rows: ReturnType<typeof signal<readonly HarnessShortcutRow[]>>;
  let change: ReturnType<typeof vi.fn>;
  let reset: ReturnType<typeof vi.fn>;
  let resetAll: ReturnType<typeof vi.fn>;
  let rowFor: ReturnType<typeof vi.fn>;
  let recording: ReturnType<typeof vi.fn>;
  let fake: HarnessShortcuts;

  const row = (over: Partial<HarnessShortcutRow> & { id: string }): HarnessShortcutRow => ({
    title: over.id,
    group: "shortcuts.groups.workspace",
    keys: ["Ctrl", "P"],
    fixed: false,
    modified: false,
    conflicts: [],
    conflictNames: [],
    issue: null,
    ...over,
  });

  beforeEach(() => {
    rows = signal<readonly HarnessShortcutRow[]>([
      row({ id: "files.open", title: en.shortcuts.actions.filesOpen, group: "shortcuts.groups.files" }),
      row({ id: "workspace.search", title: en.shortcuts.actions.workspaceSearch, modified: true, keys: ["Ctrl", "K"] }),
      row({ id: "chat.send", title: en.shortcuts.actions.chatSend, group: "shortcuts.groups.chat", keys: ["Enter"], fixed: true }),
    ]);
    change = vi.fn(async (): Promise<HarnessShortcutEditResult> => ({ ok: true }));
    reset = vi.fn(async () => ({ ok: true }));
    resetAll = vi.fn(async () => ({ ok: true }));
    rowFor = vi.fn(() => null);
    recording = vi.fn(async () => undefined);
    fake = {
      rows: rows.asReadonly(),
      platform: signal("linux"),
      browserOnly: true,
      register: () => () => undefined,
      change,
      reset,
      resetAll,
      keysOf: () => [],
      matches: () => false,
      rowFor,
      recording,
    } as unknown as HarnessShortcuts;
    TestBed.configureTestingModule({
      imports: [DcfHarnessShortcutsComponent],
      providers: [
        { provide: HARNESS_SHORTCUTS, useValue: fake },
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    fixture = TestBed.createComponent(DcfHarnessShortcutsComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => root().querySelector(`[data-testid="${id}"]`);
  const all = (id: string): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const rowOf = (id: string): HTMLElement =>
    all("shortcuts-row").find((node) => node.getAttribute("data-shortcut-id") === id)!;

  it("lists one card for each owner, the keys of each row and fixed rows without a button", () => {
    expect(byTestId("shortcuts-group-0")?.tagName.toLowerCase()).toBe("ngx-decaf-harness-settings-card");
    expect(byTestId("shortcuts-group-0")?.textContent).toContain(en.shortcuts.groups.files);
    expect(byTestId("shortcuts-group-1")?.textContent).toContain(en.shortcuts.groups.workspace);
    expect(byTestId("shortcuts-group-2")?.textContent).toContain(en.shortcuts.groups.chat);
    expect(rowOf("files.open").querySelectorAll('[data-testid="settings-item"]')).toHaveLength(1);
    expect(rowOf("files.open").textContent).toContain("Ctrl");
    expect(rowOf("chat.send").querySelector('[data-testid="shortcuts-fixed"]')).not.toBeNull();
    expect(rowOf("chat.send").querySelector('[data-testid="shortcuts-change"]')).toBeNull();
    expect(rowOf("workspace.search").querySelector('[data-testid="shortcuts-restore"]')).not.toBeNull();
    expect(rowOf("files.open").querySelector('[data-testid="shortcuts-restore"]')).toBeNull();
    expect(byTestId("shortcuts-browser-only")).not.toBeNull();
    expect(rowOf("files.open").querySelector('[data-testid="shortcuts-change"] button')?.getAttribute("aria-label")).toContain(
      en.shortcuts.actions.filesOpen
    );
    expect(rowOf("workspace.search").querySelector('[data-testid="shortcuts-restore"] button')?.getAttribute("aria-label")).toContain(
      en.shortcuts.actions.workspaceSearch
    );
  });

  it("searches by name and by pressing the keys", () => {
    const input = byTestId("shortcuts-search")!.querySelector("input")!;
    expect(input.getAttribute("aria-label")).toBeTruthy();
    input.value = "search";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(all("shortcuts-row").map((node) => node.getAttribute("data-shortcut-id"))).toEqual(["workspace.search"]);
    rowFor.mockReturnValue("files.open");
    input.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyP", ctrlKey: true, bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(rowFor).toHaveBeenCalled();
    expect(all("shortcuts-row").map((node) => node.getAttribute("data-shortcut-id"))).toEqual(["files.open"]);
    input.value = "zzz";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(byTestId("shortcuts-empty")).not.toBeNull();
  });

  it("records the next keys on Change and sends them to the registry", async () => {
    const changeButton = rowOf("files.open").querySelector<HTMLElement>('[data-testid="shortcuts-change"] button')!;
    changeButton.click();
    fixture.detectChanges();
    expect(rowOf("files.open").querySelector('[data-testid="shortcuts-recording"]')).not.toBeNull();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "KeyM", ctrlKey: true, altKey: true, bubbles: true, cancelable: true })
    );
    await vi.waitFor(() =>
      expect(change).toHaveBeenCalledWith("files.open", { code: "KeyM", modifiers: ["control", "alt"] })
    );
    fixture.detectChanges();
    expect(rowOf("files.open").querySelector('[data-testid="shortcuts-recording"]')).toBeNull();
  });

  it("cancels the recording on Escape without saving", () => {
    rowOf("files.open").querySelector<HTMLElement>('[data-testid="shortcuts-change"] button')!.click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(change).not.toHaveBeenCalled();
    expect(rowOf("files.open").querySelector('[data-testid="shortcuts-recording"]')).toBeNull();
  });

  it("stops recording once and leaves no listener when the page closes", () => {
    rowOf("files.open").querySelector<HTMLElement>('[data-testid="shortcuts-change"] button')!.click();
    fixture.detectChanges();
    expect(recording).toHaveBeenCalledWith(true);
    fixture.destroy();
    expect(recording.mock.calls.filter(([active]) => active === false)).toHaveLength(1);
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "KeyM", ctrlKey: true, altKey: true, bubbles: true, cancelable: true })
    );
    expect(change).not.toHaveBeenCalled();
  });

  it("refuses a conflicting key with the name of the other action and does not save it", async () => {
    change.mockResolvedValueOnce({ ok: false, conflicts: ["workspace.search"] });
    fixture.detectChanges();
    rowOf("files.open").querySelector<HTMLElement>('[data-testid="shortcuts-change"] button')!.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyK", ctrlKey: true, bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(rowOf("files.open").querySelector('[data-testid="shortcuts-row-error"]')).not.toBeNull()
    );
    const message = rowOf("files.open").querySelector('[data-testid="shortcuts-row-error"]')!.textContent!;
    expect(message).toBe(`Already used by ${en.shortcuts.actions.workspaceSearch}`);
  });

  it("restores one row and every row", async () => {
    rowOf("workspace.search").querySelector<HTMLElement>('[data-testid="shortcuts-restore"] button')!.click();
    await vi.waitFor(() => expect(reset).toHaveBeenCalledWith("workspace.search"));
    ShortcutsHeadingHandler.state = fixture.componentInstance;
    new ShortcutsHeadingHandler().handleClick(undefined, undefined, "right");
    await vi.waitFor(() => expect(resetAll).toHaveBeenCalledOnce());
  });

  it("announces the recording with Escape cancelling", () => {
    rowOf("files.open").querySelector<HTMLElement>('[data-testid="shortcuts-change"] button')!.click();
    fixture.detectChanges();
    const recording = rowOf("files.open").querySelector('[data-testid="shortcuts-recording"]')!;
    expect(recording.getAttribute("role")).toBe("status");
    expect(recording.textContent).toContain(en.shortcuts.recording);
    expect(recording.textContent).toContain(en.shortcuts.cancel);
  });

  it("says why a change, a restore or Restore all could not be saved", async () => {
    change.mockResolvedValueOnce({ ok: false, status: "write-failed" });
    rowOf("files.open").querySelector<HTMLElement>('[data-testid="shortcuts-change"] button')!.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyM", ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(rowOf("files.open").querySelector('[data-testid="shortcuts-row-error"]')?.textContent).toBe(
        en.shortcuts.errors.writeFailed
      )
    );
    change.mockResolvedValueOnce({ ok: false, status: "conflict", issue: "reserved" });
    rowOf("files.open").querySelector<HTMLElement>('[data-testid="shortcuts-change"] button')!.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyC", ctrlKey: true, bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(rowOf("files.open").querySelector('[data-testid="shortcuts-row-error"]')?.textContent).toBe(
        en.shortcuts.issues.reserved
      )
    );
    reset.mockResolvedValueOnce({ ok: false, status: "stale" });
    rowOf("workspace.search").querySelector<HTMLElement>('[data-testid="shortcuts-restore"] button')!.click();
    await vi.waitFor(() =>
      expect(rowOf("workspace.search").querySelector('[data-testid="shortcuts-row-error"]')?.textContent).toBe(
        en.shortcuts.errors.stale
      )
    );
    resetAll.mockResolvedValueOnce({ ok: false, status: "write-failed" });
    await fixture.componentInstance.resetAll();
    fixture.detectChanges();
    expect(byTestId("shortcuts-page-error")?.textContent).toBe(en.shortcuts.errors.writeFailed);
  });
});
