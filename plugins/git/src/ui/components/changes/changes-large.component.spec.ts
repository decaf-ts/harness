import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_WORKSPACE_PAGE, type HarnessWorkspacePage } from "@decaf-ts/harness-core/ui/common";
import { GIT_HOST } from "../../transport/git-host";
import type { GitLogEntry, GitStatusResult } from "../../../shared/index";
import { FAKE_PATCH, fakeTransport } from "../../testing/fake-transport";
import en from "../../i18n/en.json";
import type { DcfHarnessGitChangesComponent as Changes } from "./changes.component";

type Fixture = ComponentFixture<Changes>;

const statusOf = (count: number): GitStatusResult => ({
  isRepo: true,
  branch: "main",
  upstream: "origin/main",
  ahead: 0,
  behind: 0,
  root: "/w",
  repositories: ["/w"],
  truncated: false,
  entries: Array.from({ length: count }, (_value, index) => ({
    path: `src/file${index}.ts`,
    xy: " M",
    unstaged: { additions: 1, deletions: 0 },
  })),
});

const commitOf = (index: number): GitLogEntry => ({
  hash: `hash${index}`,
  hashFull: `hash${index}full`,
  subject: `commit ${index}`,
  author: "someone",
  date: "2020-01-01",
  refs: "",
});

