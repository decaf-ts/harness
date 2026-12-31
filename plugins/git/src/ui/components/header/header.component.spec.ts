import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import { DcfHarnessGitHeaderComponent } from "./header.component";

describe("DcfHarnessGitHeaderComponent", () => {
  let fixture: ComponentFixture<DcfHarnessGitHeaderComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (testid: string) => Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitHeaderComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  async function mount(inputs: Record<string, unknown> = {}): Promise<void> {
    fixture = TestBed.createComponent(DcfHarnessGitHeaderComponent);
    const values = {
      branch: "feature/x",
      base: { name: "main", hash: "base000" },
      upstream: "origin/feature/x",
      ahead: 2,
      behind: 1,
      branches: [
        { name: "main", current: false },
        { name: "feature/x", current: true },
      ],
      filterKey: "unstaged",
      filterLabel: "Unstaged",
      fileListOpen: true,
      ...inputs,
    };
    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it("[GP-C13] header controls appear in the order file list, graph, branch, filter, Commit and more", async () => {
    await mount();
    const order = Array.from(root().querySelectorAll<HTMLElement>("[data-testid='git-header'] ngx-decaf-button")).map((button) =>
      button.getAttribute("data-testid")
    );
    expect(order).toEqual([
      "git-file-list-toggle",
      "git-graph-button",
      "git-branch-select",
      "git-filter-select",
      "git-commit-button",
      "git-more-button",
    ]);
    expect(one("git-file-list-toggle").getAttribute("aria-pressed")).toBe("true");
    expect(one("git-large-diff")).toBeUndefined();
  });

  it("[GP-C14] the branch dropdown reads base then branch and emits the chosen branch", async () => {
    const branches: string[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitHeaderComponent);
    fixture.componentInstance.chooseBranch.subscribe((branch) => branches.push(branch));
    for (const [name, value] of Object.entries({
      branch: "feature/x",
      base: { name: "main", hash: "base000" },
      upstream: "origin/feature/x",
      ahead: 2,
      behind: 1,
      branches: [
        { name: "main", current: false },
        { name: "feature/x", current: true },
      ],
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    const select = one("git-branch-select");
    expect(one("git-branch-base").textContent?.trim()).toBe("main");
    expect(one("git-branch-base").classList.contains("@max-[480px]:hidden")).toBe(true);
    expect(select.querySelector("span[aria-hidden='true']")!.classList.contains("@max-[480px]:hidden")).toBe(true);
    expect(one("git-branch-name").textContent?.trim()).toBe("feature/x");
    expect(select.getAttribute("title")).toContain("main → feature/x");
    expect(select.getAttribute("aria-label")).toContain("main → feature/x");
    expect(select.textContent).toContain("→");
    expect(select.textContent).toContain("↑2 ↓1");
    select.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(one("git-branch-menu-feature-x")).toBeUndefined();
    const current = one("git-branch-menu-feature/x");
    expect(current?.getAttribute("aria-selected")).toBe("true");
    one("git-branch-menu-main").click();
    fixture.detectChanges();
    expect(branches).toEqual(["main"]);
  });

  it("[GP-C15] the filter menu shows four rows with one checked and disables All branch changes without a base", async () => {
    const chosen: string[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitHeaderComponent);
    fixture.componentInstance.chooseFilter.subscribe((filter) => chosen.push(filter));
    fixture.componentRef.setInput("filterKey", "unstaged");
    fixture.componentRef.setInput("filterLabel", "Unstaged");
    fixture.componentRef.setInput("base", null);
    fixture.detectChanges();
    one("git-filter-select").click();
    fixture.detectChanges();
    await fixture.whenStable();
    const rows = ["unstaged", "staged", "branch", "lastTurn"];
    expect(all("git-filter-menu-unstaged")).toHaveLength(1);
    expect(rows.every((id) => one(`git-filter-menu-${id}`))).toBe(true);
    expect(one("git-filter-menu-unstaged").getAttribute("aria-checked")).toBe("true");
    expect(one("git-filter-menu-staged").getAttribute("aria-checked")).toBe("false");
    const branch = one("git-filter-menu-branch");
    expect(branch.hasAttribute("disabled")).toBe(true);
    expect(branch.getAttribute("title")).toBe("No base branch found");
    one("git-filter-menu-staged").click();
    fixture.detectChanges();
    expect(chosen).toEqual(["staged"]);
  });

  it("[GP-F1] draws its controls with the kit button", async () => {
    await mount();
    for (const id of [
      "git-file-list-toggle",
      "git-graph-button",
      "git-branch-select",
      "git-filter-select",
      "git-commit-button",
      "git-more-button",
    ]) {
      const control = one(id);
      expect(control?.tagName.toLowerCase()).toBe("ngx-decaf-button");
      expect(control?.querySelector("button")).toBeTruthy();
    }
    const layout: Record<string, string[]> = {
      "git-file-list-toggle": ["inline-flex", "size-7", "shrink-0"],
      "git-graph-button": ["inline-flex", "size-7", "shrink-0"],
      "git-branch-select": ["inline-flex", "h-7", "min-w-0", "max-w-[16rem]", "shrink", "overflow-hidden", "[&>div]:min-w-0"],
      "git-filter-select": ["inline-flex", "h-7", "shrink-0"],
      "git-commit-button": ["inline-flex", "h-7", "shrink-0"],
      "git-more-button": ["inline-flex", "size-7", "shrink-0"],
    };
    for (const [id, classes] of Object.entries(layout)) {
      const tokens = one(id)!.className.split(/\s+/);
      for (const name of classes) expect(tokens).toContain(name);
    }
    expect(one("git-branch-select")!.querySelector("button")!.className).toContain("max-w-full");
  });

  it("labels a detached HEAD as HEAD", async () => {
    await mount({ branch: "HEAD", base: null });
    expect(one("git-branch-name")?.textContent?.trim()).toBe("HEAD");
  });
});
