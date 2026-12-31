import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import type { GitGraphEntry } from "../../../shared/index";
import { DcfHarnessGitGraphComponent, graphDate } from "./graph.component";

const COMMITS: GitGraphEntry[] = [
  {
    hash: "abc1234",
    hashFull: "abc1234def0000000000000000000000000000000",
    parents: ["0000000"],
    subject: "first commit",
    message: "first commit\n\nbody line",
    author: "someone",
    authorTime: 1_700_000_000,
    refs: ["HEAD -> main", "tag: v1", "origin/main"],
  },
  {
    hash: "def5678",
    hashFull: "def5678abc0000000000000000000000000000000",
    parents: [],
    subject: "second commit",
    message: "second commit",
    author: "other",
    authorTime: 1_699_000_000,
    refs: [],
  },
];

describe("DcfHarnessGitGraphComponent", () => {
  let fixture: ComponentFixture<DcfHarnessGitGraphComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (testid: string) => Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitGraphComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  function mount(inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(DcfHarnessGitGraphComponent);
    const values = { entries: COMMITS, currentBranch: "main", ...inputs };
    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  function scrollToBottom(top = 100, height = 100, total = 160): void {
    const wrap = one("git-graph-scroll")!;
    Object.defineProperty(wrap, "scrollHeight", { value: total, configurable: true });
    Object.defineProperty(wrap, "clientHeight", { value: height, configurable: true });
    Object.defineProperty(wrap, "scrollTop", { value: top, writable: true, configurable: true });
    wrap.dispatchEvent(new Event("scroll"));
    fixture.detectChanges();
  }

  it("[GP-C34] shows Graph, Description, Date, Author and Commit columns, ref chips and the HEAD row", () => {
    mount();
    const headers = Array.from(root().querySelectorAll("th")).map((cell) => cell.textContent?.trim());
    expect(headers).toEqual(["Graph", "Description", "Date", "Author", "Commit"]);
    const rows = all("git-graph-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute("data-head")).toBe("true");
    expect(rows[0].getAttribute("data-hash")).toBe(COMMITS[0].hashFull);
    expect(rows[1].getAttribute("data-head")).toBeNull();
    expect(one("git-graph-ref")?.textContent?.trim()).toBe("main");
    expect(rows[0].textContent).toContain("first commit");
    expect(rows[0].textContent).toContain("someone");
    expect(rows[0].textContent).toContain("abc1234");
    expect(rows[0].textContent).toContain("v1");
    expect(rows[0].textContent).toContain("origin/main");
    expect(rows[0].textContent).toContain(graphDate(COMMITS[0].authorTime, "en"));
    expect(rows[0].querySelector("svg")).toBeTruthy();
    expect(rows[0].className).toContain("bg-[var(--dcf-harness-interactive-hover)]");
  });

  it("[GP-C35] a row shows details and the menu offers view diff, copies, revert and cherry-pick; toolbar works", async () => {
    const picks: string[] = [];
    const views: string[] = [];
    const reverts: string[] = [];
    const picks2: string[] = [];
    let refreshed = 0;
    let more = 0;
    const filtered: string[] = [];
    const writes: string[] = [];
    const clipboard = { writeText: (text: string) => (writes.push(text), Promise.resolve()) };
    vi.stubGlobal("navigator", globalThis.navigator);
    Object.defineProperty(globalThis.navigator, "clipboard", { value: clipboard, configurable: true });
    fixture = TestBed.createComponent(DcfHarnessGitGraphComponent);
    fixture.componentInstance.pick.subscribe((entry) => picks.push(entry.hash));
    fixture.componentInstance.viewDiff.subscribe((entry) => views.push(entry.hash));
    fixture.componentInstance.revert.subscribe((entry) => reverts.push(entry.hash));
    fixture.componentInstance.cherryPick.subscribe((entry) => picks2.push(entry.hash));
    fixture.componentInstance.refresh.subscribe(() => (refreshed += 1));
    fixture.componentInstance.more.subscribe(() => (more += 1));
    fixture.componentInstance.filter.subscribe((branch) => filtered.push(branch));
    for (const [name, value] of Object.entries({
      entries: COMMITS,
      currentBranch: "main",
      toolbar: true,
      actions: true,
      branches: [{ name: "main", current: true }, { name: "feature", current: false }],
      branch: "",
      hasMore: true,
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    all("git-graph-row")[0].click();
    fixture.detectChanges();
    expect(picks).toEqual(["abc1234"]);
    const details = one("git-graph-details")!;
    expect(details.textContent).toContain("first commit");
    expect(details.textContent).toContain(COMMITS[0].hashFull);
    expect(details.textContent).toContain("body line");
    expect(details.textContent).toContain("someone");
    expect(details.textContent).toContain("0000000");
    one("git-graph-copy-hash")!.click();
    expect(writes).toEqual([COMMITS[0].hashFull]);

    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 7, clientY: 8 }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(one("git-graph-menu-view-diff")).toBeTruthy();
    for (const id of ["copy-short-hash", "copy-full-hash", "copy-subject", "revert", "cherry-pick"]) {
      expect(one(`git-graph-menu-${id}`)).toBeTruthy();
    }
    one("git-graph-menu-copy-short-hash")!.click();
    fixture.detectChanges();
    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 7, clientY: 8 }));
    fixture.detectChanges();
    await fixture.whenStable();
    one("git-graph-menu-copy-full-hash")!.click();
    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 7, clientY: 8 }));
    fixture.detectChanges();
    await fixture.whenStable();
    one("git-graph-menu-copy-subject")!.click();
    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 7, clientY: 8 }));
    fixture.detectChanges();
    await fixture.whenStable();
    one("git-graph-menu-view-diff")!.click();
    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 7, clientY: 8 }));
    fixture.detectChanges();
    await fixture.whenStable();
    one("git-graph-menu-revert")!.click();
    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 7, clientY: 8 }));
    fixture.detectChanges();
    await fixture.whenStable();
    one("git-graph-menu-cherry-pick")!.click();
    fixture.detectChanges();
    expect(writes).toEqual([COMMITS[0].hashFull, "abc1234", COMMITS[0].hashFull, "first commit"]);
    expect(views).toEqual(["abc1234"]);
    expect(reverts).toEqual(["abc1234"]);
    expect(picks2).toEqual(["abc1234"]);

    const select = one("git-graph-filter")!;
    const combobox = select.querySelector<HTMLElement>('[role="combobox"]');
    if (combobox) {
      combobox.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const option = Array.from(select.querySelectorAll<HTMLElement>('[role="option"]')).find((row) =>
        row.textContent?.includes("feature")
      );
      option?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(filtered).toContain("feature");
    }
    one("git-graph-refresh")!.click();
    fixture.detectChanges();
    expect(refreshed).toBe(1);
    expect(one("git-graph-more")).toBeUndefined();
    scrollToBottom();
    expect(more).toBe(1);
    scrollToBottom();
    expect(more).toBe(1);
  });

  it("[GP-C36] without actions a row opens its details and no menu", () => {
    const views: string[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitGraphComponent);
    fixture.componentInstance.viewDiff.subscribe((entry) => views.push(entry.hash));
    fixture.componentRef.setInput("entries", COMMITS);
    fixture.componentRef.setInput("currentBranch", "main");
    fixture.componentRef.setInput("actions", false);
    fixture.detectChanges();
    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 7, clientY: 8 }));
    fixture.detectChanges();
    expect(one("git-graph-menu-view-diff")).toBeUndefined();
    all("git-graph-row")[0].click();
    fixture.detectChanges();
    expect(one("git-graph-details")).toBeTruthy();
    expect(views).toEqual([]);
  });

  it("asks for the next page on scroll near the bottom, at most once and never at the maximum", () => {
    let more = 0;
    fixture = TestBed.createComponent(DcfHarnessGitGraphComponent);
    fixture.componentInstance.more.subscribe(() => (more += 1));
    fixture.componentRef.setInput("entries", COMMITS);
    fixture.componentRef.setInput("hasMore", true);
    fixture.detectChanges();
    scrollToBottom(0, 100, 500);
    expect(more).toBe(0);
    scrollToBottom();
    expect(more).toBe(1);
    scrollToBottom();
    expect(more).toBe(1);
    fixture.destroy();

    fixture = TestBed.createComponent(DcfHarnessGitGraphComponent);
    fixture.componentInstance.more.subscribe(() => (more += 1));
    fixture.componentRef.setInput("entries", COMMITS);
    fixture.componentRef.setInput("hasMore", true);
    fixture.componentRef.setInput("maxReached", true);
    fixture.detectChanges();
    scrollToBottom();
    expect(more).toBe(1);
  });

  it("shows a loading row while loading more, and a retry row instead of looping on error", () => {
    let more = 0;
    fixture = TestBed.createComponent(DcfHarnessGitGraphComponent);
    fixture.componentInstance.more.subscribe(() => (more += 1));
    fixture.componentRef.setInput("entries", COMMITS);
    fixture.componentRef.setInput("hasMore", true);
    fixture.componentRef.setInput("loadingMore", true);
    fixture.detectChanges();
    expect(one("git-graph-loading-more")).toBeTruthy();
    scrollToBottom();
    expect(more).toBe(0);

    fixture.componentRef.setInput("loadingMore", false);
    fixture.componentRef.setInput("error", "failed page");
    fixture.detectChanges();
    expect(all("git-graph-row")).toHaveLength(2);
    expect(one("git-graph-more-error")?.textContent).toContain("failed page");
    scrollToBottom();
    expect(more).toBe(0);
    one("git-graph-retry")!.click();
    fixture.detectChanges();
    expect(more).toBe(1);
  });

  it("shows loading, error and empty texts", () => {
    mount({ entries: [], loading: true });
    expect(root().textContent).toContain("Loading");
    mount({ entries: [], error: "failed to read" });
    expect(root().textContent).toContain("failed to read");
    mount({ entries: [] });
    expect(root().textContent).toContain("No commits");
  });

  it("offers Retry on a first-page error with no entries and does not loop", () => {
    let more = 0;
    fixture = TestBed.createComponent(DcfHarnessGitGraphComponent);
    fixture.componentInstance.more.subscribe(() => (more += 1));
    for (const [name, value] of Object.entries({
      entries: [],
      currentBranch: "main",
      hasMore: true,
      error: "failed to read",
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    expect(one("git-graph-more-error")?.textContent).toContain("failed to read");
    expect(all("git-graph-row")).toHaveLength(0);
    expect(more).toBe(0);
    one("git-graph-retry")!.click();
    fixture.detectChanges();
    expect(more).toBe(1);
  });

  it("[GP-F1] draws its toolbar and detail actions with the kit button", () => {
    mount({ toolbar: true, hasMore: true });
    expect(one("git-graph-refresh")?.tagName.toLowerCase()).toBe("ngx-decaf-button");
    expect(one("git-graph-more")).toBeUndefined();
    for (const name of ["inline-flex", "size-7", "shrink-0"]) {
      expect(one("git-graph-refresh")!.classList.contains(name)).toBe(true);
    }
    all("git-graph-row")[0].click();
    fixture.detectChanges();
    expect(one("git-graph-copy-hash")?.tagName.toLowerCase()).toBe("ngx-decaf-button");
    for (const name of ["inline-flex", "shrink-0"]) {
      expect(one("git-graph-copy-hash")!.classList.contains(name)).toBe(true);
    }
  });

  it("[GP-F7] a row is reachable by keyboard, opens its details and offers its menu", () => {
    mount({ actions: true });
    const row = all("git-graph-row")[0];
    expect(row.getAttribute("tabindex")).toBe("0");
    row.focus();
    expect(document.activeElement).toBe(row);
    row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(one("git-graph-details")).toBeTruthy();
    row.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(one("git-graph-menu-view-diff")).toBeTruthy();
  });
});