describe("DcfHarnessGitChangesComponent with many files", () => {
  let DcfHarnessGitChangesComponent: typeof Changes;
  let fixture: Fixture | undefined;
  let transport: ReturnType<typeof fakeTransport>;
  const host = { openDiff: vi.fn(), openFile: vi.fn() };
  const pageStub: Partial<HarnessWorkspacePage> = {
    activeSessionId: signal<string | null>("s1"),
    draftSessionId: signal<string | null>("s1"),
  };

  beforeAll(async () => {
    ({ DcfHarnessGitChangesComponent } = await import("./changes.component"));
  });

  const root = (): HTMLElement => fixture!.nativeElement as HTMLElement;
  const all = (testid: string) => Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];
  const press = (testid: string, index = 0) => {
    const element = all(testid)[index];
    (element.querySelector("button") ?? element).click();
    fixture!.detectChanges();
  };
  const until = (assert: () => void) =>
    vi.waitFor(() => {
      fixture!.detectChanges();
      assert();
    });
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 6; turn += 1) {
      fixture!.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture!.detectChanges();
  };
  const blocks = () => all("git-diff-file");
  const block = (path: string) =>
    root().querySelector<HTMLElement>(`[data-testid="git-diff-file"][data-path="${path}"]`);
  const type = (element: HTMLElement | undefined, value: string) => {
    const field = (element?.querySelector("input, textarea") ?? element) as HTMLInputElement | HTMLTextAreaElement;
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture!.detectChanges();
  };
  const scopePress = (scope: HTMLElement, id: string, shiftKey = false) => {
    const host = scope.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    (host.querySelector("button") ?? host).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey }));
    fixture!.detectChanges();
  };
  const scopeFill = (scope: HTMLElement, text: string) => {
    const field = scope.querySelector<HTMLTextAreaElement>("textarea")!;
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture!.detectChanges();
  };
  const readsOf = (path: string) => transport.diff.mock.calls.filter((call) => call[1] === path).length;

  async function mount(
    status: GitStatusResult,
    options: { list?: boolean; setup?: (value: ReturnType<typeof fakeTransport>) => void } = {}
  ): Promise<void> {
    fixture?.destroy();
    document.body.replaceChildren();
    transport = fakeTransport(status);
    const config = await transport.config();
    if (options.list) transport.config.mockResolvedValue({ ...config, fileListOpen: true });
    options.setup?.(transport);
    fixture = TestBed.createComponent(DcfHarnessGitChangesComponent);
    const values = {
      transport,
      workspaceId: "w1",
      workspacePath: "/w",
      saveState: () => undefined,
    };
    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    document.body.appendChild(root());
    await until(() => expect(transport.status).toHaveBeenCalled());
    await until(() => expect(one("git-diff-list")).toBeTruthy());
    await settle();
  }

  beforeEach(async () => {
    host.openDiff.mockReset();
    host.openFile.mockReset();
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitChangesComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: GIT_HOST, useValue: host },
        { provide: HARNESS_WORKSPACE_PAGE, useFactory: () => pageStub },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = undefined;
    document.body.replaceChildren();
  });

  it("[GP-V1] bounds the rendered rows for 500 and 2000 files and requests no diff while all are collapsed", async () => {
    for (const count of [500, 2000]) {
      await mount(statusOf(count), { list: true });
      expect(blocks().length).toBeLessThan(60);
      expect(all("git-file-list-row").length).toBeLessThan(60);
      expect(transport.diff).not.toHaveBeenCalled();
    }
  });

  it("[GP-V2] 80 source files below the Large diff threshold load only the visible diffs", async () => {
    await mount(statusOf(80));
    expect(one("git-large-diff")).toBeUndefined();
    expect(blocks().length).toBeGreaterThan(0);
    expect(blocks().length).toBeLessThan(10);
    expect(transport.diff.mock.calls.length).toBeGreaterThan(0);
    expect(transport.diff.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("[GP-V3] go to file, find and viewed marks reach files outside the rendered window", async () => {
    await mount(statusOf(2000));
    expect(block("src/file1999.ts")).toBeNull();
    press("git-more-button");
    await until(() => expect(one("git-panel-menu")).toBeTruthy());
    await settle();
    press("git-panel-menu-go-to-file");
    await until(() => expect(one("git-go-to-file-menu")).toBeTruthy());
    type(one("git-go-to-file-menu-search"), "file1999");
    await settle();
    one("git-go-to-file-menu-src/file1999.ts")!.click();
    fixture!.detectChanges();
    await until(() => expect(block("src/file1999.ts")?.hasAttribute("data-expanded")).toBe(true));
    await until(() =>
      expect(document.activeElement).toBe(block("src/file1999.ts")?.querySelector('[data-testid="git-file-name"] button'))
    );
    expect(blocks().length).toBeLessThan(60);

    const viewed = block("src/file1999.ts")!.querySelector<HTMLElement>('[data-testid="git-file-viewed"]')!;
    (viewed.querySelector("button") ?? viewed).click();
    fixture!.detectChanges();
    await until(() => expect(block("src/file1999.ts")?.hasAttribute("data-expanded")).toBe(false));
    expect(block("src/file1999.ts")?.querySelector('[data-testid="git-file-row"]')?.getAttribute("data-viewed")).toBe("true");

    const scroll = one("git-diff-scroll")!;
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll"));
    fixture!.detectChanges();
    await until(() => expect(block("src/file0.ts")).toBeTruthy());
    // The focused row stays rendered outside the window (directive contract), and keeps the focus.
    expect(block("src/file1999.ts")).toBeTruthy();
    expect(document.activeElement).toBe(block("src/file1999.ts")?.querySelector('[data-testid="git-file-name"] button'));
    expect(block("src/file1000.ts")).toBeNull();

    press("git-more-button");
    await until(() => expect(one("git-panel-menu")).toBeTruthy());
    await settle();
    press("git-panel-menu-find");
    await until(() => expect(one("git-find-bar")).toBeTruthy());
    type(one("git-find-input"), "file1999.ts");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("1 of 1"));
    await until(() => expect(block("src/file1999.ts")).toBeTruthy());
    expect(block("src/file1999.ts")?.querySelector('[data-testid="git-file-row"]')?.getAttribute("data-viewed")).toBe("true");
  });

  it("[GP-V5] keeps comment drafts, line range, fold, loaded diff and show-all across scrolling a row out", async () => {
    const lines = Array.from({ length: 80 }, (_value, index) => `line${index + 1}`);
    const foldPatch = [
      "diff --git a/src/file0.ts b/src/file0.ts",
      "--- a/src/file0.ts",
      "+++ b/src/file0.ts",
      "@@ -10,2 +20,2 @@",
      " keep",
      "-old",
      "+new",
      "@@ -50,2 +60,2 @@",
      " end",
      "-old2",
      "+new2",
    ].join("\n");
    const bigPatch = [
      "diff --git a/src/file1.ts b/src/file1.ts",
      "--- a/src/file1.ts",
      "+++ b/src/file1.ts",
      "@@ -0,0 +1,650 @@",
      ...Array.from({ length: 650 }, (_value, index) => `+row${index + 1}`),
    ].join("\n");
    await mount(statusOf(30), {
      setup: (value) => {
        value.diff.mockImplementation((async (_workspaceId: string, path?: string) => {
          if (path === "src/file0.ts") return { diff: foldPatch };
          if (path === "src/file1.ts") return { diff: bigPatch };
          return { diff: FAKE_PATCH };
        }) as never);
        value.show.mockResolvedValue({ content: lines.join("\n") });
        value.file.mockResolvedValue({ kind: "text" as const, content: lines.join("\n"), size: 1 });
      },
    });
    const block0 = () => block("src/file0.ts")!;
    const block1 = () => block("src/file1.ts")!;
    const pressIn = (scope: HTMLElement, id: string, shiftKey = false) => {
      const host = scope.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      (host.querySelector("button") ?? host).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey }));
      fixture!.detectChanges();
    };
    const fill = (scope: HTMLElement, text: string) => {
      const field = scope.querySelector<HTMLTextAreaElement>("textarea")!;
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      fixture!.detectChanges();
    };
    const lineBox = () =>
      Array.from(block0().querySelectorAll<HTMLElement>('[data-testid="git-comment-box"]')).find((box) =>
        box.querySelector('[data-testid="git-comment-label"]')?.textContent?.includes("Line")
      );
    const lineLabel = () => lineBox()?.querySelector('[data-testid="git-comment-label"]')?.textContent?.trim();
    const reads = (path: string) => transport.diff.mock.calls.filter((call) => call[1] === path).length;

    await until(() => expect(block0()?.querySelector('[data-testid="artifact-diff-action-current-20"]')).toBeTruthy());
    pressIn(block0(), "artifact-diff-action-current-20");
    await until(() => expect(lineLabel()).toBe("Line 20"));
    pressIn(block0(), "artifact-diff-action-current-21", true);
    await until(() => expect(lineLabel()).toBe("Lines 20–21"));
    fill(lineBox()!, "line draft");

    pressIn(block0(), "git-file-comment");
    await until(() => expect(block0().querySelector('[data-testid="git-file-comment-box"]')).toBeTruthy());
    fill(block0().querySelector<HTMLElement>('[data-testid="git-file-comment-box"]')!, "file draft");

    const foldOf = (count: string) =>
      Array.from(block0().querySelectorAll<HTMLElement>('[data-testid="git-fold"]')).find((element) =>
        element.textContent?.includes(`${count} unchanged lines`)
      );
    const foldText = foldOf("38")!.querySelector<HTMLElement>('[data-testid="git-fold-text"]')!;
    (foldText.querySelector("button") ?? foldText).click();
    fixture!.detectChanges();
    await until(() => expect(block0().textContent).toContain("line30"));
    expect(foldOf("38")).toBeUndefined();

    await until(() => expect(block1()?.querySelector('[data-testid="git-diff-expand"]')).toBeTruthy());
    pressIn(block1(), "git-diff-expand");
    await until(() => expect(block1().querySelector('[data-testid="git-diff-expand"]')).toBeNull());
    const rowsBefore = block1().querySelectorAll('[data-slot="line"]').length;
    expect(rowsBefore).toBe(650);

    const focusTarget = block0().querySelector<HTMLElement>('[data-testid="git-file-name"] button')!;
    focusTarget.focus();
    fixture!.detectChanges();
    const before0 = reads("src/file0.ts");
    const before1 = reads("src/file1.ts");
    expect(before0).toBeGreaterThan(0);
    expect(before1).toBeGreaterThan(0);

    const scroll = one("git-diff-scroll")!;
    scroll.scrollTop = 5000;
    scroll.dispatchEvent(new Event("scroll"));
    fixture!.detectChanges();
    await settle();
    // The focused row stays rendered outside the window (directive contract), and keeps the focus.
    expect(block("src/file0.ts")).toBeTruthy();
    expect(block("src/file1.ts")).toBeNull();
    expect(document.activeElement).toBe(focusTarget);

    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll"));
    fixture!.detectChanges();
    await until(() => expect(block("src/file0.ts")).toBeTruthy());
    await until(() => expect(lineBox()).toBeTruthy());

    expect(reads("src/file0.ts")).toBeGreaterThan(0);
    expect(reads("src/file0.ts")).toBe(before0);
    expect(reads("src/file1.ts")).toBe(before1);
    expect(lineLabel()).toBe("Lines 20–21");
    expect(block0().querySelectorAll('[data-line-selected="true"]')).toHaveLength(2);
    expect(lineBox()!.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("line draft");
    const fileBox = block0().querySelector<HTMLElement>('[data-testid="git-file-comment-box"]')!;
    expect(fileBox.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("file draft");
    expect(block0().textContent).toContain("line30");
    expect(foldOf("38")).toBeUndefined();
    expect(block1().querySelector('[data-testid="git-diff-expand"]')).toBeNull();
    expect(block1().querySelectorAll('[data-slot="line"]').length).toBe(rowsBefore);
    expect(document.activeElement).toBe(focusTarget);
  });

  it("[GP-V5] moves focus to the diff scroll when the focused row leaves the list", async () => {
    await mount(statusOf(30));
    await until(() => expect(block("src/file0.ts")?.querySelector('[data-testid="git-file-name"] button')).toBeTruthy());
    const button = block("src/file0.ts")!.querySelector<HTMLElement>('[data-testid="git-file-name"] button')!;
    button.focus();
    fixture!.detectChanges();
    const next = statusOf(30);
    next.entries = next.entries.slice(1);
    transport.status.mockResolvedValue(next);
    await (fixture!.componentInstance as unknown as { pollStatus(): Promise<void> }).pollStatus();
    fixture!.detectChanges();
    await settle();
    await until(() => expect(block("src/file0.ts")).toBeNull());
    expect(document.activeElement).toBe(one("git-diff-scroll"));
  });

  it("[GP-V5] keeps marked lines across scrolling a row out", async () => {
    const patch = [
      "diff --git a/src/file0.ts b/src/file0.ts",
      "--- a/src/file0.ts",
      "+++ b/src/file0.ts",
      "@@ -1,2 +1,2 @@",
      "-old1",
      "-old2",
      "+new1",
      "+new2",
    ].join("\n");
    await mount(statusOf(30), {
      setup: (value) => {
        value.diff.mockImplementation((async (_workspaceId: string, path?: string) => {
          if (path === "src/file0.ts") return { diff: patch };
          return { diff: FAKE_PATCH };
        }) as never);
      },
    });
    const block0 = () => block("src/file0.ts")!;
    const pressIn = (scope: HTMLElement, id: string, shiftKey = false) => {
      const host = scope.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      (host.querySelector("button") ?? host).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey }));
      fixture!.detectChanges();
    };
    const marked = () => Array.from(block0().querySelectorAll<HTMLElement>('[data-line-selected="true"]'));
    await until(() => expect(block0().querySelector('[data-testid="artifact-diff-number-previous-1"]')).toBeTruthy());
    pressIn(block0(), "artifact-diff-number-previous-1");
    pressIn(block0(), "artifact-diff-number-previous-2", true);
    await until(() => expect(marked()).toHaveLength(2));

    const scroll = one("git-diff-scroll")!;
    scroll.scrollTop = 5000;
    scroll.dispatchEvent(new Event("scroll"));
    fixture!.detectChanges();
    await settle();
    expect(block("src/file0.ts")).toBeNull();

    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll"));
    fixture!.detectChanges();
    await until(() => expect(block("src/file0.ts")).toBeTruthy());
    await until(() => expect(marked()).toHaveLength(2));
    for (const number of [1, 2]) {
      const button = block0().querySelector<HTMLElement>(`[data-testid="artifact-diff-number-previous-${number}"]`);
      expect(button?.getAttribute("aria-pressed")).toBe("true");
    }
  });

  it("[GP-V6] a branch checkout in All branch changes reads the new diff and drops kept state and drafts", async () => {
    let branch = "branchA";
    const patchOf = (side: string) =>
      [
        "diff --git a/src/a.ts b/src/a.ts",
        "--- a/src/a.ts",
        "+++ b/src/a.ts",
        "@@ -1 +1 @@",
        `-${side}old`,
        `+${side}new`,
      ].join("\n");
    const entries = [{ path: "src/a.ts", xy: " M", unstaged: { additions: 1, deletions: 1 } }];
    const currentStatus = (): GitStatusResult => ({
      isRepo: true,
      branch,
      upstream: "origin/main",
      ahead: 0,
      behind: 0,
      root: "/w",
      repositories: ["/w"],
      truncated: false,
      entries: entries.map((entry) => ({ ...entry })),
    });
    await mount(currentStatus(), {
      setup: (value) => {
        value.status.mockImplementation(async () => currentStatus());
        value.branchChanges.mockImplementation(async () => ({
          base: { name: "main", hash: "base000" },
          entries: [{ path: "src/a.ts", letter: "M", counts: { additions: 1, deletions: 1 } }],
          truncated: false,
          commitCount: 1,
        }));
        value.branches.mockImplementation(async () => ({
          root: "/w",
          branch,
          branches: [
            { name: "branchA", current: branch === "branchA" },
            { name: "branchB", current: branch === "branchB" },
          ],
          dirtyFiles: 1,
          untrackedFiles: 0,
          conflicts: 0,
          operationInProgress: false,
        }));
        value.worktrees.mockImplementation(async () => ({
          root: "/w",
          worktrees: [
            {
              path: "/w",
              branch,
              head: branch === "branchA" ? "headA" : "headB",
              main: true,
              current: true,
              changes: 1,
            },
          ],
        }));
        value.diff.mockImplementation((async (_workspaceId: string, path?: string) =>
          path === "src/a.ts" ? { diff: patchOf(branch === "branchA" ? "branchA" : "branchB") } : { diff: FAKE_PATCH }) as never);
        value.switchBranch.mockImplementation((async (_workspaceId: string, name: string) => {
          branch = name;
          return { ok: true, branch: name };
        }) as never);
      },
    });
    await until(() => expect(one("git-filter-select")).toBeTruthy());
    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-branch")).toBeTruthy());
    press("git-filter-menu-branch");
    await until(() => expect(one("git-changes")?.getAttribute("data-filter")).toBe("branch"));
    const blockA = () => block("src/a.ts")!;
    await until(() => expect(blockA()?.textContent).toContain("branchAold"));

    await until(() => expect(blockA()?.querySelector('[data-testid="artifact-diff-action-current-1"]')).toBeTruthy());
    scopePress(blockA(), "artifact-diff-action-current-1");
    await until(() => expect(blockA()?.querySelector('[data-testid="git-comment-box"]')).toBeTruthy());
    scopeFill(blockA().querySelector<HTMLElement>('[data-testid="git-comment-box"]')!, "draft from branch A");
    scopePress(blockA(), "git-file-comment");
    await until(() => expect(blockA()?.querySelector('[data-testid="git-file-comment-box"]')).toBeTruthy());
    scopeFill(blockA().querySelector<HTMLElement>('[data-testid="git-file-comment-box"]')!, "file draft from branch A");
    const before = readsOf("src/a.ts");

    press("git-branch-select");
    await until(() => expect(one("git-branch-menu-branchB")).toBeTruthy());
    press("git-branch-menu-branchB");
    await until(() => expect(transport.switchBranch).toHaveBeenCalled());
    await until(() => expect(block("src/a.ts")?.textContent).toContain("branchBold"));
    expect(blockA().textContent).not.toContain("branchAold");
    expect(readsOf("src/a.ts")).toBeGreaterThan(before);
    expect(blockA().querySelector('[data-testid="git-comment-box"]')).toBeNull();
    expect(blockA().querySelector('[data-testid="git-file-comment-box"]')).toBeNull();
  });

  it("[GP-V7] a file that leaves the list and returns reads its new diff and drops the kept draft", async () => {
    let present = true;
    let phase = 1;
    const entries = [{ path: "src/file0.ts", xy: " M", unstaged: { additions: 1, deletions: 0 } }];
    const currentStatus = (): GitStatusResult => ({
      isRepo: true,
      branch: "main",
      upstream: "origin/main",
      ahead: 0,
      behind: 0,
      root: "/w",
      repositories: ["/w"],
      truncated: false,
      entries: present ? entries.map((entry) => ({ ...entry })) : [],
    });
    const patchOf = (side: string) =>
      [
        "diff --git a/src/file0.ts b/src/file0.ts",
        "--- a/src/file0.ts",
        "+++ b/src/file0.ts",
        "@@ -1 +1 @@",
        `-${side}old`,
        `+${side}new`,
      ].join("\n");
    await mount(currentStatus(), {
      setup: (value) => {
        value.status.mockImplementation(async () => currentStatus());
        value.diff.mockImplementation((async (_workspaceId: string, path?: string) =>
          path === "src/file0.ts" ? { diff: patchOf(phase === 1 ? "first" : "second") } : { diff: FAKE_PATCH }) as never);
      },
    });
    const block0 = () => block("src/file0.ts")!;
    await until(() => expect(block0()?.textContent).toContain("firstold"));
    await until(() => expect(block0()?.querySelector('[data-testid="artifact-diff-action-current-1"]')).toBeTruthy());
    scopePress(block0(), "artifact-diff-action-current-1");
    await until(() => expect(block0()?.querySelector('[data-testid="git-comment-box"]')).toBeTruthy());
    scopeFill(block0().querySelector<HTMLElement>('[data-testid="git-comment-box"]')!, "draft on first change");
    const before = readsOf("src/file0.ts");

    present = false;
    await (fixture!.componentInstance as unknown as { pollStatus(): Promise<void> }).pollStatus();
    await settle();
    await until(() => expect(block("src/file0.ts")).toBeNull());

    phase = 2;
    present = true;
    await (fixture!.componentInstance as unknown as { pollStatus(): Promise<void> }).pollStatus();
    await settle();
    await until(() => expect(block("src/file0.ts")?.textContent).toContain("secondold"));
    expect(block0().textContent).not.toContain("firstold");
    expect(readsOf("src/file0.ts")).toBeGreaterThan(before);
    expect(block0().querySelector('[data-testid="git-comment-box"]')).toBeNull();
  });

  it("[GP-V4] the commit dialog lists 100 files at first and the commits list one server page", async () => {
    await mount(statusOf(2000), {
      list: true,
      setup: (value) =>
        value.log.mockImplementation((async (_workspaceId: string, limit = 20, skip = 0) =>
          Array.from({ length: Math.max(0, Math.min(limit, 2000 - skip)) }, (_value, index) => commitOf(skip + index))) as never),
    });
    expect(all("git-list-commit").length).toBe(20);
    press("git-commit-button");
    await until(() => expect(one("git-commit-dialog")).toBeTruthy());
    await settle();
    const checkbox = one("git-commit-include")!;
    (checkbox.querySelector("input") ?? checkbox).click();
    fixture!.detectChanges();
    await settle();
    expect(all("git-commit-file").length).toBe(100);
  });
});
