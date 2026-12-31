/**
 * @module harness-skills/ui/components/preferences/spec
 * @summary The skill preferences form drawn alone over a fake transport.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser, NgxRenderingEngine, getNgxToast } from "@decaf-ts/for-angular";
import { of } from "rxjs";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import type { SkillPreferences } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { SKILL_LIBRARY_TRANSPORT } from "../../transport/token";
import { DcfHarnessSkillsPreferencesComponent } from "./preferences.component";

const stored: SkillPreferences = {
  catalogDescriptionMaxLength: 500,
  excludedSkills: ["beta"],
  customRoots: ["/a", "/b"],
  watch: true,
};

let fixture: ComponentFixture<DcfHarnessSkillsPreferencesComponent>;

const find = <T extends Element = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const field = (name: string): HTMLInputElement => find<HTMLInputElement>(`input[name="${name}"]`)!;
const rootInputs = (): HTMLInputElement[] =>
  Array.from(document.querySelectorAll<HTMLInputElement>('[data-testid^="settings-folder-root-"] input'));
const rootInput = (index = 0): HTMLInputElement => rootInputs()[index]!;
const rootButton = (testId: "settings-folder-add" | "settings-folder-remove", index = 0): HTMLButtonElement =>
  document.querySelectorAll<HTMLButtonElement>(`[data-testid="${testId}"] button`)[index]!;
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
/** Lets the save queue and the renderer finish what a gesture started. */
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
};
/** Types into a field and leaves it, as a user does. */
const type = async (name: string, value: string): Promise<void> => {
  const input = field(name);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
};

/** Types into one folder of the custom roots list and leaves it, as a user does. */
const typeRoot = async (index: number, value: string): Promise<void> => {
  const input = rootInput(index);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
};

function makeTransport() {
  return {
    skillPreferences: vi.fn(async (): Promise<SkillPreferences> => stored),
    saveSkillPreferences: vi.fn(async (next: SkillPreferences): Promise<void> => void next),
  };
}

function mount(transport = makeTransport()) {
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
  translate.setTranslation("en", en);
  translate.use("en");
  // The engine keeps the injector of the first screen it drew, destroyed when another spec file drew it.
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  // A real toast of a save is queued and drawn after the test, with an injector already destroyed.
  for (const kind of ["success", "error"] as const) vi.spyOn(getNgxToast(), kind).mockResolvedValue(undefined as never);
  fixture = TestBed.createComponent(DcfHarnessSkillsPreferencesComponent);
  document.body.appendChild(fixture.nativeElement);
  return transport;
}

async function open(transport = makeTransport()) {
  mount(transport);
  await until(() => expect(field("catalogDescriptionMaxLength")).not.toBeNull());
  await until(() => expect(rootInput(0)?.value).toBe("/a"));
  await settle();
  return transport;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessSkillsPreferencesComponent", () => {
  it("C7 draws what is stored and sends nothing unchanged", async () => {
    const transport = await open();

    expect(field("catalogDescriptionMaxLength").value).toBe("500");
    expect(rootInputs().map((input) => input.value)).toEqual(["/a", "/b"]);
    expect(find<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    expect(find('[data-testid="submit-btn"]')).toBeNull();

    await typeRoot(0, "/a");

    expect(transport.saveSkillPreferences).not.toHaveBeenCalled();
    expect(transport.skillPreferences).toHaveBeenCalledTimes(1);
  });

  it("C8 keeps the names switched off meanwhile", async () => {
    const transport = await open();
    transport.skillPreferences.mockResolvedValue({ ...stored, excludedSkills: ["beta", "gamma"] });

    await typeRoot(0, "/x");

    await until(() =>
      expect(transport.saveSkillPreferences).toHaveBeenCalledWith({
        ...stored,
        customRoots: ["/x", "/b"],
        excludedSkills: ["beta", "gamma"],
      })
    );
  });

  it("C9 sends an invalid field with its saved value", async () => {
    const transport = await open();

    await type("catalogDescriptionMaxLength", "1");
    await typeRoot(0, "/x");

    await until(() => expect(transport.saveSkillPreferences).toHaveBeenCalledTimes(1));
    expect(transport.saveSkillPreferences).toHaveBeenCalledWith({ ...stored, customRoots: ["/x", "/b"] });
    expect(field("catalogDescriptionMaxLength").value).toBe("1");
  });

  it("C10 reads again on retry", async () => {
    const transport = makeTransport();
    transport.skillPreferences.mockRejectedValueOnce(new Error("boom"));
    mount(transport);

    await until(() => expect(find('[role="alert"][data-testid="skills-preferences-error"]')?.textContent).toContain("boom"));
    expect(rootInputs()).toHaveLength(0);

    find<HTMLElement>('[data-testid="skills-preferences-retry"] button')!.click();

    await until(() => expect(rootInput(0)?.value).toBe("/a"));
    expect(find('[data-testid="skills-preferences-error"]')).toBeNull();
    expect(transport.skillPreferences).toHaveBeenCalledTimes(2);
    await settle();
  });

  it("C11 sends a refused save again on retry", async () => {
    const transport = await open();
    transport.saveSkillPreferences.mockRejectedValueOnce(new Error("refused"));

    await typeRoot(0, "/x");

    await until(() => expect(find('[role="alert"][data-testid="skills-preferences-error"]')?.textContent).toContain("refused"));
    expect(rootInput(0).value).toBe("/x");

    find<HTMLElement>('[data-testid="skills-preferences-retry"] button')!.click();

    await until(() => expect(transport.saveSkillPreferences).toHaveBeenCalledTimes(2));
    expect(transport.saveSkillPreferences.mock.calls[1]).toEqual(transport.saveSkillPreferences.mock.calls[0]);
    await until(() => expect(find('[data-testid="skills-preferences-error"]')).toBeNull());
  });

  it("adds and removes a custom skill folder", async () => {
    const transport = await open();
    rootButton("settings-folder-add").click();
    await settle();
    expect(rootInputs()).toHaveLength(3);

    await typeRoot(2, "/c");
    await until(() =>
      expect(transport.saveSkillPreferences).toHaveBeenCalledWith({ ...stored, customRoots: ["/a", "/b", "/c"] })
    );

    rootButton("settings-folder-remove", 1).click();
    await settle();
    expect(rootInputs().map((input) => input.value)).toEqual(["/a", "/c"]);
    await until(() =>
      expect(transport.saveSkillPreferences).toHaveBeenLastCalledWith({ ...stored, customRoots: ["/a", "/c"] })
    );
  });
});
