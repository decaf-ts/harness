/**
 * @module harness-skills/ui/layout/SkillsLayoutModel.spec
 * @summary The skills screen drawn for real from its layout model.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { of } from "rxjs";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import { SkillsPlugin } from "../plugin";
import { SKILL_LIBRARY_TRANSPORT } from "../transport/token";

const stored = { catalogDescriptionMaxLength: 500, excludedSkills: ["beta"], customRoots: ["/a", "/b"], watch: true };

let fixture: ComponentFixture<DcfRendererComponent>;

const find = <T extends Element = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

/** Lets the parts the renderer still draws finish, so none is drawn after the screen is destroyed. */
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
};

async function open() {
  let saved = { ...stored };
  const transport = {
    skillLibrary: vi.fn().mockResolvedValue([
      { name: "alpha", dir: "alpha", description: "Does alpha.", enabled: true, path: "/s/alpha", content: "A" },
    ]),
    refreshSkillLibrary: vi.fn(async () => transport.skillLibrary()),
    scanSkillImports: vi.fn().mockResolvedValue([]),
    skillPreferences: vi.fn(async () => saved),
    saveSkillPreferences: vi.fn(async (next: typeof stored) => void (saved = next)),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: SKILL_LIBRARY_TRANSPORT, useValue: transport },
      { provide: HarnessUiApi, useValue: { hostDirectoryPickAvailable: () => of({ available: false }) } },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", {
    ...en,
    settings: {
      ...en.settings,
      item: { addFolder: "Add folder", removeFolder: "Remove folder {path}" },
    },
    component: { folder_input: { field: "Folder field" } },
  });
  translate.use("en");
  const Layout = await new SkillsPlugin().layout();
  // The engine keeps the injector of the first screen it drew, destroyed when another spec file drew it: the toast needs a live one.
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(find('[data-testid="settings-folder-root-0"] input')).not.toBeNull());
  await until(() => expect(find('[data-testid="skills-row"]')).not.toBeNull());
  await settle();
  return transport;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("skills section of the settings", () => {
  it("draws the title line, then the list and the preferences as tabs, and saves keeping the switched-off names", async () => {
    const transport = await open();
    const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
    const button = (name: string): HTMLButtonElement =>
      all("button").find((item) => (item.textContent!.trim() || item.getAttribute("aria-label")) === name) as HTMLButtonElement;
    const title = find('[role="heading"][aria-level="1"]')!;
    expect(title.textContent).toContain("Skills");
    for (const part of [title, button("Import"), button("Scan again")]) expect(part.closest('[role="tabpanel"]')).toBeNull();
    expect(all('[role="tab"]').map((tab) => tab.textContent!.trim())).toEqual(["Installed", "Settings"]);
    expect(all('[role="tab"]')[0].getAttribute("aria-selected")).toBe("true");
    const [list, preferences] = all('[role="tabpanel"]');
    expect(list.querySelector('.dcf-card ion-list [data-testid="skills-row"]')).not.toBeNull();
    expect(preferences.querySelector('.dcf-card [data-testid="crud-form"]')).not.toBeNull();
    expect(all("section.border")).toHaveLength(0);
    expect(find<HTMLInputElement>('[data-testid="settings-folder-root-0"] input')!.value).toBe("/a");
    expect(find<HTMLInputElement>('[data-testid="settings-folder-root-1"] input')!.value).toBe("/b");
    expect(document.body.textContent).not.toContain("settings.");

    const count = (): string => list.querySelector("ngx-decaf-card-description")!.textContent!.trim();
    const search = list.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(search.getAttribute("aria-label")).toBe("Search skills by title…");
    expect(count()).toBe("Installed 1");
    for (const [text, shown] of [["zzz", "Installed 0"], ["", "Installed 1"]]) {
      search.value = text;
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await until(() => expect(count()).toBe(shown));
    }
    button("Import").click();
    await until(() => expect(find('[data-testid="skills-import-dialog"]')).not.toBeNull());
    expect(transport.scanSkillImports).toHaveBeenCalledOnce();
    find<HTMLElement>('[data-testid="dialog-controls"] button:last-of-type')?.click();
    button("Scan again").click();
    await until(() => expect(transport.refreshSkillLibrary).toHaveBeenCalledOnce());

    // Saving, in the same screen: the library engine keeps the injector of the first one it drew.
    const roots = find<HTMLInputElement>('[data-testid="settings-folder-root-0"] input')!;
    roots.value = "/x";
    roots.dispatchEvent(new Event("input", { bubbles: true }));
    roots.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    expect(find('[data-testid="submit-btn"]')).toBeNull();
    await until(() =>
      expect(transport.saveSkillPreferences).toHaveBeenCalledWith({ ...stored, customRoots: ["/x", "/b"] })
    );
    // The form is not drawn again after a save: what is in the field stays.
    expect(find<HTMLInputElement>('[data-testid="settings-folder-root-0"] input')).toBe(roots);
    await settle();
  });
});
