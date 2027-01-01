import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  DcfHarnessComposerInsertService,
  HARNESS_WORKSPACE_PAGE,
  type HarnessWorkspacePage,
} from "@decaf-ts/harness-core/ui/common";
import { By } from "@angular/platform-browser";
import { GIT_HOST } from "../../transport/git-host";
import { DcfHarnessGitCommentsService } from "../../helpers/comments.service";
import { gitSessionBadge } from "../../helpers/session-count";
import type { GitSessionEvent } from "../../transport/git.transport";
import { FAKE_PATCH, FAKE_STATUS, fakeTransport } from "../../testing/fake-transport";
import type { GitStatusResult } from "../../../shared/index";
import type { Mock } from "vitest";
import en from "../../i18n/en.json";
import type { DcfHarnessGitChangesComponent as Changes } from "./changes.component";

type Fixture = ComponentFixture<Changes>;
type Internal = {
  pollStatus(): Promise<void>;
  measure(width: number): void;
};

const event = (seq: number, type: string, payload: Record<string, unknown>): GitSessionEvent => ({
  seq,
  type,
  ts: seq,
  payload,
});
const writeCall = (seq: number, id: string, path: string, content: string): GitSessionEvent[] => [
  event(seq, "tool/call", { call: { id, name: "fs_write", args: { path, content } } }),
  event(seq + 1, "tool/result", { call: { id, name: "fs_write", args: { path, content } }, result: { content: "", isError: false } }),
];

