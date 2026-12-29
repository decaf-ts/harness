/**
 * @module harness-core/ui/layout/ShortcutsLayoutModel.spec
 * @summary The Keyboard shortcuts section drawn for real from its layout model, driven as a user does.
 */
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HARNESS_SHORTCUTS,
  type HarnessShortcutEditResult,
  type HarnessShortcutRow,
  type HarnessShortcuts,
} from "../common";
import { harnessSettingsListActionClass } from "../helpers/section-parts";
import en from "../i18n/en.json";
import { ShortcutsLayoutModel } from "./ShortcutsLayoutModel";

let fixture: ComponentFixture<DcfRendererComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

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

let rows: ReturnType<typeof signal<readonly HarnessShortcutRow[]>>;
let resetAll: ReturnType<typeof vi.fn>;
let fake: HarnessShortcuts;

function makeShortcuts(): void {
  rows = signal<readonly HarnessShortcutRow[]>([
    row({ id: "files.open", title: en.shortcuts.actions.filesOpen, group: "shortcuts.groups.files" }),
    row({ id: "workspace.search", title: en.shortcuts.actions.workspaceSearch, modified: true, keys: ["Ctrl", "K"] }),
    row({ id: "chat.send", title: en.shortcuts.actions.chatSend, group: "shortcuts.groups.chat", keys: ["Enter"], fixed: true }),
  ]);
  resetAll = vi.fn(async () => ({ ok: true }));
  fake = {
    rows: rows.asReadonly(),
    platform: signal("linux"),
    browserOnly: true,
    register: () => () => undefined,
    change: vi.fn(async (): Promise<HarnessShortcutEditResult> => ({ ok: true })),
    reset: vi.fn(async () => ({ ok: true })),
    resetAll,
    keysOf: () => [],
    matches: () => false,
    rowFor: vi.fn(() => null),
    recording: vi.fn(async () => undefined),
  } as unknown as HarnessShortcuts;
}

async function open(): Promise<void> {
  makeShortcuts();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HARNESS_SHORTCUTS, useValue: fake },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new ShortcutsLayoutModel());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(byId("shortcuts-group-2")).not.toBeNull());
  await settle();
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("keyboard shortcuts section of the settings", () => {
  it("draws the title, Restore all and one card for each owner", async () => {
    await open();
    const title = find('[role="heading"][aria-level="1"]')!;
    const restore = all("button").find((button) => button.textContent!.trim() === "Restore all")!;
    expect(title.textContent).toContain("Keyboard shortcuts");
    expect(restore).toBeTruthy();
    expect(byId("shortcuts-group-0")!.textContent).toContain("Files");
    expect(byId("shortcuts-group-1")!.textContent).toContain("Workspace");
    expect(byId("shortcuts-group-2")!.textContent).toContain("Conversation");
    restore.click();
    await until(() => expect(resetAll).toHaveBeenCalledOnce());
  });

  it("gives the title the remaining width and the button its own size", async () => {
    await open();
    const title = find('[role="heading"][aria-level="1"]')!;
    const restore = all("button").find((button) => button.textContent!.trim() === "Restore all")!;
    // The classNames written down before `harnessSettingsHeading`; equal after it, except the class that
    // `harnessSettingsHeading.secondary` adds to hide a button behind a second tab, which this page never has.
    expect(title.closest("ngx-decaf-col")!.className).toBe("dcf-first-column dcf-width-expand@m");
    expect(restore.closest("ngx-decaf-col")!.className).toBe("dcf-width-auto@m");
    const hide = harnessSettingsListActionClass;
    expect(title.className).toBe("dark:text-white font-bold mb-2 text-gray-900 text-xl tracking-tight");
    expect(restore.className.split(/\s+/).filter((name) => name !== hide).join(" ")).toBe(
      "bg-transparent border border-primary-500 cursor-pointer dark:border-primary-300 dark:focus-visible:ring-offset-gray-900 dark:focus-visible:ring-primary-tint dark:hover:bg-primary-500/10 dark:text-primary-300 dcf-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-500 font-medium forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid gap-2 h-[calc(var(--dcf-control-height)-0.5rem)] hover:bg-primary-50 inline-flex items-center justify-center motion-reduce:transition-none px-3 rounded-lg text-primary-500 text-xs transition-colors"
    );
    expect(restore.className.split(/\s+/)).toContain(hide);
  });
});
