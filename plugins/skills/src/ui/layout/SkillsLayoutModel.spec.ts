/**
 * @module harness-skills/ui/layout/SkillsLayoutModel.spec
 * @summary The skills screen drawn for real from its layout model.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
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
    skillPreferences: vi.fn(async () => saved),
    saveSkillPreferences: vi.fn(async (next: typeof stored) => void (saved = next)),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: SKILL_LIBRARY_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  const Layout = await new SkillsPlugin().layout();
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(find('input[name="customRoots"]')).not.toBeNull());
  await until(() => expect(find('[data-testid="skills-row"]')).not.toBeNull());
  await settle();
  return transport;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("skills section of the settings", () => {
  it("draws the title over the preferences and the list, and saves keeping the switched-off names", async () => {
    const transport = await open();
    const frames = [...document.querySelectorAll("section.border")];
    expect(frames).toHaveLength(2);
    expect(frames[0].querySelector('[data-testid="crud-form"]')).not.toBeNull();
    expect(frames[1].querySelector('[data-testid="skills-row"]')).not.toBeNull();
    expect(find('[role="heading"][aria-level="1"]')!.textContent).toContain("Skills");
    expect(find<HTMLInputElement>('input[name="customRoots"]')!.value).toBe("/a, /b");
    expect(document.body.textContent).not.toContain("settings.");

    // Saving, in the same screen: the library engine keeps the injector of the first one it drew.
    const roots = find<HTMLInputElement>('input[name="customRoots"]')!;
    roots.value = "/x, /y,";
    roots.dispatchEvent(new Event("input", { bubbles: true }));
    roots.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    find<HTMLElement>('[data-testid="submit-btn"] button')!.click();
    await until(() =>
      expect(transport.saveSkillPreferences).toHaveBeenCalledWith({ ...stored, customRoots: ["/x", "/y"] })
    );
    // Let the form drawn again from the saved values finish before the screen goes.
    await until(() => expect(find<HTMLInputElement>('input[name="customRoots"]')?.value).toBe("/x, /y"));
    await settle();
  });
});
