import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { TranslateModule } from "@ngx-translate/core";
import { GIT_HOST } from "../../transport/git-host";
import { layoutGraph } from "../../helpers/graph-layout";
import { gitSessionBadge } from "../../helpers/session-count";
import { FAKE_STATUS, fakeTransport } from "../../testing/fake-transport";
import type { DcfHarnessGitChangesComponent as Changes } from "./changes.component";

// The mocked module is read while the imports load: the spy is created before them.
const { presentModalConfirm } = vi.hoisted(() => ({ presentModalConfirm: vi.fn() }));
vi.mock("@decaf-ts/for-angular", async (original) => ({
  ...(await original<typeof import("@decaf-ts/for-angular")>()),
  presentModalConfirm,
}));

const call = (ts: number, id: string, name: string, args: object, result?: object) => [
  { seq: ts, type: "tool/call", ts, payload: { call: { id, name, args } } },
  ...(result ? [{ seq: ts + 1, type: "tool/result", ts, payload: { call: { id, name, args }, result } }] : []),
];

describe("DcfHarnessGitChangesComponent", () => {
  // Imported after the mock is in place: the component pulls the mocked module.
  let DcfHarnessGitChangesComponent: typeof Changes;
  beforeAll(async () => {
    ({ DcfHarnessGitChangesComponent } = await import("./changes.component"));
  });

  let fixture: ComponentFixture<Changes>;
  let transport: ReturnType<typeof fakeTransport>;
  const host = { openDiff: vi.fn(), openFile: vi.fn() };
  const saved: unknown[] = [];

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (testid: string) => Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];
  const press = (testid: string, index = 0) => {
    const element = all(testid)[index];
    (element.querySelector("button") ?? element).click();
    fixture.detectChanges();
  };
  const openTab = (index: number) => {
    one("git-tabs").querySelectorAll<HTMLElement>('[role="tab"]')[index].click();
    fixture.detectChanges();
  };
  const until = (assert: () => void) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      assert();
    });

  async function mount(inputs: Record<string, unknown> = {}): Promise<void> {
    fixture = TestBed.createComponent(DcfHarnessGitChangesComponent);
    const all = { transport, workspaceId: "w1", workspacePath: "/w", saveState: (state: unknown) => saved.push(state), ...inputs };
    for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await until(() => expect(one("git-footer")).toBeTruthy());
  }

  beforeEach(async () => {
    transport = fakeTransport();
    saved.length = 0;
    host.openDiff.mockReset();
    presentModalConfirm.mockReset();
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitChangesComponent, TranslateModule.forRoot()],
      providers: [{ provide: GIT_HOST, useValue: host }],
    }).compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.replaceChildren();
  });

  const REPOSITORIES = [
    "/w/repo-alpha",
    "/w/repo-beta",
    "/w/repo-gamma",
    "/w/repo-delta",
    "/w/group-epsilon",
    "/w/group-zeta",
    "/w/eta",
    "/w/an-extraordinarily-long-repository-name-that-is-cut",
  ];
  const openRepositories = async (): Promise<{
    select: HTMLElement;
    trigger: HTMLElement;
    field: HTMLInputElement;
    listbox: HTMLElement;
    rows: () => HTMLElement[];
  }> => {
    transport = fakeTransport({ ...FAKE_STATUS, repositories: REPOSITORIES });
    await mount();
    document.body.appendChild(root());
    const select = one("git-repository");
    const trigger = select.querySelector<HTMLElement>('[role="combobox"]')!;
    trigger.click();
    await until(() => expect(select.querySelector('[role="listbox"]')).toBeTruthy());
    const field = select.querySelector<HTMLInputElement>("input")!;
    const listbox = select.querySelector<HTMLElement>('[role="listbox"]')!;
    return {
      select,
      trigger,
      field,
      listbox,
      rows: () => Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]')),
    };
  };
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 8; turn += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };

  it("the repository selector filters above six repositories in a bounded panel", async () => {
    const { select, trigger, field, listbox, rows } = await openRepositories();
    await until(() => expect(document.activeElement).toBe(field));
    expect(field.getAttribute("aria-label")).toBe("component.select.search");
    expect(trigger.querySelector("span")!.className).toContain("truncate");
    expect(listbox.contains(field)).toBe(false);
    expect(field.compareDocumentPosition(listbox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const dropdown = listbox.parentElement!;
    expect(dropdown.className).toContain("max-w-[min(20rem,calc(100vw-1rem))]");
    expect(dropdown.classList.contains("flex")).toBe(true);
    expect(dropdown.classList.contains("flex-col")).toBe(true);
    expect(dropdown.classList.contains("max-h-[min(20rem,calc(100dvh-8rem))]")).toBe(true);
    expect(field.parentElement!.nextElementSibling).toBe(listbox);
    expect(listbox.classList.contains("min-h-0")).toBe(true);
    expect(listbox.classList.contains("flex-1")).toBe(true);
    expect(listbox.classList.contains("overflow-y-auto")).toBe(true);
    expect(Array.from(listbox.classList).some((name) => name.startsWith("max-h-"))).toBe(false);
    const options = rows();
    expect(options).toHaveLength(REPOSITORIES.length);
    expect(options[0].className).toContain("[&>span]:truncate");
    expect(options[0].getAttribute("aria-selected")).toBe("true");
    expect(options[0].querySelector("ngx-decaf-icon")).toBeTruthy();
    expect(options[1].getAttribute("aria-selected")).toBe("false");
    expect(options[1].querySelector("ngx-decaf-icon")).toBeNull();
    expect(select.querySelector('[role="listbox"] [role="option"]')).toBeTruthy();
  });

  it("filters the repositories without regard to case, says when none matches, and picks by pointer", async () => {
    const { select, field, rows } = await openRepositories();
    const type = async (text: string): Promise<void> => {
      field.value = text;
      field.dispatchEvent(new Event("input"));
      await settle();
    };
    await type("GAMM");
    expect(rows().map((row) => row.textContent?.trim())).toEqual(["repo-gamma"]);
    await type("GROUP");
    expect(rows().map((row) => row.textContent?.trim())).toEqual(["group-epsilon", "group-zeta"]);
    await type("does-not-exist");
    expect(rows()).toEqual([]);
    expect(select.querySelector('[role="status"]')?.textContent).toContain("component.select.no_results");
    await type("gamma");
    rows()[0].click();
    await settle();
    const chosen = one("git-repository");
    await until(() => expect(one("git-repository").querySelector('[role="listbox"]')).toBeNull());
    expect(chosen.querySelector('[role="combobox"]')?.textContent).toContain("repo-gamma");
    expect(document.activeElement).toBe(chosen.querySelector('[role="combobox"]'));
    await until(() => expect(transport.status).toHaveBeenLastCalledWith("w1", { repo: "/w/repo-gamma", worktree: "/w" }));
  });

  it("moves through the repositories, picks with the keyboard, and Escape gives the focus back", async () => {
    const { field } = await openRepositories();
    expect(field.getAttribute("aria-activedescendant")).toMatch(/-option-0$/);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    fixture.detectChanges();
    expect(field.getAttribute("aria-activedescendant")).toMatch(/-option-1$/);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    const chosen = one("git-repository");
    await until(() => expect(one("git-repository").querySelector('[role="listbox"]')).toBeNull());
    expect(chosen.querySelector('[role="combobox"]')?.textContent).toContain("repo-beta");
    expect(document.activeElement).toBe(chosen.querySelector('[role="combobox"]'));
    await until(() => expect(transport.status).toHaveBeenLastCalledWith("w1", { repo: "/w/repo-beta", worktree: "/w" }));
    chosen.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    await until(() => expect(one("git-repository").querySelector('[role="listbox"]')).toBeTruthy());
    const again = one("git-repository").querySelector<HTMLInputElement>("input")!;
    await until(() => expect(document.activeElement).toBe(again));
    again.value = "group";
    again.dispatchEvent(new Event("input"));
    await settle();
    expect(one("git-repository").querySelectorAll('[role="option"]')).toHaveLength(2);
    again.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();
    await until(() => expect(one("git-repository").querySelector('[role="listbox"]')).toBeNull());
    expect(document.activeElement).toBe(one("git-repository").querySelector('[role="combobox"]'));
    expect(transport.status).not.toHaveBeenCalledWith("w1", { repo: "/w/group-epsilon", worktree: "/w" });
  });

  it("C27 the git lens draws status in bands and folders", async () => {
    await mount();
    await until(() => expect(all("git-file-row")).toHaveLength(3));
    expect(one("git-staged").textContent).toContain("a.ts");
    expect(one("git-unstaged").textContent).toContain("b.ts");
    expect(all("git-folder-row")).toHaveLength(2);
    expect(one("git-branch").querySelector('[role="combobox"]')!.getAttribute("aria-label")).toBe("harness.git.branch");
    press("git-folder-row", 0);
    expect(all("git-file-row")).toHaveLength(2);
  });

  it("C29 the git lens acts by its controls", async () => {
    await mount();
    await until(() => expect(all("git-row-action")).toHaveLength(3));
    press("git-row-action", 1);
    press("git-stage-all");
    await until(() => expect(transport.stage).toHaveBeenCalled());
    await until(() => expect(one("git-generate")).toBeTruthy());
    await until(() => expect(one("git-generate").querySelector("button")?.disabled).toBeFalsy());
    press("git-generate");
    await until(() => expect(one("git-message").querySelector("input")?.value).toBe("suggested"));
    expect(one("git-message").querySelector("input")!.getAttribute("aria-label")).toBe("harness.git.commitPlaceholder");
    expect(transport.commit).not.toHaveBeenCalled();
    transport.commit.mockRejectedValueOnce(new Error("hook said no"));
    const enter = () =>
      one("git-message").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
    enter();
    await until(() => expect(one("git-error").textContent).toContain("hook said no"));
    expect(one("git-message").querySelector("input")?.value).toBe("suggested");
    await until(() => expect(one("git-commit").querySelector("button")?.disabled).toBeFalsy());
    enter();
    await until(() => expect(one("git-message").querySelector("input")?.value).toBe(""));
  });

  it("C30 destructive actions ask with the decaf confirmation", async () => {
    await mount();
    await until(() => expect(all("git-file-row")).toHaveLength(3));
    const open = (name: string) => {
      const row = all("git-file-row").find((element) => element.textContent?.includes(name)) as HTMLElement;
      row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      fixture.detectChanges();
      return Array.from(one("git-menu").querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    };
    expect(open("new.txt")).toHaveLength(4);
    const answer = (role: string) =>
      presentModalConfirm.mockResolvedValueOnce({
        present: vi.fn(),
        onDidDismiss: async () => ({ role }),
      } as never);
    answer("cancel");
    open("b.ts")[2].click();
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(1));
    expect(transport.discard).not.toHaveBeenCalled();
    answer("confirm");
    open("b.ts")[2].click();
    await until(() => expect(transport.discard).toHaveBeenCalledWith("w1", "src/b.ts", { repo: undefined, worktree: "/w" }));
  });

  it("C25 the preview is resized by keyboard and pointer", async () => {
    await mount();
    await until(() => expect(all("git-file-row")).toHaveLength(3));
    all("git-file-row")[1].click();
    await until(() => expect(one("git-diff").textContent).toContain("new"));
    expect(host.openDiff).not.toHaveBeenCalled();
    expect(one("git-graph")).toBeUndefined();
    const handle = one("git-diff").querySelector('[role="separator"]') as HTMLElement;
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(saved.at(-1)).toEqual({ lens: "git", height: 324 });
    press("git-diff-open-tab");
    expect(host.openDiff).toHaveBeenCalledWith("w1", expect.objectContaining({ kind: "worktree", path: "src/b.ts" }));
    press("git-diff-close");
    expect(one("git-graph")).toBeTruthy();
  });

  it("the tabs swap only the bands and the history, which is read when first shown", async () => {
    // A state saved before the tabs existed.
    await mount({ savedState: { lens: "git", height: 200 } });
    await until(() => expect(all("git-commit-row")).toHaveLength(1));
    const tabs = Array.from(one("git-tabs").querySelectorAll('[role="tab"]'));
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(["harness.git.changes", "harness.git.history"]);
    const shown = () => ["git-message", "git-commit", "git-staged", "git-unstaged", "git-history", "git-graph"].filter((id) => one(id));
    expect(shown()).toEqual(["git-message", "git-commit", "git-staged", "git-unstaged", "git-graph"]);
    expect(transport.log).not.toHaveBeenCalled();
    const message = one("git-message");
    openTab(1);
    expect(shown()).toEqual(["git-message", "git-commit", "git-history", "git-graph"]);
    expect(one("git-message")).toBe(message);
    expect(message.closest("[hidden]")).toBeNull();
    await until(() => expect(all("git-log-row")).toHaveLength(1));
    press("git-log-row");
    await until(() => expect(one("git-diff")).toBeTruthy());
    expect(all("git-log-row")).toHaveLength(1);
    openTab(0);
    expect(shown()).toEqual(["git-message", "git-commit", "git-staged", "git-unstaged"]);
    openTab(1);
    expect(transport.log).toHaveBeenCalledTimes(1);
    expect(saved).toEqual([]);
  });

  it("reports a history that cannot be read and reads it again from the same tab", async () => {
    await mount();
    transport.log.mockRejectedValueOnce(new Error("no log"));
    openTab(1);
    await until(() => expect(one("git-error").textContent).toContain("no log"));
    press("git-log-more");
    await until(() => expect(all("git-log-row")).toHaveLength(1));
  });

  it("keeps refresh beside the sides, only on the Git one, and folds a band from its header", async () => {
    await mount();
    expect(one("git-refresh").parentElement).toBe(one("git-lens-git").parentElement?.parentElement);
    const reads = transport.branches.mock.calls.length;
    press("git-refresh");
    await until(() => expect(transport.branches.mock.calls.length).toBeGreaterThan(reads));
    const toggle = one("git-staged-toggle").querySelector("button") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(one("git-staged").querySelector("ngx-decaf-badge")?.textContent?.trim()).toBe("1");
    press("git-staged-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(one("git-staged").querySelector('[data-testid="git-file-row"]')).toBeNull();
    press("git-lens-session");
    expect(one("git-refresh")).toBeUndefined();
  });

  it("C28 the git lens polls and never mixes checkouts", async () => {
    transport.worktrees.mockResolvedValue({
      root: "/w",
      worktrees: [
        { path: "/w", branch: "main", head: "a", main: true, current: true, changes: 0 },
        { path: "/w2", branch: "other", head: "b", main: false, current: false, changes: 2 },
      ],
    });
    await mount();
    // The only dirty linked worktree of a clean checkout is picked.
    await until(() => expect(transport.status).toHaveBeenLastCalledWith("w1", { repo: undefined, worktree: "/w2" }));
    await until(() => expect(all("git-file-row")).toHaveLength(3));
    transport.status.mockReturnValue(new Promise(() => undefined));
    (fixture.componentInstance as unknown as { chooseWorktree(path: string): void }).chooseWorktree("/w");
    fixture.detectChanges();
    expect(all("git-file-row")).toHaveLength(0);
  });

  it("C32 session operations are listed and masked", async () => {
    const records = [
      ...call(1, "c1", "fs_read", { path: "a.ts" }, { content: "1|password: fromread", isError: false }),
      ...call(3, "c2", "fs_edit", { path: "cfg.ts", old_string: "a", new_string: 'password: "hunter2"' }, { content: "ok", isError: false }),
      ...call(5, "c3", "apply_patch", { input: "*** Update File: p.ts\n*** Move to: moved.ts\n+token_note\n+password: frompatch\n*** Add File: q.ts\n+2" }),
    ];
    transport.history.mockResolvedValue({ records, hasMore: false, cursor: 6 } as never);
    await mount({ sessionId: "s1", savedState: { lens: "git" } });
    press("git-lens-session");
    await until(() => expect(all("git-session-row")).toHaveLength(4));
    expect(gitSessionBadge()).toBe(4);
    press("git-session-filter-read");
    expect(all("git-session-row")).toHaveLength(1);
    press("git-session-row");
    await until(() => expect(one("git-diff").textContent).toContain("[REDACTED]"));
    expect(one("git-diff").textContent).not.toContain("fromread");
    press("git-session-filter-edit");
    press("git-session-row", 0);
    await until(() => expect(one("git-diff").textContent).toContain("token_note"));
    expect(one("git-diff").textContent).not.toContain("frompatch");
    press("git-session-row", 2);
    await until(() => expect(one("git-diff").textContent).toContain("[REDACTED]"));
    expect(one("git-diff").textContent).not.toContain("hunter2");
    press("git-diff-redaction");
    await until(() => expect(one("git-diff").textContent).toContain("hunter2"));
    expect(transport.setRedaction).toHaveBeenCalledWith("w1", false);
  });

  it("C31 history and graph page through commits", async () => {
    const row = (index: number) => ({ hash: `h${index}`, hashFull: `h${index}full`, subject: "s", author: "a", date: "2020-01-01", refs: "" });
    transport.log.mockImplementation((async (_id: string, count: number, skip: number) =>
      Array.from({ length: skip ? 3 : count }, (_value, index) => row(skip + index))) as never);
    const first = await transport.graph();
    transport.graph.mockResolvedValue({ ...first, hasMore: true });
    await mount();
    await until(() => expect(all("git-commit-row")).toHaveLength(1));
    press("git-commit-row");
    expect(one("git-commit-details").textContent).toContain("abc1234def");
    expect(one("git-graph")).toBeTruthy();
    expect(one("git-diff")).toBeUndefined();
    openTab(1);
    await until(() => expect(all("git-log-row")).toHaveLength(20));
    press("git-log-more");
    await until(() => expect(all("git-log-row")).toHaveLength(23));
    expect(one("git-log-more")).toBeUndefined();
    press("git-graph-more");
    await until(() => expect(transport.graph).toHaveBeenLastCalledWith("w1", 200, undefined, { repo: undefined, worktree: "/w" }));
    press("git-log-row");
    await until(() => expect(transport.commitDiff).toHaveBeenCalledWith("w1", "h0full", { repo: undefined, worktree: "/w" }));
    expect(layoutGraph([{ hashFull: "m", parents: ["a", "b", "c"] }])[0].segments).toHaveLength(3);
    const merge = layoutGraph([
      { hashFull: "m", parents: ["a", "b"] },
      { hashFull: "a", parents: ["r"] },
      { hashFull: "b", parents: ["r"] },
      { hashFull: "r", parents: [] },
    ]);
    expect(merge.map((entry) => entry.lane)).toEqual([0, 0, 1, 0]);
  });

  const confirmAfter = (change: () => void) =>
    presentModalConfirm.mockResolvedValueOnce({
      present: vi.fn(),
      onDidDismiss: async () => {
        change();
        return { role: "confirm" };
      },
    } as never);
  const menuItems = (name: string) => {
    const row = all("git-file-row").find((element) => element.textContent?.includes(name)) as HTMLElement;
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    return Array.from(one("git-menu").querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
  };

  it("refuses a discard when the branch changed while the question was open", async () => {
    await mount();
    await until(() => expect(all("git-file-row")).toHaveLength(3));
    confirmAfter(() => transport.status.mockResolvedValue({ ...FAKE_STATUS, branch: "other" }));
    menuItems("b.ts")[2].click();
    await until(() => expect(one("git-error").textContent).toContain("harness.git.targetChanged"));
    expect(transport.discard).not.toHaveBeenCalled();
  });

  it("draws the text actions and the session filters with the library button", async () => {
    transport.graph.mockResolvedValue({ ...(await transport.graph()), hasMore: true });
    transport.log.mockImplementation((async (_id: string, count: number) =>
      Array.from({ length: count }, (_value, index) => ({
        hash: `h${index}`, hashFull: `h${index}full`, subject: "s", author: "a", date: "2020-01-01", refs: "",
      }))) as never);
    await mount();
    await until(() => expect(all("git-commit-row")).toHaveLength(1));
    openTab(1);
    await until(() => expect(one("git-log-more")).toBeTruthy());
    press("git-commit-row");
    const areButtons = (ids: string[]) => expect(ids.map((id) => one(id).tagName)).toEqual(ids.map(() => "NGX-DECAF-BUTTON"));
    areButtons(["git-log-more", "git-graph-more", "git-graph-refresh", "git-copy-hash"]);
    openTab(0);
    areButtons(["git-unstage-all", "git-stage-all"]);
    press("git-lens-session");
    expect(one("git-session-filter-all").tagName).toBe("NGX-DECAF-BUTTON");
  });

  it("drops the preview of the checkout being left and keeps it while a message is typed", async () => {
    const dirtyLinked = (changes: number) => ({
      root: "/w",
      worktrees: [
        { path: "/w", branch: "main", head: "a", main: true, current: true, changes: 1 },
        { path: "/w2", branch: "other", head: "b", main: false, current: false, changes },
      ],
    });
    transport.worktrees.mockResolvedValue(dirtyLinked(0));
    await mount();
    await until(() => expect(all("git-file-row")).toHaveLength(3));
    all("git-file-row")[1].click();
    await until(() => expect(one("git-diff")).toBeTruthy());
    (fixture.componentInstance as unknown as { chooseWorktree(path: string): void }).chooseWorktree("/w2");
    fixture.detectChanges();
    expect(one("git-diff")).toBeUndefined();
  });

  it("does not move to another worktree while a commit message is typed", async () => {
    const list = (mine: number, theirs: number) => ({
      root: "/w",
      worktrees: [
        { path: "/w", branch: "main", head: "a", main: true, current: true, changes: mine },
        { path: "/w2", branch: "other", head: "b", main: false, current: false, changes: theirs },
      ],
    });
    transport.worktrees.mockResolvedValue(list(1, 0));
    await mount();
    await until(() => expect(all("git-file-row")).toHaveLength(3));
    const tab = fixture.componentInstance as unknown as {
      typeMessage(text: string): void;
      refresh(): Promise<void>;
    };
    tab.typeMessage("wip");
    transport.worktrees.mockResolvedValue(list(0, 1));
    await tab.refresh();
    expect(transport.status).toHaveBeenLastCalledWith("w1", { repo: undefined, worktree: "/w" });
  });

  it("shows nothing of a previous workspace when an action answers late", async () => {
    await mount();
    await until(() => expect(all("git-row-action")).toHaveLength(3));
    let fail!: (error: Error) => void;
    transport.stage.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
    press("git-stage-all");
    fixture.componentRef.setInput("workspaceId", "w2");
    fixture.detectChanges();
    await until(() => expect(one("git-footer")).toBeTruthy());
    fail(new Error("late"));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(one("git-error")).toBeUndefined();
  });

  it.each(["Revert", "Cherry-pick"])("refuses a %s when HEAD moved on the same branch", async (action) => {
    await mount();
    openTab(1);
    const head = (hashFull: string) => [{ hash: hashFull, hashFull, subject: "s", author: "a", date: "2020-01-01", refs: "" }];
    transport.log.mockResolvedValue(head("aaaaaaa") as never);
    await until(() => expect(one("git-log-row")).toBeTruthy());
    confirmAfter(() => transport.log.mockResolvedValue(head("bbbbbbb") as never));
    one("git-log-row").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    const items = Array.from(one("git-menu").querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    items[action === "Revert" ? 4 : 5].click();
    await until(() => expect(one("git-error").textContent).toContain("harness.git.targetChanged"));
    expect(action === "Revert" ? transport.revert : transport.cherryPick).not.toHaveBeenCalled();
  });
});

