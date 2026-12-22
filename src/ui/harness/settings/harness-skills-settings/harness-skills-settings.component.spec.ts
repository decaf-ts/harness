import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import {
  provideTranslateParser,
  provideTranslateService,
  TranslateService,
} from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import type { SkillLibraryRow } from "@decaf-ts/harness/shared";
import EN from "../../../../frontend/src/assets/i18n/en.json";
import { DcfHarnessSkillsSettingsComponent } from "./harness-skills-settings.component";

const row = (name: string, extra: Partial<SkillLibraryRow> = {}): SkillLibraryRow => ({
  name,
  dir: name,
  description: `Does ${name}.`,
  enabled: true,
  path: `/skills/${name}/SKILL.md`,
  content: `${name} BODY`,
  ...extra,
});

const preferences = {
  catalogDescriptionMaxLength: 500,
  excludedSkills: ["beta"],
  customRoots: ["/a", "/b"],
  watch: true,
};

function makeTransport(rows = [row("alpha"), row("beta", { enabled: false })]) {
  return {
    skillLibrary: vi.fn().mockResolvedValue(rows),
    refreshSkillLibrary: vi.fn().mockResolvedValue(rows),
    consolidateSkillLibrary: vi.fn().mockResolvedValue([]),
    scanSkillImports: vi.fn().mockResolvedValue([
      {
        id: "claude-code",
        dir: "/home/u/.claude/skills",
        installed: true,
        candidates: [
          { path: "/c/one", name: "one", description: "One", importable: true },
          { path: "/c/two", name: "two", description: "Two", importable: false, skipReason: "sameNameExists" },
        ],
      },
      { id: "codex", dir: "/home/u/.codex/skills", installed: false, candidates: [] },
    ]),
    importSkills: vi.fn().mockResolvedValue({
      results: [{ path: "/c/one", name: "one", status: "imported" }],
      rows,
    }),
    skillPreferences: vi.fn().mockResolvedValue(preferences),
    saveSkillPreferences: vi.fn().mockResolvedValue(undefined),
  };
}

const fixtures: ComponentFixture<DcfHarnessSkillsSettingsComponent>[] = [];

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
}

async function mount(transport = makeTransport()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.use("en");
  const fixture = TestBed.createComponent(DcfHarnessSkillsSettingsComponent);
  fixtures.push(fixture);
  fixture.componentRef.setInput("transport", transport);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const click = async (target: HTMLElement | null) => {
    (target?.querySelector<HTMLElement>("button, input") ?? target)?.click();
    await settle(fixture);
  };
  return { fixture, component: fixture.componentInstance, transport, q, all, click };
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.destroy();
});

