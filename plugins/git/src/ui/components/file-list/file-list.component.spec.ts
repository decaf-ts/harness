import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import type { GitPanelFile } from "../../helpers/git-panel";
import { DcfHarnessGitFileListComponent } from "./file-list.component";

const FILES: GitPanelFile[] = [
  { path: "src/a.ts", letter: "A", counts: { additions: 1, deletions: 1 }, signature: "A:1:1" },
  { path: "src/b.ts", letter: "", counts: { additions: 2, deletions: 0 }, signature: ":2:0" },
];

const COMMITS = [
  {
    hash: "abc1234",
    hashFull: "abc1234def",
    subject: "first commit",
    author: "someone",
    date: new Date(Date.now() - 60_000).toISOString(),
    refs: "HEAD -> main, tag: v1",
  },
];

describe("DcfHarnessGitFileListComponent", () => {
  let fixture: ComponentFixture<DcfHarnessGitFileListComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (testid: string) => Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];
  const button = (testid: string) => one(testid)?.querySelector<HTMLElement>("button") ?? one(testid);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitFileListComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  function scrollCommitsToBottom(): void {
    const section = one("git-commits-scroll")!;
    Object.defineProperty(section, "scrollHeight", { value: 200, configurable: true });
    Object.defineProperty(section, "clientHeight", { value: 200, configurable: true });
    Object.defineProperty(section, "scrollTop", { value: 10, writable: true, configurable: true });
    section.dispatchEvent(new Event("scroll"));
    fixture.detectChanges();
  }

  it("[GP-C25] the file list shows files and Commits and pressing a file emits it", () => {
    const picked: string[] = [];
    const commits: string[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitFileListComponent);
    fixture.componentInstance.pickFile.subscribe((path) => picked.push(path));
    fixture.componentInstance.pickCommit.subscribe((entry) => commits.push(entry.hash));
    fixture.componentRef.setInput("files", FILES);
    fixture.componentRef.setInput("commits", COMMITS);
    fixture.componentRef.setInput("commitCount", 3);
    fixture.detectChanges();
    expect(all("git-file-list-row")).toHaveLength(2);
    expect(one("git-file-list-row")?.textContent).toContain("a.ts");
    expect(one("git-file-list-row")?.textContent).toContain("+1");
    expect(all("git-commits")).toHaveLength(1);
    expect(one("git-commits-count")?.textContent?.trim()).toBe("3");
    expect(one("git-commits-all")).toBeTruthy();
    expect(one("git-commits-uncommitted")).toBeTruthy();
    expect(all("git-list-commit")).toHaveLength(1);
    expect(one("git-list-commit")?.textContent).toContain("first commit");
    expect(one("git-list-commit")?.textContent).toContain("abc1234");
    expect(one("git-list-commit")?.textContent).toContain("someone");
    expect(one("git-list-commit")?.textContent).toContain("main");
    expect(one("git-list-commit")?.textContent).toContain("v1");
    all("git-file-list-row")[1].querySelector("button")!.click();
    one("git-list-commit")!.click();
    fixture.detectChanges();
    expect(picked).toEqual(["src/b.ts"]);
    expect(commits).toEqual(["abc1234"]);
  });

  it("[GP-C26] commits rows mark the choice, open their menu and load more", () => {
    const more: number[] = [];
    const menus: string[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitFileListComponent);
    fixture.componentInstance.commitMenu.subscribe((event) => menus.push(event.commit.hashFull));
    fixture.componentInstance.loadMore.subscribe(() => more.push(1));
    fixture.componentRef.setInput("files", FILES);
    fixture.componentRef.setInput("commits", COMMITS);
    fixture.componentRef.setInput("commitCount", 3);
    fixture.componentRef.setInput("hasMoreCommits", true);
    fixture.componentRef.setInput("commitSelection", "branch");
    fixture.detectChanges();
    expect(button("git-commits-all")?.className).toContain("bg-");
    const commit = one("git-list-commit")!;
    commit.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 4, clientY: 5 }));
    fixture.detectChanges();
    expect(menus).toEqual(["abc1234def"]);
    expect(one("git-commits-more")).toBeUndefined();
    scrollCommitsToBottom();
    expect(more).toHaveLength(1);
    scrollCommitsToBottom();
    expect(more).toHaveLength(1);
    fixture.componentRef.setInput("loadingMore", true);
    fixture.detectChanges();
    expect(one("git-commits-loading-more")).toBeTruthy();
    fixture.componentRef.setInput("loadingMore", false);
    fixture.detectChanges();
    scrollCommitsToBottom();
    expect(more).toHaveLength(2);
    fixture.componentRef.setInput("commitSelection", "commit:abc1234def");
    fixture.detectChanges();
    expect(button("git-list-commit")?.className).toContain("bg-");
    fixture.componentRef.setInput("tree", true);
    fixture.detectChanges();
    expect(root().textContent).toContain("src");
  });

  it("shows the empty text and its staged link", () => {
    const links: number[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitFileListComponent);
    fixture.componentInstance.emptyLinkClick.subscribe(() => links.push(1));
    fixture.componentRef.setInput("files", []);
    fixture.componentRef.setInput("emptyText", "No unstaged changes");
    fixture.componentRef.setInput("emptyLink", "2 staged files");
    fixture.detectChanges();
    expect(one("git-list-empty")?.textContent).toContain("No unstaged changes");
    one("git-list-empty-link")!.click();
    expect(links).toEqual([1]);
  });

  it("re-checks the commits fill when the list is replaced with another of the same length", () => {
    let more = 0;
    fixture = TestBed.createComponent(DcfHarnessGitFileListComponent);
    fixture.componentInstance.loadMore.subscribe(() => (more += 1));
    fixture.componentRef.setInput("files", FILES);
    fixture.componentRef.setInput("commits", COMMITS);
    fixture.componentRef.setInput("hasMoreCommits", true);
    fixture.detectChanges();
    const section = one("git-commits-scroll")!;
    Object.defineProperty(section, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(section, "scrollHeight", { value: 200, configurable: true });
    fixture.detectChanges();
    expect(more).toBe(0);
    Object.defineProperty(section, "scrollHeight", { value: 100, configurable: true });
    fixture.componentRef.setInput("commits", [{ ...COMMITS[0], hash: "zzz9999", hashFull: "zzz9999abc" }]);
    fixture.detectChanges();
    expect(more).toBe(1);
  });

  it("shows the commits error row with a Retry button and stops asking on error", () => {
    let more = 0;
    fixture = TestBed.createComponent(DcfHarnessGitFileListComponent);
    fixture.componentInstance.loadMore.subscribe(() => (more += 1));
    fixture.componentRef.setInput("files", FILES);
    fixture.componentRef.setInput("commits", COMMITS);
    fixture.componentRef.setInput("hasMoreCommits", true);
    fixture.componentRef.setInput("commitsError", "log failed");
    fixture.detectChanges();
    expect(one("git-commits-more-error")?.textContent).toContain("log failed");
    scrollCommitsToBottom();
    expect(more).toBe(0);
    one("git-commits-retry")!.click();
    fixture.detectChanges();
    expect(more).toBe(1);
  });

  it("[GP-F1] draws its controls with the kit button", () => {
    fixture = TestBed.createComponent(DcfHarnessGitFileListComponent);
    fixture.componentRef.setInput("files", FILES);
    fixture.componentRef.setInput("commits", COMMITS);
    fixture.componentRef.setInput("hasMoreCommits", true);
    fixture.componentRef.setInput("tree", true);
    fixture.detectChanges();
    for (const id of ["git-commits-toggle", "git-commits-all", "git-commits-uncommitted", "git-list-commit"]) {
      expect(one(id)?.tagName.toLowerCase()).toBe("ngx-decaf-button");
      expect(one(id)?.querySelector("button")).toBeTruthy();
    }
    const fileHost = one("git-file-list-row")?.querySelector<HTMLElement>("ngx-decaf-button");
    expect(fileHost?.tagName.toLowerCase()).toBe("ngx-decaf-button");
    expect(fileHost?.classList.contains("block")).toBe(true);
    expect(fileHost?.classList.contains("min-w-0")).toBe(true);
    expect(fileHost?.classList.contains("flex-1")).toBe(true);
    const folderHost = Array.from(root().querySelectorAll<HTMLElement>('[role="listitem"] ngx-decaf-button')).find((element) =>
      element.textContent?.trim().endsWith("src")
    );
    expect(folderHost?.classList.contains("block")).toBe(true);
    expect(folderHost?.classList.contains("min-w-0")).toBe(true);
    expect(folderHost?.classList.contains("flex-1")).toBe(true);
    for (const id of ["git-commits-all", "git-commits-uncommitted", "git-list-commit"]) {
      const host = one(id)!;
      expect(host.getAttribute("class")).toContain("block!");
      expect(host.classList.contains("w-full")).toBe(true);
      expect(host.classList.contains("shrink-0")).toBe(true);
    }
    fixture.componentRef.setInput("files", []);
    fixture.componentRef.setInput("emptyText", "No unstaged changes");
    fixture.componentRef.setInput("emptyLink", "2 staged files");
    fixture.detectChanges();
    expect(one("git-list-empty-link")?.tagName.toLowerCase()).toBe("ngx-decaf-button");
  });
});
