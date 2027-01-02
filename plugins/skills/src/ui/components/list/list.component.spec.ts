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
import EN from "../../i18n/en.json";
import { DcfHarnessSkillsListComponent } from "./list.component";
import { SKILL_LIBRARY_TRANSPORT } from "../../transport/token";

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
    deleteSkill: vi.fn().mockResolvedValue(rows.slice(1)),
  };
}

const fixtures: ComponentFixture<DcfHarnessSkillsListComponent>[] = [];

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
      { provide: SKILL_LIBRARY_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.use("en");
  const fixture = TestBed.createComponent(DcfHarnessSkillsListComponent);
  fixtures.push(fixture);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const click = async (target: HTMLElement | null) => {
    (target?.querySelector<HTMLElement>("button, input") ?? target)?.click();
    await settle(fixture);
  };
  const pick = async (select: HTMLElement, text: string) => {
    select.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle(fixture);
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option) => option.textContent!.trim() === text)!
      .click();
    await settle(fixture);
  };
  return { fixture, component: fixture.componentInstance, transport, q, all, click, pick };
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.destroy();
});

describe("DcfHarnessSkillsListComponent", () => {
  it("lists the skills with their state and filters by name", async () => {
    const view = await mount();

    expect(view.all("skills-row").map((item) => item.dataset["skill"])).toEqual(["alpha", "beta"]);
    // No "Installed" or "Not installed" beside the switch: the switch says it, the label is for screen readers.
    expect(view.all("skills-toggle").map((item) => item.textContent?.trim())).toEqual(["Enable skill", "Enable skill"]);
    expect(view.all("skills-toggle").map((item) => item.querySelector("input")!.checked)).toEqual([true, false]);
    expect(view.all("settings-item-label").map((item) => item.textContent?.trim())).toEqual(["alpha", "beta"]);

    view.component.search.set("ALP");
    view.fixture.detectChanges();
    expect(view.all("skills-row")).toHaveLength(1);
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

  it("deletes a skill once the user accepts, deletes a link as a link, and offers no delete for a skill kept elsewhere", async () => {
    const rows = [row("alpha"), row("linked", { linked: true }), row("gone", { dir: "", content: "" })];
    const transport = makeTransport(rows);
    transport.deleteSkill.mockResolvedValueOnce(rows.slice(1)).mockResolvedValue([]);
    const view = await mount(transport);
    document.body.appendChild(view.fixture.nativeElement);
    // The layout draws the search field.
    const search = document.body.appendChild(document.createElement("input"));
    search.type = "search";
    const buttons = () => view.all("skills-delete").map((item) => item.querySelector("button")!);
    expect(buttons().map((button) => button.disabled)).toEqual([false, false, true]);
    expect(view.all("skills-row")[2].textContent).toContain("not in the global skills folder");

    // The library window of the confirmation is stood in for.
    const component = view.component as unknown as {
      confirmDelete: (name: string, linked?: boolean) => Promise<boolean>;
    };
    component.confirmDelete = vi.fn(async () => false);
    await view.click(view.all("skills-delete")[0]);
    expect(component.confirmDelete).toHaveBeenCalledWith("alpha", undefined);
    expect(transport.deleteSkill).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(buttons()[0]);

    component.confirmDelete = vi.fn(async () => true);
    await view.click(view.all("skills-delete")[0]);
    expect(transport.deleteSkill).toHaveBeenCalledWith("alpha");
    expect(view.all("skills-row")).toHaveLength(2);
    expect(document.activeElement).toBe(buttons()[0]);

    await view.click(view.all("skills-delete")[0]);
    expect(component.confirmDelete).toHaveBeenLastCalledWith("linked", true);
    expect(view.all("skills-row")).toHaveLength(0);
    expect(document.activeElement).toBe(search);
    search.remove();
  });

  it("previews a skill source", async () => {
    const view = await mount();

    await view.click(view.all("skills-preview")[1]);

    expect(view.q("skills-source")?.textContent).toContain("beta BODY");
    expect(view.q("dialog-dialog")?.textContent).toContain("Preview · beta");
    await view.click(view.q("skills-source-close"));
    expect(view.q("skills-source")).toBeNull();
  });

  it("shows loading, empty and error states", async () => {
    const pending = makeTransport([]);
    pending.skillLibrary.mockReturnValue(new Promise(() => undefined));
    expect((await mount(pending)).q("settings-card-loading")).not.toBeNull();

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
    await view.component.rescan();
    await settle(view.fixture);
    expect(view.transport.refreshSkillLibrary).toHaveBeenCalled();
    await view.click(view.q("skills-consolidate"));
    expect(view.transport.consolidateSkillLibrary).toHaveBeenCalled();
    expect(view.q("skills-missing")).toBeNull();
  });

  it("imports the selected candidates from collapsed groups", async () => {
    const view = await mount();
    await view.component.openImport();
    await settle(view.fixture);

    expect(view.all("skills-group")).toHaveLength(2);
    expect(view.all("skills-candidate")).toHaveLength(0);
    expect(view.q("skills-run-import")?.querySelector("button")?.disabled).toBe(true);
    expect(view.q("skills-found")?.textContent).toContain("Found 1 importable skills");

    await view.click(view.all("skills-group-toggle")[0]);
    expect(view.all("skills-candidate")).toHaveLength(2);
    expect(view.all("skills-group-check")[0].querySelector("input")!.getAttribute("aria-label")).toContain("Select all");
    expect(view.all("skills-candidate")[1].querySelector("input")!.getAttribute("aria-label")).toBe("two");
    expect(view.all("skills-candidate")[1].textContent).toContain(
      "A folder with this name already exists"
    );

    await view.click(view.q("skills-select-all"));
    expect(view.q("skills-selected")?.textContent?.trim()).toBe("1/1 selected");
    await view.pick(view.q("skills-mode")!, "Symlink");
    await view.click(view.q("skills-run-import"));

    expect(view.transport.importSkills).toHaveBeenCalledWith("symlink", [
      { path: "/c/one", harnessId: "claude-code" },
    ]);
    expect(view.q("skills-results")?.textContent).toContain("Imported: 1");
  });

  it("toggles the fullscreen preview", async () => {
    const view = await mount();
    await view.click(view.all("skills-preview")[0]);
    const button = () => view.q("dialog-fullscreen")?.querySelector("button");

    expect(button()?.getAttribute("aria-pressed")).toBe("false");
    await view.click(view.q("dialog-fullscreen"));
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
  });

  it("selects and clears one group with its checkbox", async () => {
    const view = await mount();
    await view.component.openImport();
    await settle(view.fixture);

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
    await view.component.openImport();
    await settle(view.fixture);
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