describe("DcfHarnessSkillsSettingsComponent", () => {
  it("lists the skills with their state and filters by name", async () => {
    const view = await mount();

    expect(view.all("skills-row").map((item) => item.dataset["skill"])).toEqual(["alpha", "beta"]);
    expect(view.q("skills-heading")?.textContent?.trim()).toBe("Installed 2");
    expect(view.all("skills-toggle").map((item) => item.textContent?.trim())).toEqual([
      "Installed",
      "Not installed",
    ]);

    view.component.search.set("ALP");
    view.fixture.detectChanges();
    expect(view.all("skills-row")).toHaveLength(1);
    expect(view.q("skills-heading")?.textContent?.trim()).toBe("Installed 1");
  });

  it("switches a skill through excludedSkills", async () => {
    const view = await mount();

    await view.click(view.all("skills-toggle")[0]);

    expect(view.transport.saveSkillPreferences).toHaveBeenCalledWith({
      ...preferences,
      excludedSkills: ["beta", "alpha"],
    });
    expect(view.transport.skillLibrary).toHaveBeenCalledTimes(2);
  });

  it("previews a skill source", async () => {
    const view = await mount();

    await view.click(view.all("skills-preview")[1]);

    expect(view.q("skills-source")?.textContent).toContain("beta BODY");
    expect(view.q("modal-dialog")?.textContent).toContain("Preview · beta");
    await view.click(view.q("skills-preview-close"));
    expect(view.q("skills-source")).toBeNull();
  });

  it("shows loading, empty and error states", async () => {
    const pending = makeTransport([]);
    pending.skillLibrary.mockReturnValue(new Promise(() => undefined));
    expect((await mount(pending)).q("skills-loading")).not.toBeNull();

    const empty = (await mount(makeTransport([]))).q("skills-empty");
    expect(empty?.textContent).toContain("No skills in the global skills folder.");
    expect(empty?.querySelector("ngx-decaf-icon")).not.toBeNull();

    const failing = makeTransport();
    failing.skillLibrary.mockRejectedValue(new Error("boom"));
    const view = await mount(failing);
    expect(view.q("skills-error")?.textContent).toContain("boom");
    expect(view.q("skills-empty")).toBeNull();
  });

  it("warns about a missing source, consolidates and rescans", async () => {
    const view = await mount(makeTransport([row("gone", { error: "source-missing", content: "" })]));

    expect(view.q("skills-missing")?.textContent).toContain("Source missing: gone");
    await view.click(view.q("skills-rescan"));
    expect(view.transport.refreshSkillLibrary).toHaveBeenCalled();
    await view.click(view.q("skills-consolidate"));
    expect(view.transport.consolidateSkillLibrary).toHaveBeenCalled();
    expect(view.q("skills-missing")).toBeNull();
  });

  it("imports the selected candidates from collapsed groups", async () => {
    const view = await mount();
    await view.click(view.q("skills-import"));

    expect(view.all("skills-group")).toHaveLength(2);
    expect(view.all("skills-candidate")).toHaveLength(0);
    expect(view.q("skills-run-import")?.querySelector("button")?.disabled).toBe(true);
    expect(view.q("skills-found")?.textContent).toContain("Found 1 importable skills");

    await view.click(view.all("skills-group-toggle")[0]);
    expect(view.all("skills-candidate")).toHaveLength(2);
    expect(view.all("skills-candidate")[1].textContent).toContain(
      "A folder with this name already exists"
    );

    await view.click(view.q("skills-select-all"));
    expect(view.q("skills-selected")?.textContent?.trim()).toBe("1/1 selected");
    await view.click(view.q("skills-mode-symlink"));
    await view.click(view.q("skills-run-import"));

    expect(view.transport.importSkills).toHaveBeenCalledWith("symlink", [
      { path: "/c/one", harnessId: "claude-code" },
    ]);
    expect(view.q("skills-results")?.textContent).toContain("Imported: 1");
  });

  it("saves the preferences and keeps the switched-off names", async () => {
    const view = await mount();
    view.component.limit.set("900");
    view.component.roots.set("/x, /y");

    await view.component.savePreferences();

    expect(view.transport.saveSkillPreferences).toHaveBeenCalledWith({
      ...preferences,
      catalogDescriptionMaxLength: 900,
      customRoots: ["/x", "/y"],
    });
  });

  it("toggles the fullscreen preview", async () => {
    const view = await mount();
    await view.click(view.all("skills-preview")[0]);
    const button = () => view.q("modal-fullscreen")?.querySelector("button");

    expect(button()?.getAttribute("aria-pressed")).toBe("false");
    await view.click(view.q("modal-fullscreen"));
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
  });

  it("selects and clears one group with its checkbox", async () => {
    const view = await mount();
    await view.click(view.q("skills-import"));

    await view.click(view.all("skills-group-check")[0]);
    expect(view.q("skills-selected")?.textContent?.trim()).toBe("1/1 selected");
    await view.click(view.all("skills-group-check")[0]);
    expect(view.q("skills-selected")?.textContent?.trim()).toBe("0/1 selected");
  });

  it("shows the rows that failed or were skipped, and a failed request", async () => {
    const transport = makeTransport();
    transport.importSkills.mockResolvedValueOnce({
      results: [
        { path: "/c/one", name: "one", status: "failed", reason: "operationFailed" },
        { path: "/c/two", name: "two", status: "skipped", reason: "nameTaken" },
      ],
      rows: [],
    });
    const view = await mount(transport);
    await view.click(view.q("skills-import"));
    await view.click(view.q("skills-select-all"));
    await view.click(view.q("skills-run-import"));

    expect(view.q("skills-import-failure")?.textContent).toContain(
      "one: The skill folder could not be imported"
    );
    expect(view.all("skills-import-failure")).toHaveLength(2);
    expect(view.q("skills-results")?.textContent).toContain("Skipped: 1 · Failed: 1");

    transport.importSkills.mockRejectedValueOnce(new Error("offline"));
    await view.click(view.q("skills-select-all"));
    await view.click(view.q("skills-run-import"));
    expect(view.q("skills-import-dialog")?.textContent).toContain("offline");
  });
});
