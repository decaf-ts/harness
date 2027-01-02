import { Component, input, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, HARNESS_WORKSPACE_PAGE, HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import type { HarnessWorkspacePage } from "@decaf-ts/harness-core/ui/common";
import { of } from "rxjs";
import { GIT_WORKSPACE_UPDATES } from "../../../shared/index";
import { GIT_HOST } from "../../transport/git-host";
import { DcfHarnessGitHostService } from "../../helpers/host.service";
import { fakeTransport } from "../../testing/fake-transport";
import { DcfHarnessGitBranchComponent } from "./branch.component";

const BRANCHES = {
  root: "/w",
  branch: "main",
  branches: [
    { name: "main", current: true },
    { name: "feature/x", current: false },
    { name: "bugfix/y", current: false },
  ],
  dirtyFiles: 3,
  untrackedFiles: 1,
  conflicts: 0,
  operationInProgress: false,
};

const TRANSLATIONS = {
  harness: {
    git: {
      selector: {
        search: "Search branches",
        empty: "No matching branches",
        detached: "Detached HEAD",
        dirty: "Uncommitted changes: {count} files",
        create: "Create and switch to new branch…",
        graph: "Git Graph",
        aria: "Branch",
        toast: { switchSuccess: "Switched to branch {branchName}" },
        createDialog: {
          title: "Create and switch to new branch",
          description: "Create a new local branch.",
          nameLabel: "Branch name",
          placeholder: "For example, feature/git-branch-switcher",
          confirm: "Create and switch",
          cancel: "Cancel",
        },
        graphDialog: {
          title: "Git Graph",
          subtitle: "{count} commits across {lanes} lanes",
          loading: "Loading…",
          loadMore: "Load more",
          retry: "Retry",
          empty: "No commits",
        },
        error: {
          conflictsPresent: "The repository still has unresolved conflicts.",
          trackedOverwrite:
            "Switch failed because tracked files would be overwritten: {paths}.",
          untrackedOverwrite:
            "Switch failed because untracked files would be overwritten: {paths}.",
          moreFiles: "{count} more files",
          pathsSeparator: ", ",
          invalidBranchName: "The branch name is invalid. Enter a different name.",
          invalidWorktreeName: "The worktree name is invalid. Enter a different name.",
          requestFailed: "Branch operation failed: {error}",
          internal: "The operation failed. Please try again.",
        },
        worktree: {
          create: "Start a new session in a worktree…",
          manage: "Manage worktrees…",
          dialog: {
            title: "Start a new session in a worktree",
            description: "Create an isolated worktree.",
            nameLabel: "Worktree name",
            namePlaceholder: "For example, fix-login-race",
            baseLabel: "Base branch",
            confirm: "Create and start session",
            cancel: "Cancel",
          },
          manager: {
            title: "Worktree Manager",
            loading: "Loading…",
            empty: "No managed worktrees",
            main: "main checkout",
            detached: "detached HEAD",
            remove: "Remove",
            forceConfirm: "This worktree has uncommitted changes. Force-remove it?",
            forceYes: "Force remove",
            deleteBranch: "Also delete the branch",
            close: "Close",
            loss: { "uncommitted-files": "Uncommitted files", "own-commits": "Commits that exist only there" },
          },
        },
      },
    },
  },
};

/** The page of the pane that draws the branch seat in the test below. */
let panePage: HarnessWorkspacePage | null = null;

/** Draws the branch selector inside the page of its own pane. */
@Component({
  selector: "ngx-test-branch-pane",
  standalone: true,
  imports: [DcfHarnessGitBranchComponent],
  providers: [{ provide: HARNESS_WORKSPACE_PAGE, useFactory: () => panePage }],
  template: `<ngx-decaf-harness-git-branch [workspaceId]="'w1'" [transport]="transport()" />`,
})
class BranchPaneHostComponent {
  readonly transport = input<ReturnType<typeof fakeTransport> | undefined>(undefined);
}

describe("DcfHarnessGitBranchComponent", () => {
  let fixture: ComponentFixture<DcfHarnessGitBranchComponent>;
  let transport: ReturnType<typeof fakeTransport>;
  let order: string[];
  let observed: Array<{ name: string; id: string; changed: () => void; stopped: boolean }>;
  const observe = vi.fn((name: string, id: string, changed: () => void) => {
    const entry = { name, id, changed, stopped: false };
    observed.push(entry);
    order.push(`observe:${name}:${id}`);
    return () => {
      entry.stopped = true;
      order.push(`stop:${name}:${id}`);
    };
  });
  const host = { openSessionAt: vi.fn(), forgetWorkspace: vi.fn(), openFile: vi.fn(), openDiff: vi.fn() };

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (testid: string) =>
    Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];
  const press = (testid: string, index = 0) => {
    const element = all(testid)[index];
    (element.querySelector("button") ?? element).click();
    fixture.detectChanges();
  };
  const until = (assert: () => void) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      assert();
    });
  const type = (testid: string, value: string) => {
    const input = one(testid).querySelector("input") as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
  };
  const escape = () => {
    const target = (document.activeElement as HTMLElement | null) ?? document.body;
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    );
    fixture.detectChanges();
  };

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(DcfHarnessGitBranchComponent);
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.detectChanges();
    await until(() => expect(one("git-branch-trigger")).toBeTruthy());
  }

  beforeEach(async () => {
    transport = fakeTransport();
    transport.branches.mockResolvedValue(BRANCHES);
    host.openSessionAt.mockReset().mockResolvedValue(undefined);
    host.forgetWorkspace.mockReset();
    order = [];
    observed = [];
    panePage = null;
    observe.mockClear();
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitBranchComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UPDATES, useValue: { observe } },
        { provide: HARNESS_WORKSPACE_PAGE, useFactory: () => panePage },
        { provide: GIT_HOST, useValue: host }],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", TRANSLATIONS);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  it("draws nothing outside a repository and the branch with the selector inside one", async () => {
    transport.status.mockResolvedValueOnce({
      isRepo: false,
      repositories: [],
      entries: [],
      truncated: false,
    });
    fixture = TestBed.createComponent(DcfHarnessGitBranchComponent);
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.detectChanges();
    await until(() => expect(all("git-branch")).toHaveLength(0));
    transport.status.mockResolvedValue({
      isRepo: true,
      branch: "main",
      repositories: ["/w"],
      entries: [],
      truncated: false,
    });
    await mount();
    expect(one("git-branch-name").textContent?.trim()).toBe("main");
  });

  it("C34 opens, searches, switches with the success text, and switches again after a refusal", async () => {
    await mount();    press("git-branch-trigger");
    expect(all("git-branch-row")).toHaveLength(3);
    expect(one("git-branch-dirty").querySelector("ngx-decaf-badge")?.textContent?.trim()).toBe(
      "Uncommitted changes: 3 files"
    );
    type("git-branch-search", "FEAT");
    expect(all("git-branch-row")).toHaveLength(1);
    expect(all("git-branch-row")[0].textContent).toContain("feature/x");

    transport.switchBranch.mockResolvedValueOnce({
      ok: false,
      error: {
        code: "tracked-changes-would-be-overwritten",
        message: "tracked",
        paths: ["a.ts", "b.ts"],
        moreFiles: 3,
      },
    });
    press("git-branch-row");
    await until(() =>
      expect(one("git-branch-error").textContent).toContain(
        'Switch failed because tracked files would be overwritten: "a.ts", "b.ts" 3 more files.'
      )
    );
    expect(transport.switchBranch).toHaveBeenCalledWith("w1", "feature/x");

    transport.switchBranch.mockResolvedValueOnce({ ok: true, branch: "feature/x" });
    press("git-branch-row");
    await until(() =>
      expect(one("git-branch-success").textContent).toContain("Switched to branch feature/x")
    );
    await until(() => expect(one("git-branch-popover")).toBeUndefined());
  });

  it("focuses the name field of the create branch and create worktree dialogs", async () => {
    await mount();
    document.body.appendChild(root());
    try {
      press("git-branch-trigger");
      press("git-branch-create");
      await until(() => expect(one("git-create-branch-dialog")).toBeTruthy());
      const branchInput = one("git-branch-name-input").querySelector("input");
      await until(() => expect(document.activeElement).toBe(branchInput));
      press("git-create-branch-cancel");
      await until(() => expect(one("git-create-branch-dialog")).toBeUndefined());

      press("git-branch-trigger");
      press("git-branch-worktree-create");
      await until(() => expect(one("git-create-worktree-dialog")).toBeTruthy());
      const worktreeInput = one("git-worktree-name-input").querySelector("input");
      await until(() => expect(document.activeElement).toBe(worktreeInput));
    } finally {
      root().remove();
    }
  });

  it("C34 creates a branch, refuses an invalid name and closes the form on Escape", async () => {
    await mount();
    press("git-branch-trigger");
    press("git-branch-create");
    await until(() => expect(one("git-create-branch-dialog")).toBeTruthy());
    expect(one("git-create-branch-confirm").querySelector("button")?.disabled).toBe(true);
    type("git-branch-name-input", "foo..bar");
    press("git-create-branch-confirm");
    expect(one("git-branch-name-error").textContent).toContain(
      "The branch name is invalid"
    );
    expect(transport.createBranch).not.toHaveBeenCalled();
    type("git-branch-name-input", "feature/awesome");
    press("git-create-branch-confirm");
    await until(() => expect(transport.createBranch).toHaveBeenCalledWith("w1", "feature/awesome"));
    await until(() => expect(one("git-create-branch-dialog")).toBeUndefined());

    press("git-branch-trigger");
    press("git-branch-create");
    await until(() => expect(one("git-create-branch-dialog")).toBeTruthy());
    escape();
    expect(one("git-create-branch-dialog")).toBeUndefined();
  });

  it("C34 starts a session in a new worktree and rolls the worktree back when registration fails", async () => {
    await mount();
    press("git-branch-trigger");
    press("git-branch-worktree-create");
    await until(() => expect(one("git-create-worktree-dialog")).toBeTruthy());
    type("git-worktree-name-input", "Fix Login Bug!");
    transport.addWorktree.mockResolvedValueOnce({
      ok: true,
      path: "/w/.harness/worktrees/fix-login-bug",
      branch: "wt/fix-login-bug",
      name: "fix-login-bug",
    });
    host.openSessionAt.mockRejectedValueOnce(new Error("register failed"));
    press("git-create-worktree-confirm");
    await until(() =>
      expect(transport.removeWorktree).toHaveBeenCalledWith(
        "w1",
        "/w/.harness/worktrees/fix-login-bug",
        { acceptLosses: ["uncommitted-files"] }
      )
    );
    await until(() =>
      expect(one("git-worktree-error").textContent).toContain("register failed")
    );
    host.openSessionAt.mockResolvedValueOnce(undefined);
    transport.addWorktree.mockResolvedValueOnce({
      ok: true,
      path: "/w/.harness/worktrees/fix-login-bug",
      branch: "wt/fix-login-bug",
      name: "fix-login-bug",
    });
    press("git-create-worktree-confirm");
    await until(() =>
      expect(host.openSessionAt).toHaveBeenLastCalledWith("/w/.harness/worktrees/fix-login-bug")
    );
    await until(() => expect(one("git-create-worktree-dialog")).toBeUndefined());
  });

  it("C34 removes a worktree with its branch checkbox and forces a dirty one only from its row", async () => {
    const worktrees = {
      root: "/w",
      worktrees: [
        { path: "/w", branch: "main", head: "1234567890", main: true, current: true, changes: 0 },
        { path: "/w/wt/fix", branch: "wt/fix", head: "abcdef1234", main: false, current: false, changes: 2 },
        { path: "/w/other", branch: "other", head: "9999999999", main: false, current: false, changes: 0 },
      ],
    };
    transport.worktrees.mockResolvedValue(worktrees);
    await mount();
    press("git-branch-trigger");
    press("git-branch-worktree-manage");
    await until(() => expect(all("git-worktree-row")).toHaveLength(3));
    expect(one("git-worktree-main")).toBeTruthy();
    expect(all("git-worktree-delete-branch")).toHaveLength(1);
    expect(one("git-worktree-delete-branch").tagName).toBe("NGX-DECAF-CHECKBOX");
    (one("git-worktree-delete-branch").querySelector("input") as HTMLInputElement).click();
    fixture.detectChanges();
    transport.removeWorktree
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "worktree-dirty", message: "dirty", losses: ["uncommitted-files"] },
      })
      .mockResolvedValueOnce({ ok: true });
    press("git-worktree-remove", 0);
    await until(() => expect(one("git-worktree-force")).toBeTruthy());
    expect(transport.removeWorktree).toHaveBeenLastCalledWith("w1", "/w/wt/fix", {
      deleteBranch: true,
    });
    press("git-worktree-force-yes");
    await until(() =>
      expect(transport.removeWorktree).toHaveBeenLastCalledWith("w1", "/w/wt/fix", {
        acceptLosses: ["uncommitted-files"],
        deleteBranch: true,
      })
    );
    await until(() => expect(one("git-worktree-force")).toBeUndefined());
    expect(host.forgetWorkspace).toHaveBeenCalledWith("/w/wt/fix");
  });

  it("[GP-C36] C34 loads the graph in pages read-only and Escape leaves the graph and the manager open", async () => {
    transport.graph.mockResolvedValue({
      root: "/w",
      branch: "main",
      entries: [
        {
          hash: "abc1234",
          hashFull: "abc1234def",
          parents: [],
          subject: "first commit",
          message: "",
          author: "someone",
          authorTime: 1000,
          refs: ["HEAD -> main"],
        },
      ],
      hasMore: true,
    });
    await mount();
    press("git-branch-trigger");
    press("git-branch-graph");
    await until(() => expect(one("git-graph-dialog")).toBeTruthy());
    await until(() => expect(all("git-graph-row")).toHaveLength(1));
    expect(transport.graph).toHaveBeenCalledWith("w1", 200);
    expect(one("git-graph-dialog").textContent).toContain("1 commits across 1 lanes");
    all("git-graph-row")[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    fixture.detectChanges();
    expect(one("git-graph-menu-view-diff")).toBeUndefined();
    expect(one("git-graph-more")).toBeUndefined();
    scrollGraphToBottom();
    await until(() => expect(transport.graph).toHaveBeenLastCalledWith("w1", 101));
    escape();
    expect(one("git-graph-dialog")).toBeTruthy();
    press("dialog-close");
    expect(one("git-graph-dialog")).toBeUndefined();
  });

  function scrollGraphToBottom(): void {
    const body = one("dialog-body")!;
    Object.defineProperty(body, "scrollHeight", { value: 400, configurable: true });
    Object.defineProperty(body, "clientHeight", { value: 200, configurable: true });
    Object.defineProperty(body, "scrollTop", { value: 300, writable: true, configurable: true });
    body.dispatchEvent(new Event("scroll"));
    fixture.detectChanges();
  }

  const WORKTREES = {
    root: "/w",
    worktrees: [
      { path: "/w", branch: "main", head: "1234567890", main: true, current: true, changes: 0 },
      { path: "/w/wt/fix", branch: "wt/fix", head: "abcdef1234", main: false, current: false, changes: 2 },
    ],
  };

  async function manager(): Promise<void> {
    transport.worktrees.mockResolvedValue(WORKTREES);
    await mount();
    press("git-branch-trigger");
    press("git-branch-worktree-manage");
    await until(() => expect(all("git-worktree-row")).toHaveLength(2));
  }

  it("names each loss before force and shows the warning of a removal", async () => {
    await manager();
    transport.removeWorktree
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "worktree-dirty", message: "dirty", losses: ["uncommitted-files", "own-commits"] },
      })
      .mockResolvedValueOnce({ ok: true, warning: "branch was kept" } as never);
    press("git-worktree-remove");
    await until(() => expect(one("git-worktree-force")).toBeTruthy());
    expect(one("git-worktree-force").textContent).toContain("Uncommitted files");
    expect(one("git-worktree-force").textContent).toContain("Commits that exist only there");
    press("git-worktree-force-yes");
    await until(() => expect(one("git-worktree-warning").textContent).toContain("branch was kept"));
  });

  it("offers no Remove on a checkout it did not create and words a kept branch itself", async () => {
    transport.worktrees.mockResolvedValue({
      ...WORKTREES,
      worktrees: [
        { ...WORKTREES.worktrees[0], managed: false },
        { ...WORKTREES.worktrees[1], managed: true },
        { path: "/elsewhere", branch: "other", head: "9999999999", main: false, current: false, changes: 0, managed: false },
      ],
    } as never);
    await mount();
    press("git-branch-trigger");
    press("git-branch-worktree-manage");
    await until(() => expect(all("git-worktree-row")).toHaveLength(3));
    expect(all("git-worktree-remove")).toHaveLength(1);
    transport.removeWorktree.mockResolvedValueOnce({ ok: true, warning: "server text", keptBranch: "wt/fix" } as never);
    press("git-worktree-remove");
    await until(() =>
      expect(one("git-worktree-warning").textContent).toContain("harness.git.selector.worktree.manager.branchKept")
    );
  });

  it("shows nothing of the previous workspace after a change, late answers included", async () => {
    await manager();
    let answer!: (value: never) => void;
    transport.removeWorktree.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    press("git-worktree-remove");
    fixture.componentRef.setInput("workspaceId", "w2");
    fixture.detectChanges();
    expect(one("git-worktree-manager")).toBeUndefined();
    answer({ ok: false, error: { code: "internal", message: "late" } } as never);
    await fixture.whenStable();
    await until(() => expect(one("git-branch-trigger")).toBeTruthy());
    press("git-branch-trigger");
    press("git-branch-worktree-manage");
    await until(() => expect(all("git-worktree-row")).toHaveLength(2));
    expect(one("git-worktree-manager-error")).toBeUndefined();
  });

  it("unregisters the worktree workspace when the session cannot start there", async () => {
    await mount();
    press("git-branch-trigger");
    press("git-branch-worktree-create");
    await until(() => expect(one("git-create-worktree-dialog")).toBeTruthy());
    type("git-worktree-name-input", "late");
    host.openSessionAt.mockRejectedValueOnce(new Error("no session"));
    press("git-create-worktree-confirm");
    await until(() => expect(host.forgetWorkspace).toHaveBeenCalledWith("/w/.harness/worktrees/late"));
  });

  it("draws a panel wide enough for its actions", async () => {
    await mount();
    press("git-branch-trigger");
    const panel = one("git-branch-worktree-manage").closest('[class*="absolute"]')!;
    expect(panel.className).toContain("w-80");
    expect(panel.className).not.toContain("w-64");
  });

  it("drops the question when the branch box changes, and asks again with the present losses", async () => {
    await manager();
    const asked = (losses: string[]) =>
      ({ ok: false, error: { code: "worktree-dirty", message: "dirty", losses } }) as never;
    transport.removeWorktree.mockResolvedValueOnce(asked(["uncommitted-files"]));
    press("git-worktree-remove");
    await until(() => expect(one("git-worktree-force")).toBeTruthy());
    (one("git-worktree-delete-branch").querySelector("input") as HTMLInputElement).click();
    await until(() => expect(one("git-worktree-force")).toBeUndefined());

    transport.removeWorktree.mockResolvedValueOnce(asked(["uncommitted-files"]));
    press("git-worktree-remove");
    await until(() => expect(one("git-worktree-force")).toBeTruthy());
    transport.removeWorktree.mockResolvedValueOnce(asked(["uncommitted-files", "own-commits"]));
    press("git-worktree-force-yes");
    await until(() => expect(one("git-worktree-force").textContent).toContain("Commits that exist only there"));
    expect(transport.removeWorktree).toHaveBeenLastCalledWith("w1", "/w/wt/fix", {
      acceptLosses: ["uncommitted-files"],
      deleteBranch: true,
    });
  });

  it("C12 observes the new workspace before leaving the old one, reads again when told, and stops when destroyed", async () => {
    await mount();
    expect(observe).toHaveBeenCalledWith(GIT_WORKSPACE_UPDATES, "w1", expect.any(Function));
    transport.status.mockClear();
    transport.branches.mockClear();
    fixture.componentRef.setInput("workspaceId", "w2");
    fixture.detectChanges();
    await until(() => expect(order).toContain("observe:GitWorkspace:w2"));
    expect(order).toEqual(["observe:GitWorkspace:w1", "observe:GitWorkspace:w2", "stop:GitWorkspace:w1"]);
    const second = observed.find((entry) => entry.id === "w2")!;
    const reads = transport.status.mock.calls.length;
    second.changed();
    await until(() => expect(transport.status.mock.calls.length).toBe(reads + 1));
    fixture.destroy();
    expect(second.stopped).toBe(true);
    fixture = undefined as never;
  });
  it("a new worktree opens in the pane that asked for it", async () => {
    const activeA = signal<string | null>(null);
    const pageA = {
      workspaces: signal([]),
      sessions: signal([]),
      activeWorkspaceId: activeA,
      activeSessionId: signal<string | null>(null),
      draftSessionId: signal<string | null>(null),
      activeWorkspace: signal(null),
      activeSession: signal(null),
      activeTitle: signal(""),
      selectedModel: signal(null),
      selectedEffort: signal(null),
      approvalMode: signal("edits"),
      newSessionIsolationAvailable: signal(false),
      newSessionIsolate: signal(false),
      newSessionIsolating: signal(false),
      setNewSessionIsolate: vi.fn(),
      refresh: vi.fn(async () => undefined),
      selectWorkspace: vi.fn(async (id: string) => {
        activeA.set(id);
      }),
      newSession: vi.fn(async () => undefined),
    } as unknown as HarnessWorkspacePage;
    const pageB = {
      workspaces: signal([]),
      sessions: signal([]),
      activeWorkspaceId: signal<string | null>("focused-ws"),
      activeSessionId: signal<string | null>(null),
      draftSessionId: signal<string | null>(null),
      activeWorkspace: signal(null),
      activeSession: signal(null),
      activeTitle: signal(""),
      selectedModel: signal(null),
      selectedEffort: signal(null),
      approvalMode: signal("edits"),
      newSessionIsolationAvailable: signal(false),
      newSessionIsolate: signal(false),
      newSessionIsolating: signal(false),
      setNewSessionIsolate: vi.fn(),
      refresh: vi.fn(async () => undefined),
      selectWorkspace: vi.fn(async () => undefined),
      newSession: vi.fn(async () => undefined),
    } as unknown as HarnessWorkspacePage;
    panePage = pageA;
    const transport = fakeTransport();
    transport.branches.mockResolvedValue(BRANCHES);
    transport.addWorktree.mockResolvedValueOnce({
      ok: true,
      path: "/w/.harness/worktrees/fix-login-bug",
      branch: "wt/fix-login-bug",
      name: "fix-login-bug",
    });
    const api = { createWorkspace: vi.fn(() => of({ workspace: { workspaceId: "wt-ws" } })) };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [BranchPaneHostComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UPDATES, useValue: { observe } },
        { provide: HARNESS_WORKSPACE_PAGE, useValue: pageB },
        { provide: HarnessUiApi, useValue: api },
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: HARNESS_UI_API_TOKEN, useValue: () => undefined },
        DcfHarnessGitHostService,
        { provide: GIT_HOST, useExisting: DcfHarnessGitHostService },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", TRANSLATIONS);
    translate.setDefaultLang("en");
    translate.use("en");
    const host = TestBed.createComponent(BranchPaneHostComponent);
    const settle = (assert: () => void) =>
      vi.waitFor(() => {
        host.detectChanges();
        assert();
      });
    host.componentRef.setInput("transport", transport);
    host.detectChanges();
    await settle(() => expect(host.nativeElement.querySelector('[data-testid="git-branch-trigger"]')).toBeTruthy());
    const click = (testid: string) => {
      const element = host.nativeElement.querySelector(`[data-testid="${testid}"]`) as HTMLElement;
      (element.querySelector("button") ?? element).click();
      host.detectChanges();
    };
    click("git-branch-trigger");
    click("git-branch-worktree-create");
    await settle(() => expect(host.nativeElement.querySelector('[data-testid="git-create-worktree-dialog"]')).toBeTruthy());
    const input = host.nativeElement.querySelector('[data-testid="git-worktree-name-input"] input') as HTMLInputElement;
    input.value = "Fix Login Bug!";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    host.detectChanges();
    click("git-create-worktree-confirm");
    await settle(() => expect(pageA.selectWorkspace).toHaveBeenCalledWith("wt-ws"));
    await settle(() => expect(pageA.newSession).toHaveBeenCalledTimes(1));
    expect(pageB.selectWorkspace).not.toHaveBeenCalled();
    expect(pageB.newSession).not.toHaveBeenCalled();
    panePage = null;
    host.destroy();
  });


  it("[GP-F2] loads the next graph page by scrolling the modal body, with no Load more button or footer", async () => {
    transport.graph.mockResolvedValue({
      root: "/w",
      branch: "main",
      entries: [
        {
          hash: "abc1234",
          hashFull: "abc1234def",
          parents: [],
          subject: "first commit",
          message: "",
          author: "someone",
          authorTime: 1000,
          refs: ["HEAD -> main"],
        },
      ],
      hasMore: true,
    });
    await mount();
    press("git-branch-trigger");
    press("git-branch-graph");
    await until(() => expect(one("git-graph-dialog")).toBeTruthy());
    await until(() => expect(all("git-graph-row")).toHaveLength(1));
    expect(one("git-graph-more")).toBeUndefined();
    expect(one("dialog-footer")).toBeUndefined();
    scrollGraphToBottom();
    await until(() => expect(transport.graph).toHaveBeenLastCalledWith("w1", 101));
  });

  it("retries a failed first graph page with the initial page size", async () => {
    transport.graph.mockRejectedValueOnce(new Error("boom"));
    await mount();
    press("git-branch-trigger");
    press("git-branch-graph");
    await until(() => expect(one("git-graph-more-error")).toBeTruthy());
    expect(transport.graph).toHaveBeenCalledWith("w1", 200);
    transport.graph.mockResolvedValue({
      root: "/w",
      branch: "main",
      entries: [
        {
          hash: "abc1234",
          hashFull: "abc1234def",
          parents: [],
          subject: "first commit",
          message: "",
          author: "someone",
          authorTime: 1000,
          refs: ["HEAD -> main"],
        },
      ],
      hasMore: false,
    });
    press("git-graph-retry");
    await until(() => expect(all("git-graph-row")).toHaveLength(1));
    expect(transport.graph).toHaveBeenLastCalledWith("w1", 200);
  });

  it("[GP-F2] draws no graph footer when there are no more commits", async () => {
    transport.graph.mockResolvedValue({
      root: "/w",
      branch: "main",
      entries: [
        {
          hash: "abc1234",
          hashFull: "abc1234def",
          parents: [],
          subject: "first commit",
          message: "",
          author: "someone",
          authorTime: 1000,
          refs: ["HEAD -> main"],
        },
      ],
      hasMore: false,
    });
    await mount();
    press("git-branch-trigger");
    press("git-branch-graph");
    await until(() => expect(one("git-graph-dialog")).toBeTruthy());
    await until(() => expect(all("git-graph-row")).toHaveLength(1));
    expect(one("git-graph-more")).toBeUndefined();
    expect(one("dialog-footer")).toBeUndefined();
  });
});
