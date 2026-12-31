import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import type { GitPanelFile } from "../../helpers/git-panel";
import { DcfHarnessGitFileRowComponent } from "./file-row.component";

const FILE: GitPanelFile = {
  path: "src/app/new.ts",
  letter: "A",
  counts: { additions: 46, deletions: 2 },
  signature: "A:46:2",
};

describe("DcfHarnessGitFileRowComponent", () => {
  let fixture: ComponentFixture<DcfHarnessGitFileRowComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const one = (testid: string) => root().querySelector<HTMLElement>(`[data-testid="${testid}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitFileRowComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  function mount(file: GitPanelFile = FILE, inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(DcfHarnessGitFileRowComponent);
    fixture.componentRef.setInput("file", file);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  it("[GP-C22] a row shows chevron, icon, name, folder, letter, counts, viewed, open and more by status", () => {
    const viewed: boolean[] = [];
    const open: number[] = [];
    const toggles: number[] = [];
    const menus: unknown[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitFileRowComponent);
    fixture.componentInstance.viewedChange.subscribe((value) => viewed.push(value));
    fixture.componentInstance.openFile.subscribe(() => open.push(1));
    fixture.componentInstance.toggle.subscribe(() => toggles.push(1));
    fixture.componentInstance.menuRequest.subscribe((point) => menus.push(point));
    fixture.componentRef.setInput("file", FILE);
    fixture.componentRef.setInput("canOpen", true);
    fixture.componentRef.setInput("active", true);
    fixture.detectChanges();
    const row = one("git-file-row")!;
    expect(row.getAttribute("data-path")).toBe("src/app/new.ts");
    expect(row.getAttribute("data-letter")).toBe("A");
    expect(row.hasAttribute("title")).toBe(false);
    expect(one("git-file-name")?.hasAttribute("title")).toBe(false);
    expect(one("git-file-name")?.classList.contains("dcf-tooltip-parent")).toBe(true);
    expect(one("git-file-toggle")).toBeTruthy();
    expect(one("git-file-name")?.textContent).toContain("new.ts");
    expect(one("git-file-name")?.textContent).toContain("src/app");
    expect(one("git-file-name")?.querySelector("ngx-decaf-icon")).toBeTruthy();
    expect(one("git-file-letter")?.textContent?.trim()).toBe("Added");
    expect(one("git-file-name")?.querySelector("ngx-decaf-icon")).toBeTruthy();
    expect(one("git-file-name")?.querySelector("button")?.className).toBeTruthy();
    expect(one("git-file-letter")?.className).toContain("text-[var(--dcf-harness-color-text-success)]");
    expect(one("git-file-counts")?.textContent).toContain("+46");
    expect(one("git-file-counts")?.textContent).toContain("−2");
    const viewedButton = one("git-file-viewed")!;
    expect(viewedButton.getAttribute("aria-pressed")).toBe("false");
    expect(viewedButton.getAttribute("aria-label")).toBe("Mark as viewed");
    expect(one("git-file-open")).toBeTruthy();
    expect(one("git-file-menu")).toBeTruthy();
    one("git-file-toggle")!.click();
    one("git-file-viewed")!.click();
    one("git-file-open")!.click();
    one("git-file-menu")!.click();
    expect(toggles).toHaveLength(1);
    expect(viewed).toEqual([true]);
    expect(open).toHaveLength(1);
    expect(menus).toHaveLength(1);
    const event = new MouseEvent("contextmenu", { bubbles: true, clientX: 10, clientY: 20 });
    row.dispatchEvent(event);
    expect(menus).toHaveLength(2);
  });

  it("[GP-C48] uses the kit tooltip on its icon-only buttons and leaves none behind when the row goes", () => {
    mount(FILE, { canOpen: true });
    for (const testid of ["git-file-toggle", "git-file-comment", "git-file-viewed", "git-file-open", "git-file-menu"]) {
      const button = one(testid)!;
      expect(button.hasAttribute("title"), testid).toBe(false);
      expect(button.classList.contains("dcf-tooltip-parent"), testid).toBe(true);
    }
    const viewed = one("git-file-viewed")!;
    viewed.dispatchEvent(new MouseEvent("mouseenter"));
    fixture.detectChanges();
    expect(viewed.querySelector(".dcf-tooltip")?.textContent).toBe("Mark as viewed");
    fixture.destroy();
    expect(document.querySelector(".dcf-tooltip")).toBeNull();
  });

  it("shows the rename origin and the status tag of a renamed file", () => {
    mount({ path: "src/new.ts", from: "src/old.ts", letter: "R", counts: { additions: 1, deletions: 1 }, signature: "R:1:1" });
    expect(one("git-file-name")?.textContent).toContain("new.ts");
    expect(one("git-file-name")?.textContent).toContain("src");
    expect(one("git-file-from")?.textContent).toContain("← src/old.ts");
    expect(one("git-file-letter")?.textContent?.trim()).toBe("Renamed");
  });

  it("hides Open outside the workspace, disables it on a deleted file and shows binary instead of counts", () => {
    mount(FILE, { canOpen: false });
    expect(one("git-file-open")).toBeNull();
    mount({ path: "old.ts", letter: "D", signature: "D:1:0", counts: { binary: true }, binary: true }, { canOpen: true });
    expect(one("git-file-open")!.querySelector("button")!.hasAttribute("disabled")).toBe(true);
    expect(one("git-file-binary")?.textContent).toContain("binary");
    expect(one("git-file-name")?.querySelector("ngx-decaf-icon")).toBeTruthy();
    expect(one("git-file-viewed")).toBeTruthy();
  });

  it("[GP-C47] the row offers a named comment-on-file button", () => {
    const asked: number[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitFileRowComponent);
    fixture.componentInstance.commentRequest.subscribe(() => asked.push(1));
    fixture.componentRef.setInput("file", FILE);
    fixture.detectChanges();
    const button = one("git-file-comment")!;
    expect(button.querySelector("button")?.getAttribute("aria-label")).toBe("Add comment");
    button.click();
    expect(asked).toHaveLength(1);
  });

  it("[GP-F1] draws its controls with the kit button", () => {
    mount(FILE, { canOpen: true });
    for (const id of ["git-file-toggle", "git-file-name", "git-file-comment", "git-file-viewed", "git-file-open", "git-file-menu"]) {
      expect(one(id)?.tagName.toLowerCase()).toBe("ngx-decaf-button");
      expect(one(id)?.querySelector("button")).toBeTruthy();
    }
    for (const id of ["git-file-toggle", "git-file-comment", "git-file-viewed", "git-file-open", "git-file-menu"]) {
      const host = one(id)!;
      expect(host.classList.contains("inline-flex")).toBe(true);
      expect(host.classList.contains("shrink-0")).toBe(true);
      expect(host.className).toContain(id === "git-file-toggle" ? "size-5" : "size-6");
    }
    const name = one("git-file-name")!;
    expect(name.classList.contains("block")).toBe(true);
    expect(name.classList.contains("min-w-0")).toBe(true);
    expect(name.classList.contains("flex-1")).toBe(true);
  });
});