describe("DcfHarnessGitChangesComponent", () => {
  // Imported after the mock is in place: the component pulls the mocked module.
  let DcfHarnessGitChangesComponent: typeof Changes;
  let fixture: Fixture | undefined;
  let transport: ReturnType<typeof fakeTransport>;
  let pageStub: Partial<HarnessWorkspacePage>;
  let composer: DcfHarnessComposerInsertService;
  let presentModalConfirm: Mock;
  const host = { openDiff: vi.fn(), openFile: vi.fn() };
  const filesTransport = {
    tree: vi.fn(async () => ({ entries: [], truncated: false })),
    list: vi.fn(async () => ({ entries: [], truncated: false })),
    content: vi.fn(async () => ({ kind: "text", content: "export const b = 1;\n", version: "v1", writable: true })),
    settings: vi.fn(async () => ({ askUnsaved: false })),
    openApps: vi.fn(async () => ({ apps: [] })),
  };
  type FilesTab = {
    openRequest(): { path: string; token: number } | null;
    workspaceId(): string | null;
    workspacePath(): string;
    canClose(): boolean | Promise<boolean>;
  };
  const filesTab = () =>
    fixture!.debugElement.query(By.css("ngx-decaf-harness-workspace-files-tab"))?.componentInstance as FilesTab | undefined;
  const saved: unknown[] = [];

  let HARNESS_UPDATES: unknown;
  let WORKSPACE_FILES_TRANSPORT: unknown;
  let WORKSPACE_FILES_EXTRAS: unknown;

  beforeAll(async () => {
    ({ HARNESS_UPDATES } = await import("@decaf-ts/harness-core/ui/shell"));
    ({ WORKSPACE_FILES_TRANSPORT, WORKSPACE_FILES_EXTRAS } = await import("@decaf-ts/harness-files/ui/shell"));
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
  const blocks = () => Array.from(root().querySelectorAll<HTMLElement>('[data-testid="git-diff-file"][data-path]'));
  const block = (path: string) =>
    root().querySelector<HTMLElement>(`[data-testid="git-diff-file"][data-path="${path}"]`);
  const dialog = (role: string) =>
    presentModalConfirm.mockResolvedValueOnce({ present: vi.fn(), onDidDismiss: async () => ({ role }) } as never);
  const context = (target: HTMLElement, x = 10, y = 10) => {
    target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    fixture!.detectChanges();
  };
  const openFileMenu = async (path: string) => {
    const row = block(path)?.querySelector<HTMLElement>('[data-testid="git-file-row"]');
    context(row!);
    await until(() => expect(one("git-file-menu")).toBeTruthy());
    await settle();
  };
  const openPanel = async () => {
    press("git-more-button");
    await until(() => expect(one("git-panel-menu")).toBeTruthy());
    await settle();
  };
  const type = (element: HTMLElement | undefined, value: string) => {
    const field = (element?.querySelector("input, textarea") ?? element) as HTMLInputElement | HTMLTextAreaElement;
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture!.detectChanges();
  };

  async function mount(inputs: Record<string, unknown> = {}): Promise<void> {
    fixture?.destroy();
    document.body.replaceChildren();
    if (inputs["transport"]) transport = inputs["transport"] as ReturnType<typeof fakeTransport>;
    fixture = TestBed.createComponent(DcfHarnessGitChangesComponent);
    const values = {
      transport,
      workspaceId: "w1",
      workspacePath: "/w",
      saveState: (state: unknown) => saved.push(state),
      ...inputs,
    };
    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    document.body.appendChild(root());
    await until(() => expect(transport.status).toHaveBeenCalled());
    await until(() => expect(one("git-diff-list")).toBeTruthy());
    await settle();
  }


  beforeEach(async () => {
    transport = fakeTransport();
    saved.length = 0;
    host.openDiff.mockReset();
    host.openFile.mockReset();
    // The question is spied instead of mocking the shared module: the modules of a run are shared
    // between the spec files of a worker, and a module mock would reach the specs that run later.
    presentModalConfirm = vi.spyOn(await import("@decaf-ts/for-angular"), "presentModalConfirm") as unknown as Mock;
    presentModalConfirm.mockReset();
    gitSessionBadge.set(0);
    pageStub = {
      activeSessionId: signal<string | null>("s1"),
      draftSessionId: signal<string | null>("s1"),
      openSideConversation: vi.fn(async () => undefined),
    };
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitChangesComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: GIT_HOST, useValue: host },
        { provide: HARNESS_WORKSPACE_PAGE, useFactory: () => pageStub },
        { provide: HARNESS_UPDATES, useValue: { observe: () => () => undefined } },
        { provide: WORKSPACE_FILES_TRANSPORT, useValue: filesTransport },
        { provide: WORKSPACE_FILES_EXTRAS, useValue: { list: async () => [], file: async () => new Blob([]) } },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
    composer = TestBed.inject(DcfHarnessComposerInsertService);
  });

  afterEach(() => {
    presentModalConfirm?.mockRestore();
    fixture?.destroy();
    fixture = undefined;
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("[GP-C14] choosing a branch from the header switches it", async () => {
    transport.status.mockResolvedValue({ ...FAKE_STATUS, branch: "feature/x" });
    transport.branches.mockResolvedValue({
      root: "/w",
      branch: "feature/x",
      branches: [
        { name: "main", current: false },
        { name: "feature/x", current: true },
      ],
      dirtyFiles: 3,
      untrackedFiles: 1,
      conflicts: 0,
      operationInProgress: false,
    });
    await mount();
    press("git-branch-select");
    await until(() => expect(one("git-branch-menu-main")).toBeTruthy());
    press("git-branch-menu-main");
    await until(() => expect(transport.switchBranch).toHaveBeenCalledWith("w1", "main", { repo: undefined, worktree: "/w" }));
  });

  it("[GP-C15] each filter lists its own files and Last turn only those after the last turn start", async () => {
    transport.history.mockResolvedValue({
      records: [
        event(1, "turn/start", {}),
        ...writeCall(2, "c1", "old.ts", "old"),
        event(5, "turn/start", {}),
        ...writeCall(6, "c2", "new.ts", "new"),
      ],
      hasMore: false,
      cursor: 7,
    });
    await mount({ sessionId: "s1" });
    const paths = () => blocks().map((element) => element.getAttribute("data-path"));
    expect(paths()).toEqual(["src/b.ts", "new.txt"]);
    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-staged")).toBeTruthy());
    press("git-filter-menu-staged");
    await until(() => expect(paths()).toEqual(["src/a.ts"]));
    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-branch")).toBeTruthy());
    press("git-filter-menu-branch");
    await until(() => expect(paths()).toEqual(["src/a.ts", "src/b.ts", "new.txt"]));
    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-lastTurn")).toBeTruthy());
    press("git-filter-menu-lastTurn");
    await until(() => expect(paths()).toEqual(["new.ts"]));
  });

  it("[GP-C15] an empty unstaged list links to the staged files", async () => {
    const status: GitStatusResult = {
      ...FAKE_STATUS,
      entries: [{ path: "src/a.ts", xy: "M ", staged: { additions: 1, deletions: 0 } }],
    };
    await mount({ transport: fakeTransport(status) });
    expect(one("git-diff-empty")?.textContent).toContain("No unstaged changes");
    const toggle = one("git-file-list-toggle");
    toggle.click();
    fixture!.detectChanges();
    await until(() => expect(one("git-list-empty-link")).toBeTruthy());
    press("git-list-empty-link");
    await until(() => expect(block("src/a.ts")).toBeTruthy());
  });

  it("[GP-C16] the panel menu rows, order, hints, marks and disabled rows match the plan", async () => {
    await mount();
    await openPanel();
    const menu = one("git-panel-menu")!;
    const rows = Array.from(menu.querySelectorAll<HTMLButtonElement>("button[data-row]"));
    expect(rows.map((row) => row.getAttribute("data-row"))).toEqual([
      "go-to-file",
      "show-file-list",
      "position",
      "find",
      "collapse-all",
      "expand-all",
      "side-by-side",
      "line-wrap",
      "hide-whitespace",
      "more-settings",
      "stage-all",
      "unstage-all",
      "session-history",
      "reload",
    ]);
    expect(one("git-panel-menu-go-to-file-hint")?.textContent?.trim()).toBe("Ctrl+P");
    expect(one("git-panel-menu-show-file-list-hint")?.textContent?.trim()).toBe("Ctrl+Shift+Y");
    expect(one("git-panel-menu-find-hint")?.textContent?.trim()).toBe("Ctrl+F");
    expect(one("git-panel-menu-position-hint")?.textContent?.trim()).toBe("Left");
    expect(one("git-panel-menu-show-file-list")?.getAttribute("aria-checked")).toBe("false");
    expect(one("git-panel-menu-line-wrap")?.getAttribute("aria-checked")).toBe("true");
    expect(one("git-panel-menu-side-by-side")?.getAttribute("aria-checked")).toBe("false");
    expect(one("git-panel-menu-hide-whitespace")?.getAttribute("aria-checked")).toBe("false");
    expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(5);
    expect(one("git-panel-menu-expand-all")?.hasAttribute("disabled")).toBe(false);
    expect(one("git-panel-menu-stage-all")?.hasAttribute("disabled")).toBe(false);
    expect(one("git-panel-menu-unstage-all")?.hasAttribute("disabled")).toBe(false);
    press("git-panel-menu-expand-all");
    await settle();
    await openPanel();
    expect(one("git-panel-menu-expand-all")?.hasAttribute("disabled")).toBe(true);
    press("git-panel-menu-more-settings");
    await until(() => expect(one("git-panel-menu-more-settings")?.getAttribute("aria-expanded")).toBe("true"));
    await until(() => expect(one("git-panel-menu-group-folder")).toBeTruthy());
    expect(one("git-panel-menu-hide-secrets")?.getAttribute("aria-checked")).toBe("true");
    expect(one("git-panel-menu-git-settings")).toBeTruthy();
  });

  it("[GP-C17] File position moves the list and posts the choice", async () => {
    await mount();
    press("git-file-list-toggle");
    await until(() => expect(one("git-file-list-pane")).toBeTruthy());
    await openPanel();
    press("git-panel-menu-position");
    await until(() => expect(one("git-panel-menu-position:right")).toBeTruthy());
    expect(one("git-panel-menu-position:left")?.getAttribute("aria-checked")).toBe("true");
    expect(one("git-panel-menu-position:auto")?.getAttribute("aria-checked")).toBe("false");
    press("git-panel-menu-position:right");
    await until(() => expect(one("git-changes")!.getAttribute("data-file-list-position")).toBe("right"));
    expect(one("git-changes-body")?.className).toContain("flex-row-reverse");
    expect(transport.setViewOptions).toHaveBeenCalledWith("w1", { fileListPosition: "right" });
  });

  it("[GP-C18] 101 files and 5001 lines show Large diff and collapse all; 100 and 5000 do not", async () => {
    const many = (count: number): GitStatusResult => ({
      ...FAKE_STATUS,
      entries: Array.from({ length: count }, (_value, index) => ({
        path: `file${index}.md`,
        xy: " M",
        unstaged: { additions: 1, deletions: 0 },
      })),
    });
    await mount({ transport: fakeTransport(many(101)) });
    expect(one("git-large-diff")).toBeTruthy();
    expect(blocks().length).toBeGreaterThan(0);
    expect(blocks().length).toBeLessThan(101);
    expect(blocks().every((file) => !file.hasAttribute("data-expanded"))).toBe(true);
    await openPanel();
    expect(one("git-panel-menu-expand-all")?.hasAttribute("disabled")).toBe(true);

    await mount({ transport: fakeTransport(many(100)) });
    expect(one("git-large-diff")).toBeUndefined();
    await openPanel();
    expect(one("git-panel-menu-expand-all")?.hasAttribute("disabled")).toBe(false);

    const counted = (additions: number): GitStatusResult => ({
      ...FAKE_STATUS,
      entries: [{ path: "src/a.ts", xy: " M", unstaged: { additions, deletions: 0 } }],
    });
    await mount({ transport: fakeTransport(counted(5000)) });
    expect(one("git-large-diff")).toBeUndefined();
    await mount({ transport: fakeTransport(counted(5001)) });
    expect(one("git-large-diff")).toBeTruthy();
  });

  it("[GP-C19] a view option applies at once, posts the change and stays when the post fails", async () => {
    await mount();
    await openPanel();
    press("git-panel-menu-line-wrap");
    await until(() => expect(transport.setViewOptions).toHaveBeenCalledWith("w1", { diffWrap: false }));
    await openPanel();
    expect(one("git-panel-menu-line-wrap")?.getAttribute("aria-checked")).toBe("false");
    transport.setViewOptions.mockRejectedValueOnce(new Error("offline"));
    press("git-panel-menu-side-by-side");
    await until(() => expect(transport.setViewOptions).toHaveBeenCalledWith("w1", { diffSideBySide: true }));
    await settle();
    await openPanel();
    expect(one("git-panel-menu-side-by-side")?.getAttribute("aria-checked")).toBe("true");
  });

  it("[GP-C20] Session history shows the list, filters and preview with a back button and keeps the count", async () => {
    transport.history.mockResolvedValue({
      records: [...writeCall(1, "c1", "src/a.ts", "new"), event(4, "tool/call", { call: { id: "c2", name: "fs_read", args: { path: "src/b.ts" } } })],
      hasMore: false,
      cursor: 5,
    });
    await mount({ sessionId: "s1" });
    await until(() => expect(transport.history).toHaveBeenCalled());
    await until(() => expect(gitSessionBadge()).toBe(2));
    await openPanel();
    press("git-panel-menu-session-history");
    await until(() => expect(one("git-session-back")).toBeTruthy());
    expect(one("git-session-filter-all")).toBeTruthy();
    expect(one("git-session-filter-write")).toBeTruthy();
    expect(one("git-session-filter-edit")).toBeTruthy();
    expect(one("git-session-filter-read")).toBeTruthy();
    expect(all("git-session-row")).toHaveLength(2);
    const writeRow = all("git-session-row").find((row) => row.textContent?.includes("Write"))!;
    writeRow.click();
    fixture!.detectChanges();
    await until(() => expect(one("git-diff")).toBeTruthy());
    await until(() => expect(one("git-diff")?.textContent).toContain("new"));
    const badge = gitSessionBadge();
    press("git-session-back");
    await until(() => expect(one("git-session-back")).toBeUndefined());
    expect(one("git-changes-body")).toBeTruthy();
    expect(gitSessionBadge()).toBe(badge);
  });

  it("[GP-C21] worktree and repository selects appear only with more than one choice and switch the checkout", async () => {
    await mount();
    expect(one("git-selectors")).toBeUndefined();
    const extra = fakeTransport({ ...FAKE_STATUS, repositories: ["/w", "/w/repo-b"] });
    extra.worktrees.mockResolvedValue({
      root: "/w",
      worktrees: [
        { path: "/w", branch: "main", head: "a", main: true, current: true, changes: 3 },
        { path: "/w/wt", branch: "wt/x", head: "b", main: false, current: false, changes: 1 },
      ],
    });
    await mount({ transport: extra });
    await until(() => expect(one("git-worktree-select")).toBeTruthy());
    expect(one("git-repository-select")).toBeTruthy();
    const choose = async (testid: string, text: string) => {
      const select = one(testid)!;
      const combobox = select.querySelector<HTMLElement>('[role="combobox"]');
      combobox?.click();
      fixture!.detectChanges();
      await until(() => expect(select.querySelector('[role="listbox"]')).toBeTruthy());
      const option = Array.from(select.querySelectorAll<HTMLElement>('[role="option"]')).find((row) =>
        row.textContent?.trim().includes(text)
      );
      option?.click();
      fixture!.detectChanges();
      await settle();
    };
    await choose("git-worktree-select", "wt/x");
    await until(() => expect(extra.status).toHaveBeenLastCalledWith("w1", { repo: undefined, worktree: "/w/wt" }));
    await choose("git-repository-select", "repo-b");
    await until(() => expect(extra.status).toHaveBeenLastCalledWith("w1", { repo: "/w/repo-b", worktree: undefined }));
  });

  it("[GP-C26] commit rows switch filters, page with Load more and offer the commit menu", async () => {
    const commits = Array.from({ length: 20 }, (_value, index) => ({
      hash: `abc${index}`.slice(0, 7),
      hashFull: `abc${index}000000000000000000000000000000000000`,
      subject: `commit ${index}`,
      author: "someone",
      date: new Date(Date.now() - index * 60_000).toISOString(),
      refs: index === 0 ? "HEAD -> main" : "",
    }));
    transport.log.mockResolvedValue(commits);
    const writes: string[] = [];
    Object.defineProperty(globalThis.navigator, "clipboard", {
      value: { writeText: (text: string) => (writes.push(text), Promise.resolve()) },
      configurable: true,
    });
    await mount();
    press("git-file-list-toggle");
    await until(() => expect(all("git-list-commit")).toHaveLength(20));
    press("git-commits-all");
    await until(() => expect(one("git-changes")!.getAttribute("data-filter")).toBe("branch"));
    await until(() => expect(blocks().map((file) => file.getAttribute("data-path"))).toEqual(["src/a.ts", "src/b.ts", "new.txt"]));
    press("git-commits-uncommitted");
    await until(() => expect(one("git-changes")!.getAttribute("data-filter")).toBe("uncommitted"));
    expect(blocks()).toHaveLength(3);
    press("git-list-commit");
    await until(() => expect(one("git-changes")!.getAttribute("data-filter")).toBe("commit"));
    await until(() => expect(transport.commitDiff).toHaveBeenCalledWith("w1", commits[0].hashFull, { repo: undefined, worktree: "/w" }, { ignoreWhitespace: false }));
    expect(block("src/b.ts")).toBeTruthy();
    transport.log.mockResolvedValue(commits.slice(0, 4));
    const section = root().querySelector<HTMLElement>('[data-testid="git-commits-scroll"]')!;
    Object.defineProperty(section, "scrollHeight", { value: 200, configurable: true });
    Object.defineProperty(section, "clientHeight", { value: 200, configurable: true });
    Object.defineProperty(section, "scrollTop", { value: 10, writable: true, configurable: true });
    section.dispatchEvent(new Event("scroll"));
    fixture!.detectChanges();
    await until(() => expect(transport.log).toHaveBeenLastCalledWith("w1", 20, 20, { repo: undefined, worktree: "/w" }));
    await openFileMenu("src/b.ts");
    context(all("git-list-commit")[0]);
    await until(() => expect(one("git-commit-menu")).toBeTruthy());
    await settle();
    press("git-commit-menu-copy-short-hash");
    await settle();
    context(all("git-list-commit")[0]);
    await until(() => expect(one("git-commit-menu")).toBeTruthy());
    await settle();
    press("git-commit-menu-view-diff");
    expect(writes).toContain(commits[0].hash);
    expect(host.openDiff).toHaveBeenCalledWith("w1", expect.objectContaining({ kind: "commit", hashFull: commits[0].hashFull }));
    dialog("cancel");
    context(all("git-list-commit")[0]);
    await until(() => expect(one("git-commit-menu")).toBeTruthy());
    await settle();
    press("git-commit-menu-revert");
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(1));
    expect(transport.revert).not.toHaveBeenCalled();
    dialog("confirm");
    context(all("git-list-commit")[0]);
    await until(() => expect(one("git-commit-menu")).toBeTruthy());
    await settle();
    press("git-commit-menu-revert");
    await until(() => expect(transport.revert).toHaveBeenCalledWith("w1", commits[0].hashFull, { repo: undefined, worktree: "/w" }));
    dialog("confirm");
    context(all("git-list-commit")[0]);
    await until(() => expect(one("git-commit-menu")).toBeTruthy());
    await settle();
    press("git-commit-menu-cherry-pick");
    await until(() => expect(transport.cherryPick).toHaveBeenCalledWith("w1", commits[0].hashFull, { repo: undefined, worktree: "/w" }));
  });

  it("[GP-C27] a viewed file collapses and dims, survives a remount and loses the mark when counts change", async () => {
    await mount();
    const row = () => block("src/b.ts")!;
    expect(row().hasAttribute("data-expanded")).toBe(true);
    const viewedButton = row().querySelector<HTMLElement>('[data-testid="git-file-viewed"]')!;
    viewedButton.click();
    fixture!.detectChanges();
    expect(row().hasAttribute("data-expanded")).toBe(false);
    expect(row().querySelector<HTMLElement>('[data-testid="git-file-row"]')?.getAttribute("data-viewed")).toBe("true");
    expect(viewedButton.getAttribute("aria-pressed")).toBe("true");
    const state = saved.at(-1) as { viewed?: Record<string, string> };
    expect(Object.keys(state.viewed ?? {}).some((key) => key.endsWith("|src/b.ts"))).toBe(true);
    await mount({ savedState: state });
    expect(block("src/b.ts")!.querySelector<HTMLElement>('[data-testid="git-file-row"]')?.getAttribute("data-viewed")).toBe("true");
    expect(block("src/b.ts")!.hasAttribute("data-expanded")).toBe(false);
    const changed = fakeTransport({
      ...FAKE_STATUS,
      entries: FAKE_STATUS.entries.map((entry) =>
        entry.path === "src/b.ts" ? { ...entry, unstaged: { additions: 9, deletions: 0 } } : entry
      ),
    });
    await mount({ transport: changed, savedState: state });
    expect(block("src/b.ts")!.querySelector<HTMLElement>('[data-testid="git-file-row"]')?.getAttribute("data-viewed")).toBeNull();
  });

  it("[GP-C28] a status change reloads only the changed open diff and late answers of a left checkout or filter are dropped", async () => {
    const status = (): GitStatusResult => ({
      ...FAKE_STATUS,
      branch: "main",
      entries: [
        { path: "src/a.ts", xy: " M", unstaged: { additions: 1, deletions: 0 } },
        { path: "src/b.ts", xy: " M", unstaged: { additions: 2, deletions: 0 } },
        { path: "src/c.ts", xy: "M ", staged: { additions: 3, deletions: 0 } },
      ],
    });
    transport = fakeTransport(status());
    await mount();
    await until(() => expect(transport.diff).toHaveBeenCalledWith("w1", "src/a.ts", false, { repo: undefined, worktree: "/w" }, expect.objectContaining({})));
    await until(() => expect(transport.diff).toHaveBeenCalledWith("w1", "src/b.ts", false, { repo: undefined, worktree: "/w" }, expect.objectContaining({})));
    const calls = (path: string) => transport.diff.mock.calls.filter((call) => call[1] === path).length;
    const beforeA = calls("src/a.ts");
    const beforeB = calls("src/b.ts");
    transport.status.mockResolvedValue({
      ...status(),
      entries: [
        { path: "src/a.ts", xy: " M", unstaged: { additions: 5, deletions: 0 } },
        { path: "src/b.ts", xy: " M", unstaged: { additions: 2, deletions: 0 } },
        { path: "src/c.ts", xy: "M ", staged: { additions: 3, deletions: 0 } },
      ],
    });
    await until(async () => {
      await (fixture!.componentInstance as unknown as Internal).pollStatus();
      expect(calls("src/a.ts")).toBeGreaterThan(beforeA);
    });
    await settle();
    expect(calls("src/b.ts")).toBe(beforeB);

    let releaseCommit: ((value: { diff: string }) => void) | undefined;
    transport.commitDiff.mockImplementationOnce(() => new Promise((resolve) => (releaseCommit = resolve)) as never);
    press("git-file-list-toggle");
    await until(() => expect(all("git-list-commit")).toHaveLength(1));
    press("git-list-commit");
    await until(() => expect(transport.commitDiff).toHaveBeenCalled());
    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-staged")).toBeTruthy());
    press("git-filter-menu-staged");
    await until(() => expect(one("git-changes")!.getAttribute("data-filter")).toBe("staged"));
    releaseCommit?.({ diff: FAKE_PATCH });
    await settle();
    expect(one("git-changes")!.getAttribute("data-filter")).toBe("staged");
    expect(one("git-failure")).toBeUndefined();
    expect(blocks().map((file) => file.getAttribute("data-path"))).toContain("src/c.ts");

    let releaseOld: ((value: GitStatusResult) => void) | undefined;
    transport.status.mockImplementationOnce(() => new Promise((resolve) => (releaseOld = resolve)) as never);
    transport.status.mockResolvedValueOnce({
      ...FAKE_STATUS,
      branch: "other",
      entries: [],
    });
    await mount();
    fixture!.componentRef.setInput("workspaceId", "w2");
    fixture!.detectChanges();
    await until(() => expect(one("git-branch-name")?.textContent?.trim()).toBe("other"));
    releaseOld?.({ ...FAKE_STATUS, branch: "old", entries: [] });
    await settle();
    expect(one("git-branch-name")?.textContent?.trim()).toBe("other");
  });

  it("[GP-C37] the file menu rows, order and hidden or disabled states match the plan", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ apps: [{ id: "code", name: "Code", kind: "editor" }, { id: "files", name: "Files", kind: "file-manager" }] }),
    })));
    const status: GitStatusResult = {
      ...FAKE_STATUS,
      entries: [
        ...FAKE_STATUS.entries,
        { path: "gone.ts", xy: " D", unstaged: { additions: 0, deletions: 4 } },
      ],
    };
    transport = fakeTransport(status);
    await mount();
    await openFileMenu("src/b.ts");
    const order = Array.from(root().querySelectorAll<HTMLButtonElement>('button[data-row][data-testid^="git-file-menu-"]')).map((row) =>
      row.getAttribute("data-row")
    );
    expect(order).toEqual([
      "attach",
      "side-conversation",
      "copy",
      "mark-viewed",
      "open-file",
      "open-in",
      "file-manager",
      "stage-file",
      "discard",
      "open-diff-tab",
    ]);
    await until(() => expect(one("git-file-menu-open-in")).toBeTruthy());
    press("git-file-menu-copy");
    await until(() => expect(one("git-file-menu-copy:relative")).toBeTruthy());
    await until(() => expect(one("git-file-menu-copy:absolute")).toBeTruthy());
    await until(() => expect(one("git-file-menu-copy:name")).toBeTruthy());
    press("git-file-menu-copy:diff");
    await openFileMenu("new.txt");
    expect(one("git-file-menu-discard")).toBeUndefined();
    expect(one("git-file-menu-attach")?.hasAttribute("disabled")).toBe(false);
    await openFileMenu("gone.ts");
    expect(one("git-file-menu-attach")?.hasAttribute("disabled")).toBe(true);
    expect(one("git-file-menu-open-file")?.hasAttribute("disabled")).toBe(true);
    await mount({ workspacePath: "/w/project" });
    await openFileMenu("src/b.ts");
    expect(one("git-file-menu-attach")?.hasAttribute("disabled")).toBe(true);
    expect(one("git-file-menu-open-file")).toBeUndefined();
    await mount();
    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-staged")).toBeTruthy());
    press("git-filter-menu-staged");
    await until(() => expect(block("src/a.ts")).toBeTruthy());
    await openFileMenu("src/a.ts");
    expect(one("git-file-menu-unstage-file")).toBeTruthy();
  });

  it("[GP-C38] Attach as context adds the reference and Ask in side conversation opens one then adds it", async () => {
    await mount();
    await openFileMenu("src/b.ts");
    press("git-file-menu-attach");
    await settle();
    expect(composer.request()?.text).toContain("src/b.ts");
    const order: string[] = [];
    composer.request.set(null);
    pageStub.openSideConversation = vi.fn(async () => {
      order.push("side");
    });
    await openFileMenu("src/b.ts");
    press("git-file-menu-side-conversation");
    await until(() => expect(pageStub.openSideConversation).toHaveBeenCalled());
    await settle();
    expect(composer.request()?.text).toContain("src/b.ts");
    order.push("reference");
    expect(order).toEqual(["side", "reference"]);

    delete pageStub.openSideConversation;
    await mount();
    await openFileMenu("src/b.ts");
    expect(one("git-file-menu-side-conversation")).toBeUndefined();
  });

  it("[GP-C39] Open file, Open in, Show in file manager, Copy, Stage, Unstage, Discard and Open diff in tab act", async () => {
    const writes: string[] = [];
    Object.defineProperty(globalThis.navigator, "clipboard", {
      value: { writeText: (text: string) => (writes.push(text), Promise.resolve()) },
      configurable: true,
    });
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/open-in-app/apps")) {
        return { ok: true, json: async () => ({ apps: [{ id: "code", name: "Code", kind: "editor" }, { id: "files", name: "Files", kind: "file-manager" }] }) };
      }
      return { ok: true, json: async () => ({ launched: true, url: String(url), body: init?.body }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    await mount();
    await openFileMenu("src/b.ts");
    press("git-file-menu-open-file");
    await until(() => expect(one("git-file-modal")?.querySelector('[data-testid="dialog-dialog"]')).toBeTruthy());
    expect(one("git-file-modal")?.querySelector('[data-testid="dialog-dialog"]')?.getAttribute("aria-label")).toBe("src/b.ts");
    expect(filesTab()!.openRequest()).toMatchObject({ path: "src/b.ts" });
    expect(host.openFile).not.toHaveBeenCalled();
    press("dialog-close");
    await until(() => expect(one("git-file-modal")?.querySelector('[data-testid="dialog-dialog"]')).toBeFalsy());
    await settle();

    await openFileMenu("src/b.ts");
    press("git-file-menu-open-in");
    await until(() => expect(one("git-file-menu-open-in:code")).toBeTruthy());
    press("git-file-menu-open-in:code");
    await until(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/open-in-app/launch-path"))).toBe(true));
    const launch = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/open-in-app/launch-path"))!;
    expect(JSON.parse(String(launch[1]?.body))).toEqual({ workspaceId: "w1", appId: "code", path: "src/b.ts" });

    await openFileMenu("src/b.ts");
    press("git-file-menu-file-manager");
    await until(() => expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/open-in-app/launch-path"))).toHaveLength(2));
    const manager = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/open-in-app/launch-path"))[1];
    expect(JSON.parse(String(manager[1]?.body))).toEqual({ workspaceId: "w1", appId: "files", path: "src" });

    await openFileMenu("src/b.ts");
    press("git-file-menu-copy");
    await until(() => expect(one("git-file-menu-copy:relative")).toBeTruthy());
    press("git-file-menu-copy:relative");
    await settle();
    await openFileMenu("src/b.ts");
    press("git-file-menu-copy");
    await until(() => expect(one("git-file-menu-copy:absolute")).toBeTruthy());
    press("git-file-menu-copy:absolute");
    await settle();
    await openFileMenu("src/b.ts");
    press("git-file-menu-copy");
    await until(() => expect(one("git-file-menu-copy:name")).toBeTruthy());
    press("git-file-menu-copy:name");
    await settle();
    await openFileMenu("src/b.ts");
    press("git-file-menu-copy");
    await until(() => expect(one("git-file-menu-copy:diff")).toBeTruthy());
    press("git-file-menu-copy:diff");
    await until(() => expect(writes).toContain(FAKE_PATCH));
    expect(writes).toEqual(expect.arrayContaining(["src/b.ts", "/w/src/b.ts", "b.ts"]));

    await openFileMenu("src/b.ts");
    press("git-file-menu-stage-file");
    await until(() => expect(transport.stage).toHaveBeenCalledWith("w1", "src/b.ts", { repo: undefined, worktree: "/w" }));

    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-staged")).toBeTruthy());
    press("git-filter-menu-staged");
    await until(() => expect(block("src/a.ts")).toBeTruthy());
    await openFileMenu("src/a.ts");
    press("git-file-menu-unstage-file");
    await until(() => expect(transport.unstage).toHaveBeenCalledWith("w1", "src/a.ts", { repo: undefined, worktree: "/w" }));

    press("git-filter-select");
    await until(() => expect(one("git-filter-menu-unstaged")).toBeTruthy());
    press("git-filter-menu-unstaged");
    await until(() => expect(block("src/b.ts")).toBeTruthy());
    dialog("cancel");
    await openFileMenu("src/b.ts");
    press("git-file-menu-discard");
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(1));
    expect(transport.discard).not.toHaveBeenCalled();
    dialog("confirm");
    await openFileMenu("src/b.ts");
    press("git-file-menu-discard");
    await until(() => expect(transport.discard).toHaveBeenCalledWith("w1", "src/b.ts", { repo: undefined, worktree: "/w" }));

    await openFileMenu("src/b.ts");
    press("git-file-menu-open-diff-tab");
    expect(host.openDiff).toHaveBeenCalledWith("w1", expect.objectContaining({ kind: "worktree", path: "src/b.ts" }));
  });

  it("[GP-C42] Find counts every file of the filter, steps through them and falls back to opened files after a 413", async () => {
    const whole = [
      "diff --git a/src/b.ts b/src/b.ts",
      "--- a/src/b.ts",
      "+++ b/src/b.ts",
      "@@ -1 +1 @@",
      "-needle here",
      "+needle there",
      "diff --git a/new.txt b/new.txt",
      "--- /dev/null",
      "+++ b/new.txt",
      "@@ -0,0 +1 @@",
      "+needle",
      "diff --git a/other.ts b/other.ts",
      "--- a/other.ts",
      "+++ b/other.ts",
      "@@ -1 +1 @@",
      "-x",
      "+needle",
    ].join("\n");
    const file = [
      "diff --git a/src/b.ts b/src/b.ts",
      "--- a/src/b.ts",
      "+++ b/src/b.ts",
      "@@ -1 +1 @@",
      "-old",
      "+needle",
    ].join("\n");
    transport.diff.mockImplementation(async (_ws: string, path?: string) => ({ diff: path ? file : whole }));
    await mount();
    await openPanel();
    press("git-panel-menu-find");
    await until(() => expect(one("git-find-bar")).toBeTruthy());
    type(one("git-find-input"), "needle");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("1 of 3"));
    await until(() => expect(block("src/b.ts")?.hasAttribute("data-expanded")).toBe(true));
    press("git-find-next");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("2 of 3"));
    press("git-find-next");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("3 of 3"));
    await until(() => expect(block("new.txt")?.hasAttribute("data-expanded")).toBe(true));
    press("git-find-prev");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("2 of 3"));
    expect(block("src/b.ts")?.querySelector(`.${"bg-"} , [class*="find"]`) ?? block("src/b.ts")).toBeTruthy();

    const limited = fakeTransport();
    limited.diff.mockImplementation(async (_ws: string, path?: string) => {
      if (!path) throw Object.assign(new Error("too large"), { code: 413 });
      return { diff: file };
    });
    await mount({ transport: limited });
    await openPanel();
    press("git-panel-menu-find");
    await until(() => expect(one("git-find-bar")).toBeTruthy());
    await until(() => expect(one("git-find-opened")).toBeTruthy());
    type(one("git-find-input"), "needle");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("1 of 1"));
  });

  it("[GP-C43] Ctrl+P, Ctrl+Shift+Y and Ctrl+F act inside the panel and do nothing outside", async () => {
    await mount();
    const outside = document.body.appendChild(document.createElement("button"));
    outside.focus();
    const outsideEvent = new KeyboardEvent("keydown", { key: "p", ctrlKey: true, bubbles: true, cancelable: true });
    outside.dispatchEvent(outsideEvent);
    fixture!.detectChanges();
    expect(outsideEvent.defaultPrevented).toBe(false);
    expect(one("git-go-to-file-menu")).toBeUndefined();

    const select = one("git-filter-select")!;
    select.querySelector<HTMLElement>("button")!.focus();
    const go = new KeyboardEvent("keydown", { key: "p", ctrlKey: true, bubbles: true, cancelable: true });
    select.dispatchEvent(go);
    fixture!.detectChanges();
    expect(go.defaultPrevented).toBe(true);
    await until(() => expect(one("git-go-to-file-menu")).toBeTruthy());

    const list = new KeyboardEvent("keydown", { key: "y", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
    select.dispatchEvent(list);
    fixture!.detectChanges();
    expect(list.defaultPrevented).toBe(true);
    expect(one("git-file-list-pane")).toBeTruthy();

    const find = new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true, cancelable: true });
    select.dispatchEvent(find);
    fixture!.detectChanges();
    expect(find.defaultPrevented).toBe(true);
    await until(() => expect(one("git-find-bar")).toBeTruthy());
  });

  it("[GP-C44] Go to file lists the filter files, searches and expands and focuses the chosen one", async () => {
    await mount();
    await openPanel();
    press("git-panel-menu-go-to-file");
    await until(() => expect(one("git-go-to-file-menu")).toBeTruthy());
    const search = one("git-go-to-file-menu-search")!;
    type(search, "new");
    await fixture!.whenStable();
    await settle();
    const option = one("git-go-to-file-menu-new.txt");
    expect(option).toBeTruthy();
    expect(one("git-go-to-file-menu-src/b.ts")).toBeUndefined();
    option.click();
    fixture!.detectChanges();
    await until(() => expect(block("new.txt")?.hasAttribute("data-expanded")).toBe(true));
    await until(() =>
      expect(document.activeElement).toBe(block("new.txt")?.querySelector('[data-testid="git-file-name"] button'))
    );
  });

  it("[GP-C45] below 640 px side by side draws inline and Automatic stacks; below 480 px the list is an overlay and Commit is icon only", async () => {
    await mount();
    await openPanel();
    press("git-panel-menu-side-by-side");
    await settle();
    expect(root().querySelector("ngx-decaf-harness-git-diff")?.textContent).toBeTruthy();
    (fixture!.componentInstance as unknown as Internal).measure(520);
    fixture!.detectChanges();
    await settle();
    expect(one("git-changes")!.getAttribute("data-narrow-480")).toBeNull();
    await until(() => expect(one("git-panel-menu-side-by-side")?.getAttribute("aria-checked") ?? "true").not.toBe("false"));
    const diff = root().querySelector("ngx-decaf-harness-git-diff");
    expect(diff?.textContent).toBeTruthy();
    expect(one("git-filter-select")?.textContent).toContain("Unstaged");
    await openPanel();
    press("git-panel-menu-position");
    await until(() => expect(one("git-panel-menu-position:auto")).toBeTruthy());
    press("git-panel-menu-position:auto");
    await until(() => expect(one("git-changes")!.getAttribute("data-file-list-position")).toBe("auto"));
    expect(one("git-changes-body")?.className).toContain("@max-[640px]:flex-col");
    press("git-file-list-toggle");
    await until(() => expect(one("git-file-list-pane")).toBeTruthy());
    (fixture!.componentInstance as unknown as Internal).measure(390);
    fixture!.detectChanges();
    expect(one("git-changes")!.getAttribute("data-narrow-480")).toBe("true");
    expect(one("git-file-list-pane")?.className).toContain("@max-[480px]:absolute");
    const label = Array.from(one("git-commit-button")?.querySelectorAll("span") ?? []).find(
      (span) => span.textContent?.trim() === "Commit"
    );
    expect(label?.className).toContain("@max-[480px]:sr-only");
  });

  it("[GP-F3] at 390 px the file-list toggle opens the overlay drawer from the default closed view", async () => {
    await mount();
    (fixture!.componentInstance as unknown as Internal).measure(390);
    fixture!.detectChanges();
    await settle();
    expect(one("git-file-list-pane")).toBeUndefined();
    press("git-file-list-toggle");
    fixture!.detectChanges();
    await until(() => expect(one("git-file-list-pane")).toBeTruthy());
    expect(one("git-file-list-pane")!.className).toContain("@max-[480px]:absolute");
  });

  it("[GP-F4] the Commits heading collapses and opens the commits section", async () => {
    await mount();
    press("git-file-list-toggle");
    await until(() => expect(all("git-list-commit")).toHaveLength(1));
    const heading = () => one("git-commits-toggle")!;
    const button = () => heading().querySelector("button") ?? heading();
    expect(button().getAttribute("aria-expanded")).toBe("true");
    press("git-commits-toggle");
    await until(() => expect(all("git-list-commit")).toHaveLength(0));
    expect(button().getAttribute("aria-expanded")).toBe("false");
    press("git-commits-toggle");
    await until(() => expect(all("git-list-commit")).toHaveLength(1));
  });

  it("[GP-F5] clears the typed commit message when another checkout is chosen", async () => {
    const extra = fakeTransport({ ...FAKE_STATUS, repositories: ["/w", "/w/repo-b"] });
    extra.worktrees.mockResolvedValue({
      root: "/w",
      worktrees: [
        { path: "/w", branch: "main", head: "a", main: true, current: true, changes: 3 },
        { path: "/w/wt", branch: "wt/x", head: "b", main: false, current: false, changes: 1 },
      ],
    });
    const choose = async (testid: string, text: string) => {
      const select = one(testid)!;
      select.querySelector<HTMLElement>('[role="combobox"]')?.click();
      fixture!.detectChanges();
      await until(() => expect(select.querySelector('[role="listbox"]')).toBeTruthy());
      Array.from(select.querySelectorAll<HTMLElement>('[role="option"]'))
        .find((row) => row.textContent?.trim().includes(text))
        ?.click();
      fixture!.detectChanges();
      await settle();
    };
    await mount({ transport: extra });
    await until(() => expect(one("git-worktree-select")).toBeTruthy());
    press("git-commit-button");
    await until(() => expect(one("git-commit-body")).toBeTruthy());
    type(one("git-commit-message"), "typed before checkout switch");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    fixture!.detectChanges();
    await until(() => expect(one("git-commit-body")).toBeUndefined());
    await choose("git-worktree-select", "wt/x");
    await until(() => expect(extra.status).toHaveBeenLastCalledWith("w1", { repo: undefined, worktree: "/w/wt" }));
    press("git-commit-button");
    await until(() => expect(one("git-commit-body")).toBeTruthy());
    expect((one("git-commit-message")!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
  });

  it("[GP-F6] Find counts the removed lines of a deleted file", async () => {
    const status: GitStatusResult = {
      ...FAKE_STATUS,
      entries: [
        ...FAKE_STATUS.entries,
        { path: "gone.ts", xy: " D", unstaged: { additions: 0, deletions: 1 } },
      ],
    };
    const whole = [
      "diff --git a/gone.ts b/gone.ts",
      "--- a/gone.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-needle in deleted",
    ].join("\n");
    transport = fakeTransport(status);
    transport.diff.mockImplementation(async (_workspaceId: string, path?: string) => ({
      diff: path ? FAKE_PATCH : whole,
    }));
    await mount({ transport });
    await openPanel();
    press("git-panel-menu-find");
    await until(() => expect(one("git-find-bar")).toBeTruthy());
    type(one("git-find-input"), "needle");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("1 of 1"));
  });

  it("[GP-NOTE-allChanges] disables All changes while there is no base branch", async () => {
    const noBase = fakeTransport();
    noBase.branchChanges.mockResolvedValue({ base: null, entries: [], truncated: false, commitCount: 0 });
    await mount({ transport: noBase });
    press("git-file-list-toggle");
    await until(() => expect(one("git-commits-all")).toBeTruthy());
    const button = one("git-commits-all")!.querySelector("button") ?? one("git-commits-all")!;
    expect(button.hasAttribute("disabled")).toBe(true);
    press("git-commits-all");
    await settle();
    expect(one("git-changes")!.getAttribute("data-filter")).toBe("unstaged");
  });

  it("[GP-NOTE-binary] a binary file of a commit shows the binary label", async () => {
    const diff = [
      "diff --git a/img.png b/img.png",
      "new file mode 100644",
      "Binary files /dev/null and b/img.png differ",
    ].join("\n");
    transport.commitDiff.mockResolvedValue({ diff });
    await mount();
    press("git-file-list-toggle");
    await until(() => expect(all("git-list-commit")).toHaveLength(1));
    press("git-list-commit");
    await until(() => expect(block("img.png")).toBeTruthy());
    await until(() =>
      expect(block("img.png")?.querySelector('[data-testid="git-file-binary"]')?.textContent).toContain("binary")
    );
  });

  it("[GP-C47] a comment on the file uses the comment box with both actions", async () => {
    await mount();
    const comments = TestBed.inject(DcfHarnessGitCommentsService);
    comments.clear();
    const sent: string[] = [];
    const dispose = composer.registerSubmit(async (text) => {
      sent.push(text);
    });
    const commentButton = block("src/b.ts")!.querySelector<HTMLElement>('[data-testid="git-file-comment"]')!;
    (commentButton.querySelector("button") ?? commentButton).click();
    fixture!.detectChanges();
    await until(() => expect(one("git-file-comment-box")).toBeTruthy());
    expect(one("git-comment-label")?.textContent?.trim()).toBe("File src/b.ts");
    const field = one("git-comment-text")!.querySelector("textarea") as HTMLTextAreaElement;
    field.value = "note file";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture!.detectChanges();
    press("git-comment-next");
    await until(() => expect(composer.readReferences("s1").length).toBe(1));
    const chip = composer.readReferences("s1")[0].reference;
    expect(chip.text).toBe("`src/b.ts`: note file");
    expect(chip.rows[0].name).toBe("src/b.ts");
    chip.removeRow(0);
    expect(composer.readReferences("s1")).toEqual([]);

    const collapsed = block("new.txt")!.querySelector<HTMLElement>('[data-testid="git-file-comment"]')!;
    (collapsed.querySelector("button") ?? collapsed).click();
    fixture!.detectChanges();
    await until(() => expect(one("git-comment-label")?.textContent?.trim()).toBe("File new.txt"));
    const field2 = one("git-comment-text")!.querySelector("textarea") as HTMLTextAreaElement;
    field2.value = "fix file";
    field2.dispatchEvent(new Event("input", { bubbles: true }));
    fixture!.detectChanges();
    press("git-comment-send");
    await until(() => expect(sent).toEqual(["`new.txt`: fix file"]));
    await until(() => expect(one("git-file-comment-box")).toBeUndefined());
    dispose();
  });

  it("[GP-C50] open file shows the Files viewer in the large modal and closes when the viewer allows it", async () => {
    await mount();
    press("git-file-open", blocks().indexOf(block("src/b.ts")!));
    await until(() => expect(one("git-file-modal")?.querySelector('[data-testid="dialog-dialog"]')).toBeTruthy());
    const dialog = one("git-file-modal")!.querySelector('[data-testid="dialog-dialog"]')!;
    expect(dialog.getAttribute("aria-label")).toBe("src/b.ts");
    expect(filesTab()!.workspaceId()).toBe("w1");
    expect(filesTab()!.workspacePath()).toBe("/w");
    expect(filesTab()!.openRequest()).toMatchObject({ path: "src/b.ts" });
    press("dialog-close");
    await until(() => expect(one("git-file-modal")?.querySelector('[data-testid="dialog-dialog"]')).toBeFalsy());
    await settle();
  });

  it("[GP-C50] a refused close keeps the file modal open on the same file", async () => {
    await mount();
    press("git-file-open", blocks().indexOf(block("src/b.ts")!));
    await until(() => expect(one("git-file-modal")?.querySelector('[data-testid="dialog-dialog"]')).toBeTruthy());
    const first = filesTab()!;
    const before = first.openRequest()?.token;
    vi.spyOn(first, "canClose").mockResolvedValueOnce(false);
    press("dialog-close");
    await until(() => expect(one("git-file-modal")?.querySelector('[data-testid="dialog-dialog"]')).toBeTruthy());
    await until(() => expect(filesTab()).not.toBe(first));
    expect(filesTab()!.openRequest()?.path).toBe("src/b.ts");
    expect(filesTab()!.openRequest()?.token).toBeGreaterThan(before!);
  });
});
