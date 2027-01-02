/**
 * @module harness-git/ui/components/worktrees/worktrees.component.spec
 * @summary The Worktrees section: the worktrees of each registered workspace with branch, folder,
 * workspace, who made it, changes and last use; one card with the rows; the workspace filter, the
 * count and the search; the row menu with Open conversation, Copy path and Remove with the second
 * question for losses; Remove the unused ones; the link to Git settings, empty and failed states.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, taskView, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import en from "../../i18n/en.json";

import type { DcfHarnessGitWorktreesComponent as Worktrees } from "./worktrees.component";
import { GIT_TRANSPORT, type IGitTransport } from "../../transport/git.transport";

const NOW = 1700000000000;
const FIX = "/work/alpha/.harness/worktrees/fix";
const FEATURE = "/work/alpha/.harness/worktrees/feature";

type Instance = Worktrees & {
  canRemoveUnused(): boolean;
  openUnused(): void;
  search: { set(value: string): void };
  workspaceFilter: { set(value: string): void };
  workspaceOptions(): { value: string; text: string }[];
  workspace(): string;
  count(): number;
};

describe("DcfHarnessGitWorktreesComponent", () => {
  let DcfHarnessGitWorktreesComponent: typeof Worktrees;
  let api: Record<HarnessApiMethod, Mock> & { deleteWorkspace: Mock };
  let transport: Record<string, Mock>;
  let presentModalConfirm: Mock;
  const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  let fixture: ComponentFixture<Worktrees>;

  beforeAll(async () => {
    ({ DcfHarnessGitWorktreesComponent } = await import("./worktrees.component"));
  });

  const worktree = (path: string, over: Record<string, unknown> = {}) => ({
    path,
    branch: `wt/${path.split("/").pop()}`,
    head: "abc1234",
    main: false,
    current: false,
    changes: 0,
    managed: true,
    ownCommits: 0,
    ...over,
  });

  const mainEntry = (root: string) => ({
    path: root,
    branch: "main",
    head: "a",
    main: true,
    current: true,
    changes: 0,
    managed: false,
    ownCommits: 0,
  });

  beforeEach(async () => {
    // The question and the toasts are spied instead of mocking the shared module: the modules of a
    // run are shared between the spec files of a worker, and a module mock would reach the specs that run later.
    const forAngular = await import("@decaf-ts/for-angular");
    presentModalConfirm = vi.spyOn(forAngular, "presentModalConfirm") as unknown as Mock;
    vi.spyOn(forAngular, "getNgxToast").mockReturnValue(toast as never);
    presentModalConfirm.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation)) as Record<HarnessApiMethod, Mock> & {
      deleteWorkspace: Mock;
    };
    api.deleteWorkspace = vi.fn(() => of({ deleted: true }));
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "main", title: "Alpha", path: "/work/alpha", updatedAt: "2026-12-20T10:00:00.000Z" }),
          workspaceView({ workspaceId: "wt-ws", title: "wt: feature", path: FEATURE }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: FIX }),
        ],
        workspaceIds: ["main", "wt-ws", "made-ws"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(
      of([
        { sessionId: "s1", title: "Fix the login race", workspaceId: "made-ws", createdAt: NOW - 5000, updatedAt: NOW - 1000 },
      ])
    );
    transport = {
      worktrees: vi.fn(async () => ({
        root: "/work/alpha",
        worktrees: [
          mainEntry("/work/alpha"),
          worktree(FIX, { changes: 2 }),
          worktree(FEATURE, { ownCommits: 3 }),
        ],
      })),
      removeWorktree: vi.fn(async () => ({ ok: true })),
    };
    TestBed.configureTestingModule({
      imports: [DcfHarnessGitWorktreesComponent],
      providers: [
        { provide: HarnessUiApi, useValue: api },
        { provide: GIT_TRANSPORT, useValue: transport as unknown as IGitTransport },
        provideRouter([]),
        provideTranslateService(),
      ],
    });
    fixture = TestBed.createComponent(DcfHarnessGitWorktreesComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => root().querySelector(`[data-testid="${id}"]`);
  const all = (id: string): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const instance = (): Instance => fixture.componentInstance as unknown as Instance;
  const paths = (): (string | null)[] => all("worktrees-row").map((row) => row.getAttribute("data-path"));
  const rowByPath = (path: string): HTMLElement => all("worktrees-row").find((row) => row.getAttribute("data-path") === path)!;
  const menuButton = (row: HTMLElement): HTMLButtonElement =>
    row.querySelector<HTMLButtonElement>('[data-testid="worktrees-menu-button"] button')!;
  const menuItem = (row: HTMLElement, id: string): HTMLButtonElement | null =>
    document.querySelector<HTMLButtonElement>(`[data-testid="worktrees-menu-${row.getAttribute("data-path")}-${id}"]`);
  const toggleMenu = async (row: HTMLElement): Promise<void> => {
    menuButton(row).click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(menuItem(row, "copy")).not.toBeNull());
  };
  const choose = async (row: HTMLElement, id: string): Promise<void> => {
    await toggleMenu(row);
    menuItem(row, id)!.click();
    fixture.detectChanges();
  };
  const answer = (role: string) => async () => ({ present: async () => undefined, onDidDismiss: async () => ({ role }) });
  const confirmOnce = () => presentModalConfirm.mockImplementationOnce(answer("confirm"));

  it("lists the worktrees of the registered workspaces once, without the main checkout, last used first", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    expect(paths()).toEqual([FEATURE, FIX]);
    const fix = rowByPath(FIX);
    expect(fix.querySelector('[data-testid="settings-item-label"]')?.textContent).toContain("wt/fix");
    expect(fix.querySelector('[data-testid="worktrees-maker"]')?.textContent).toContain("harness.git.worktrees.madeByConversation");
    expect(fix.querySelector('[data-testid="worktrees-changes"]')?.textContent).toContain("harness.git.worktrees.changes");
    expect(fix.querySelector('[data-testid="worktrees-workspace"]')?.textContent?.trim()).toBe("Alpha");
    expect(fix.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    expect(root().textContent).toContain("/work/alpha");
  });

  it("shows whether the agent tool or a person made the worktree", async () => {
    api.sessions.mockReturnValue(of([]));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(all("worktrees-maker").map((node) => node.textContent?.trim())).toEqual([
        "harness.git.worktrees.madeByPerson",
        "harness.git.worktrees.madeByAgent",
      ])
    );
  });

  const TASK_FOLDER = "/work/alpha/.harness/worktrees/task";
  const taskFolderSetup = (status: "in_progress" | "done" | "cancelled"): void => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "main", title: "Alpha", path: "/work/alpha" }),
          workspaceView({ workspaceId: "task-ws", title: "Task folder", path: TASK_FOLDER }),
        ],
        workspaceIds: ["main", "task-ws"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(of([]));
    api.tasks.mockReturnValue(of([taskView({ id: "task-1", title: "Task", status })]));
    transport["worktrees"] = vi.fn(async () => ({
      root: "/work/alpha",
      worktrees: [mainEntry("/work/alpha"), worktree(TASK_FOLDER, { taskId: "task-1" })],
    }));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
  };

  it("the folder of an open task is never unused and has no Remove", async () => {
    taskFolderSetup("in_progress");
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(1));
    const row = rowByPath(TASK_FOLDER);
    expect(row.querySelector('[data-testid="worktrees-maker"]')?.textContent).toContain(
      "harness.git.worktrees.madeByTask"
    );
    expect(instance().canRemoveUnused()).toBe(false);
    await toggleMenu(row);
    expect(menuItem(row, "copy")).not.toBeNull();
    expect(menuItem(row, "remove")).toBeNull();
    api.tasks.mockReturnValue(throwError(() => new Error("tasks unavailable")));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(byTestId("worktrees-row")?.querySelector('[data-testid="worktrees-maker"]')?.textContent).toContain(
        "harness.git.worktrees.madeByTask"
      )
    );
    expect(instance().canRemoveUnused()).toBe(false);
  });

  it("the folder of an ended task is as any other", async () => {
    taskFolderSetup("done");
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(1));
    const row = rowByPath(TASK_FOLDER);
    expect(row.querySelector('[data-testid="worktrees-maker"]')?.textContent).toContain(
      "harness.git.worktrees.madeByPerson"
    );
    expect(instance().canRemoveUnused()).toBe(true);
    await toggleMenu(row);
    expect(menuItem(row, "remove")).not.toBeNull();
  });

  it("opens the conversation that made the worktree from the row menu, disabled when there is none", async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    await choose(rowByPath(FIX), "open");
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["/workspace", "made-ws"], { queryParams: { sessionId: "s1" } })
    );
    const other = rowByPath(FEATURE);
    await toggleMenu(other);
    expect(menuItem(other, "open")!.disabled).toBe(true);
  });

  it("links the Git settings for the worktree folder and the isolation", () => {
    expect(byTestId("worktrees-git-settings-link")?.getAttribute("href")).toBe("/settings/git");
  });

  it("asks first, naming branch and folder, then removes a worktree without losses, unregisters its workspace and reads again", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    confirmOnce();
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    await choose(rowByPath(FEATURE), "remove");
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", FEATURE, {}));
    expect(presentModalConfirm).toHaveBeenCalledOnce();
    expect(presentModalConfirm.mock.calls[0][0]).toMatchObject({ title: "harness.git.worktrees.removeConfirmTitle" });
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmMessage");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmMessage", {
      branch: "wt/feature",
      path: FEATURE,
    });
    await vi.waitFor(() => expect(api.deleteWorkspace).toHaveBeenCalledWith("wt-ws"));
    expect(toast.success.mock.calls.at(-1)?.[0]).toContain("harness.git.worktrees.removedBranchStays");
  });

  it("asks naming the conversation of the worktree, and reads again before the question", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    api.sessions.mockReturnValue(
      of([{ sessionId: "s2", title: "Fresh talk", workspaceId: "wt-ws", createdAt: NOW, updatedAt: NOW }])
    );
    confirmOnce();
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    await choose(rowByPath(FEATURE), "remove");
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledOnce());
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmWithConversation");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmWithConversation", {
      branch: "wt/feature",
      path: FEATURE,
      conversation: "Fresh talk",
    });
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", FEATURE, {}));
  });

  it("refuses to remove a worktree whose conversation is running", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "main", title: "Alpha", path: "/work/alpha", updatedAt: "2026-12-20T10:00:00.000Z" }),
          workspaceView({
            workspaceId: "wt-ws",
            title: "wt: feature",
            path: FEATURE,
            activity: { activeSessions: [{ sessionId: "s2", running: true, state: "running" }] },
          }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: FIX }),
        ],
        workspaceIds: ["wt-ws", "main", "made-ws"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    await choose(rowByPath(FEATURE), "remove");
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toContain("harness.git.worktrees.runningConversation");
    expect(presentModalConfirm).not.toHaveBeenCalled();
    expect(transport["removeWorktree"]).not.toHaveBeenCalled();
  });

  it("groups the worktrees under the main workspace when the worktree workspace comes first", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "wt-ws", title: "wt: feature", path: FEATURE }),
          workspaceView({ workspaceId: "main", title: "Alpha", path: "/work/alpha", updatedAt: "2026-12-20T10:00:00.000Z" }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: FIX }),
        ],
        workspaceIds: ["wt-ws", "main", "made-ws"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    expect(all("worktrees-workspace").map((node) => node.textContent?.trim())).toEqual(["Alpha", "Alpha"]);
    expect(instance().workspaceOptions()).toEqual([
      { value: "all", text: "harness.git.worktrees.allWorkspaces" },
      { value: "main", text: "Alpha" },
    ]);
    confirmOnce();
    await choose(rowByPath(FEATURE), "remove");
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", FEATURE, {}));
  });

  it("leaves the counts out and makes nothing unused when sessions or git counts cannot be read", async () => {
    api.sessions.mockReturnValue(throwError(() => new Error("offline")));
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [
        mainEntry("/work/alpha"),
        worktree("/work/alpha/.harness/worktrees/unknown", { changes: undefined, ownCommits: undefined }),
      ],
    });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(1));
    expect(byTestId("worktrees-sessions-unknown")).not.toBeNull();
    expect(instance().canRemoveUnused()).toBe(false);
    instance().openUnused();
    fixture.detectChanges();
    expect(byTestId("worktrees-unused-confirm")).toBeNull();
    expect(byTestId("worktrees-changes")).toBeNull();
    expect(byTestId("worktrees-maker")?.textContent).toContain("harness.git.worktrees.makerUnknown");
  });

  it("skips an unused worktree that gained a conversation before the confirmation", async () => {
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [mainEntry("/work/alpha"), worktree("/work/alpha/.harness/worktrees/unused", { changes: 0, ownCommits: 0 })],
    });
    api.sessions.mockReturnValue(of([]));
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "main", title: "Alpha", path: "/work/alpha", updatedAt: "2026-12-20T10:00:00.000Z" }),
          workspaceView({ workspaceId: "ws-unused", title: "unused", path: "/work/alpha/.harness/worktrees/unused" }),
        ],
        workspaceIds: ["main", "ws-unused"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(instance().canRemoveUnused()).toBe(true));
    instance().openUnused();
    fixture.detectChanges();
    api.sessions.mockReturnValue(
      of([{ sessionId: "s9", title: "Started", workspaceId: "ws-unused", createdAt: NOW, updatedAt: NOW }])
    );
    byTestId("worktrees-unused-confirm")!.querySelector("button")!.click();
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(transport["removeWorktree"]).not.toHaveBeenCalled();
  });

  it("draws one settings card with the rows inside it and names the menu button after the branch", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    const card = byTestId("worktrees-card")!;
    expect(card.tagName.toLowerCase()).toBe("ngx-decaf-harness-settings-card");
    expect(card.querySelector("ngx-decaf-harness-settings-rows")).not.toBeNull();
    const row = rowByPath(FIX);
    expect(row.querySelector('[data-testid="settings-item"]')).not.toBeNull();
    expect(row.querySelector('[data-testid="settings-item-label"]')?.textContent).toContain("wt/fix");
    expect(row.querySelector('[data-testid="worktrees-workspace"]')?.textContent?.trim()).toBe("Alpha");
    const button = menuButton(row);
    expect(button.getAttribute("aria-label")).toContain("harness.git.worktrees.menu");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    await toggleMenu(row);
    expect(menuItem(row, "open")).not.toBeNull();
    expect(menuItem(row, "copy")).not.toBeNull();
    expect(menuItem(row, "remove")).not.toBeNull();
  });

  it("removes the owner's own worktree last when no registered workspace is the main checkout", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "wt-ws", title: "wt: feature", path: FEATURE }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: FIX }),
        ],
        workspaceIds: ["wt-ws", "made-ws"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(of([]));
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [mainEntry("/work/alpha"), worktree(FEATURE), worktree(FIX)],
    });
    const calls: string[] = [];
    transport["removeWorktree"].mockImplementation(async (workspaceId: string, path: string) => {
      calls.push(`${workspaceId}:${path.split("/").pop()}`);
      return { ok: true };
    });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    await vi.waitFor(() => expect(instance().canRemoveUnused()).toBe(true));
    expect(instance().workspaceOptions()).toEqual([
      { value: "all", text: "harness.git.worktrees.allWorkspaces" },
      { value: "wt-ws", text: "wt: feature" },
    ]);
    instance().openUnused();
    fixture.detectChanges();
    byTestId("worktrees-unused-confirm")!.querySelector("button")!.click();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls).toEqual(["wt-ws:fix", "wt-ws:feature"]);
  });

  it("asks again when a conversation appears between the question and the confirmation", async () => {
    api.sessions.mockReturnValue(of([]));
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    let answers = 0;
    presentModalConfirm.mockImplementation(async () => ({
      present: async () => undefined,
      onDidDismiss: async () => {
        answers += 1;
        if (answers === 1) {
          api.sessions.mockReturnValue(
            of([{ sessionId: "s2", title: "Fresh talk", workspaceId: "wt-ws", createdAt: NOW, updatedAt: NOW }])
          );
        }
        return { role: "confirm" };
      },
    }));
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    await choose(rowByPath(FEATURE), "remove");
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", FEATURE, {}));
    expect(presentModalConfirm).toHaveBeenCalledTimes(2);
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmMessage");
    expect(presentModalConfirm.mock.calls[1][0].message).toBe("harness.git.worktrees.removeConfirmWithConversation");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmWithConversation", {
      branch: "wt/feature",
      path: FEATURE,
      conversation: "Fresh talk",
    });
  });

  it("says when the conversations could not be read in the remove question", async () => {
    api.sessions.mockReturnValue(throwError(() => new Error("offline")));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    confirmOnce();
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    await choose(rowByPath(FEATURE), "remove");
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledOnce());
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmUnknownConversations");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmUnknownConversations", {
      branch: "wt/feature",
      path: FEATURE,
    });
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", FEATURE, {}));
  });

  it("asks again naming the losses before accepting them, and never forces without that answer", async () => {
    transport["removeWorktree"].mockResolvedValueOnce({
      ok: false,
      error: { code: "worktree-dirty", message: "dirty", losses: ["uncommitted-files", "own-commits"] },
    });
    const dismiss = vi.fn(async () => ({ role: "confirm" }));
    presentModalConfirm.mockImplementation(async () => ({ present: async () => undefined, onDidDismiss: dismiss }));
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    await choose(rowByPath(FIX), "remove");
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledTimes(2));
    expect(presentModalConfirm.mock.calls[0][0]).toMatchObject({ role: "delete", buttonColor: "error" });
    expect(presentModalConfirm.mock.calls[0][0].title).toBe("harness.git.worktrees.removeConfirmTitle");
    expect(presentModalConfirm.mock.calls[1][0].title).toBe("harness.git.worktrees.removeLossesTitle");
    await vi.waitFor(() =>
      expect(transport["removeWorktree"]).toHaveBeenLastCalledWith("main", FIX, {
        acceptLosses: ["uncommitted-files", "own-commits"],
      })
    );
    expect(transport["removeWorktree"]).toHaveBeenCalledTimes(2);
    expect(api.deleteWorkspace).toHaveBeenCalledWith("made-ws");
  });

  it("does nothing when the losses question is cancelled", async () => {
    transport["removeWorktree"].mockResolvedValueOnce({
      ok: false,
      error: { code: "worktree-dirty", message: "dirty", losses: ["uncommitted-files"] },
    });
    confirmOnce();
    presentModalConfirm.mockImplementationOnce(answer("cancel"));
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    await choose(rowByPath(FIX), "remove");
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledTimes(2));
    expect(transport["removeWorktree"]).toHaveBeenCalledTimes(1);
  });

  it("lists the unused ones before removing them", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    // The feature worktree has own commits and the fix one has changes: nothing is unused.
    expect(instance().canRemoveUnused()).toBe(false);
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [mainEntry("/work/alpha"), worktree("/work/alpha/.harness/worktrees/unused", { changes: 0, ownCommits: 0 })],
    });
    api.sessions.mockReturnValue(of([]));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(instance().canRemoveUnused()).toBe(true));
    instance().openUnused();
    fixture.detectChanges();
    expect(byTestId("worktrees-unused-confirm")).not.toBeNull();
    expect(byTestId("worktrees-unused-list")?.textContent).toContain("/work/alpha/.harness/worktrees/unused");
    transport["removeWorktree"] = vi.fn(async () => ({ ok: true }));
    byTestId("worktrees-unused-confirm")!.querySelector("button")!.click();
    await vi.waitFor(() =>
      expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", "/work/alpha/.harness/worktrees/unused", {})
    );
  });

  it("keeps the rows of one workspace in the filter and puts the last used first", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "alpha", title: "Alpha", path: "/work/alpha" }),
          workspaceView({ workspaceId: "beta", title: "Beta", path: "/work/beta" }),
        ],
        workspaceIds: ["alpha", "beta"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(of([]));
    transport["worktrees"].mockImplementation(async (workspaceId: string) =>
      workspaceId === "beta"
        ? { root: "/work/beta", worktrees: [mainEntry("/work/beta"), worktree("/work/beta/.harness/worktrees/other")] }
        : { root: "/work/alpha", worktrees: [mainEntry("/work/alpha"), worktree(FIX)] }
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    expect(instance().workspaceOptions().map(({ text }) => text)).toEqual([
      "harness.git.worktrees.allWorkspaces",
      "Alpha",
      "Beta",
    ]);
    instance().workspaceFilter.set("beta");
    fixture.detectChanges();
    await vi.waitFor(() => expect(paths()).toEqual(["/work/beta/.harness/worktrees/other"]));
    expect(instance().count()).toBe(1);
    expect(byTestId("worktrees-workspace")?.textContent?.trim()).toBe("Beta");
    instance().workspaceFilter.set("alpha");
    fixture.detectChanges();
    await vi.waitFor(() => expect(paths()).toEqual([FIX]));
    expect(instance().count()).toBe(1);
    instance().workspaceFilter.set("all");
    fixture.detectChanges();
    await vi.waitFor(() => expect([...paths()].sort()).toEqual([FIX, "/work/beta/.harness/worktrees/other"].sort()));
    expect(instance().count()).toBe(2);
  });

  it("gives all again when the chosen workspace loses its last worktree", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "alpha", title: "Alpha", path: "/work/alpha" }),
          workspaceView({ workspaceId: "beta", title: "Beta", path: "/work/beta" }),
        ],
        workspaceIds: ["alpha", "beta"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(of([]));
    transport["worktrees"].mockImplementation(async (workspaceId: string) =>
      workspaceId === "beta"
        ? { root: "/work/beta", worktrees: [mainEntry("/work/beta"), worktree("/work/beta/.harness/worktrees/other")] }
        : { root: "/work/alpha", worktrees: [mainEntry("/work/alpha"), worktree(FIX)] }
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    instance().workspaceFilter.set("beta");
    fixture.detectChanges();
    await vi.waitFor(() => expect(paths()).toEqual(["/work/beta/.harness/worktrees/other"]));
    transport["worktrees"].mockImplementation(async (workspaceId: string) =>
      workspaceId === "beta"
        ? { root: "/work/beta", worktrees: [mainEntry("/work/beta")] }
        : { root: "/work/alpha", worktrees: [mainEntry("/work/alpha"), worktree(FIX)] }
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(paths()).toEqual([FIX]));
    expect(instance().workspace()).toBe("all");
    expect(instance().workspaceOptions().map(({ value }) => value)).toEqual(["all", "alpha"]);
  });

  it("puts the last used first and the never used last", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "alpha", title: "Alpha", path: "/work/alpha" }),
          workspaceView({ workspaceId: "old-ws", title: "old", path: "/work/alpha/.harness/worktrees/old" }),
          workspaceView({ workspaceId: "new-ws", title: "new", path: "/work/alpha/.harness/worktrees/new" }),
        ],
        workspaceIds: ["alpha", "old-ws", "new-ws"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(
      of([
        { sessionId: "s-old", title: "Old", workspaceId: "old-ws", createdAt: NOW - 9000, updatedAt: NOW - 5000 },
        { sessionId: "s-new", title: "New", workspaceId: "new-ws", createdAt: NOW - 2000, updatedAt: NOW - 1000 },
      ])
    );
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [
        mainEntry("/work/alpha"),
        worktree("/work/alpha/.harness/worktrees/old"),
        worktree("/work/alpha/.harness/worktrees/new"),
        worktree("/work/alpha/.harness/worktrees/never"),
      ],
    });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(3));
    expect(paths()).toEqual([
      "/work/alpha/.harness/worktrees/new",
      "/work/alpha/.harness/worktrees/old",
      "/work/alpha/.harness/worktrees/never",
    ]);
  });

  it("keeps no results inside the card", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    instance().search.set("zzz");
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(0));
    expect(instance().count()).toBe(0);
    expect(byTestId("worktrees-no-results")).not.toBeNull();
    expect(byTestId("worktrees-no-results")!.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    instance().search.set("");
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
  });

  it("leaves the list of unused worktrees as it was under the filter and the search", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "alpha", title: "Alpha", path: "/work/alpha" }),
          workspaceView({ workspaceId: "beta", title: "Beta", path: "/work/beta" }),
        ],
        workspaceIds: ["alpha", "beta"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(of([]));
    transport["worktrees"].mockImplementation(async (workspaceId: string) =>
      workspaceId === "beta"
        ? { root: "/work/beta", worktrees: [mainEntry("/work/beta"), worktree("/work/beta/.harness/worktrees/u2")] }
        : { root: "/work/alpha", worktrees: [mainEntry("/work/alpha"), worktree("/work/alpha/.harness/worktrees/u1")] }
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(instance().canRemoveUnused()).toBe(true));
    instance().workspaceFilter.set("alpha");
    instance().search.set("zzz");
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(0));
    expect(instance().count()).toBe(0);
    instance().openUnused();
    fixture.detectChanges();
    const listed = byTestId("worktrees-unused-list")?.textContent ?? "";
    expect(listed).toContain("/work/alpha/.harness/worktrees/u1");
    expect(listed).toContain("/work/beta/.harness/worktrees/u2");
  });

  it("puts the two buttons of the unused window in its footer, Cancel first", async () => {
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [mainEntry("/work/alpha"), worktree("/work/alpha/.harness/worktrees/unused", { changes: 0, ownCommits: 0 })],
    });
    api.sessions.mockReturnValue(of([]));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(instance().canRemoveUnused()).toBe(true));
    instance().openUnused();
    fixture.detectChanges();
    const footer = byTestId("dialog-footer")!;
    expect(footer).not.toBeNull();
    expect([...footer.querySelectorAll("button")].map((button) => button.textContent!.trim())).toEqual([
      "settings.cancel",
      "harness.git.worktrees.unusedConfirm",
    ]);
    expect(byTestId("worktrees-unused-cancel")!.closest('[data-testid="dialog-footer"]')).not.toBeNull();
    expect(byTestId("worktrees-unused-confirm")!.closest('[data-testid="dialog-footer"]')).not.toBeNull();
  });

  it("shows the empty state inside the card", async () => {
    transport["worktrees"].mockResolvedValue({ root: "/work/alpha", worktrees: [] });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("worktrees-empty")).not.toBeNull());
    expect(byTestId("worktrees-empty")!.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
  });

  it("shows the failure with Retry in the card and reads again", async () => {
    api.workspaceBaseline.mockReturnValueOnce(throwError(() => new Error("offline")));
    api.sessions.mockReturnValueOnce(throwError(() => new Error("offline")));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("settings-card-error")).not.toBeNull());
    byTestId("settings-card-retry")!.querySelector("button")!.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("settings-card-error")).toBeNull());
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    expect(en.harness.git.worktrees.removeLossesMessage).toContain("{losses}");
  });
});
