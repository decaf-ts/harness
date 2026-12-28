/**
 * @module harness-git/ui/components/worktrees/worktrees.component.spec
 * @summary The Worktrees section: the worktrees of each registered workspace with branch, folder,
 * who made it, changes and last use; Open conversation, Copy path, Remove with the second
 * question for losses, Remove the unused ones, the link to Git settings, empty and failed states.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import en from "../../i18n/en.json";

const { presentModalConfirm, getNgxToast, toast } = vi.hoisted(() => {
  const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  return { presentModalConfirm: vi.fn(), getNgxToast: vi.fn(() => toast), toast };
});
vi.mock("@decaf-ts/for-angular", async (original) => ({
  ...(await original<typeof import("@decaf-ts/for-angular")>()),
  presentModalConfirm,
  getNgxToast,
}));

import type { DcfHarnessGitWorktreesComponent as Worktrees } from "./worktrees.component";
import { GIT_TRANSPORT, type IGitTransport } from "../../transport/git.transport";

const NOW = 1700000000000;

describe("DcfHarnessGitWorktreesComponent", () => {
  let DcfHarnessGitWorktreesComponent: typeof Worktrees;
  let api: Record<HarnessApiMethod, Mock> & { deleteWorkspace: Mock };
  let transport: Record<string, Mock>;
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

  beforeEach(() => {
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
          workspaceView({ workspaceId: "wt-ws", title: "wt: feature", path: "/work/alpha/.harness/worktrees/feature" }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: "/work/alpha/.harness/worktrees/fix" }),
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
          { path: "/work/alpha", branch: "main", head: "a", main: true, current: true, changes: 0, managed: false, ownCommits: 0 },
          worktree("/work/alpha/.harness/worktrees/fix", { changes: 2 }),
          worktree("/work/alpha/.harness/worktrees/feature", { ownCommits: 3 }),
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
  const answer = (role: string) => async () => ({ present: async () => undefined, onDidDismiss: async () => ({ role }) });
  const confirmOnce = () => presentModalConfirm.mockImplementationOnce(answer("confirm"));

  it("lists the worktrees of the registered workspaces once, without the main checkout", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    expect(all("worktrees-row").map((row) => row.getAttribute("data-path"))).toEqual([
      "/work/alpha/.harness/worktrees/fix",
      "/work/alpha/.harness/worktrees/feature",
    ]);
    expect(all("worktrees-row")[0].querySelector('[data-testid="settings-item-label"]')?.textContent).toContain("wt/fix");
    expect(byTestId("worktrees-maker")?.textContent).toContain("harness.git.worktrees.madeByConversation");
    expect(byTestId("worktrees-changes")?.textContent).toContain("harness.git.worktrees.changes");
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

  it("opens the conversation that made the worktree", async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    const conversationRow = all("worktrees-row").find((row) => row.getAttribute("data-path")?.endsWith("/fix"))!;
    conversationRow.querySelector<HTMLElement>('[data-testid="worktrees-open-conversation"] button')!.click();
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["/workspace", "made-ws"], { queryParams: { sessionId: "s1" } })
    );
    const other = all("worktrees-row").find((row) => row.getAttribute("data-path")?.endsWith("/feature"))!;
    expect(other.querySelector<HTMLButtonElement>('[data-testid="worktrees-open-conversation"] button')!.disabled).toBe(true);
  });

  it("links the Git settings for the worktree folder and the isolation", () => {
    expect(byTestId("worktrees-git-settings-link")?.getAttribute("href")).toBe("/settings/git");
  });

  it("asks first, naming branch and folder, then removes a worktree without losses, unregisters its workspace and reads again", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    confirmOnce();
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    const row = all("worktrees-row").find((entry) => entry.getAttribute("data-path")?.endsWith("/feature"))!;
    row.querySelector<HTMLElement>('[data-testid="worktrees-remove"] button')!.click();
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", "/work/alpha/.harness/worktrees/feature", {}));
    expect(presentModalConfirm).toHaveBeenCalledOnce();
    expect(presentModalConfirm.mock.calls[0][0]).toMatchObject({ title: "harness.git.worktrees.removeConfirmTitle" });
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmMessage");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmMessage", {
      branch: "wt/feature",
      path: "/work/alpha/.harness/worktrees/feature",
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
    const row = all("worktrees-row").find((entry) => entry.getAttribute("data-path")?.endsWith("/feature"))!;
    row.querySelector<HTMLElement>('[data-testid="worktrees-remove"] button')!.click();
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledOnce());
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmWithConversation");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmWithConversation", {
      branch: "wt/feature",
      path: "/work/alpha/.harness/worktrees/feature",
      conversation: "Fresh talk",
    });
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", "/work/alpha/.harness/worktrees/feature", {}));
  });

  it("refuses to remove a worktree whose conversation is running", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "main", title: "Alpha", path: "/work/alpha", updatedAt: "2026-12-20T10:00:00.000Z" }),
          workspaceView({
            workspaceId: "wt-ws",
            title: "wt: feature",
            path: "/work/alpha/.harness/worktrees/feature",
            activity: { activeSessions: [{ sessionId: "s2", running: true, state: "running" }] },
          }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: "/work/alpha/.harness/worktrees/fix" }),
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
    const row = all("worktrees-row").find((entry) => entry.getAttribute("data-path")?.endsWith("/feature"))!;
    row.querySelector<HTMLElement>('[data-testid="worktrees-remove"] button')!.click();
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toContain("harness.git.worktrees.runningConversation");
    expect(presentModalConfirm).not.toHaveBeenCalled();
    expect(transport["removeWorktree"]).not.toHaveBeenCalled();
  });

  it("groups the worktrees under the main workspace when the worktree workspace comes first", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "wt-ws", title: "wt: feature", path: "/work/alpha/.harness/worktrees/feature" }),
          workspaceView({ workspaceId: "main", title: "Alpha", path: "/work/alpha", updatedAt: "2026-12-20T10:00:00.000Z" }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: "/work/alpha/.harness/worktrees/fix" }),
        ],
        workspaceIds: ["wt-ws", "main", "made-ws"],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("worktrees-group-main")).not.toBeNull());
    expect(byTestId("worktrees-group-wt-ws")).toBeNull();
    confirmOnce();
    const row = all("worktrees-row").find((entry) => entry.getAttribute("data-path")?.endsWith("/feature"))!;
    row.querySelector<HTMLElement>('[data-testid="worktrees-remove"] button')!.click();
    await vi.waitFor(() => expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", "/work/alpha/.harness/worktrees/feature", {}));
  });

  it("leaves the counts out and makes nothing unused when sessions or git counts cannot be read", async () => {
    api.sessions.mockReturnValue(throwError(() => new Error("offline")));
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [
        { path: "/work/alpha", branch: "main", head: "a", main: true, current: true, changes: 0, managed: false, ownCommits: 0 },
        worktree("/work/alpha/.harness/worktrees/unknown", { changes: undefined, ownCommits: undefined }),
      ],
    });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(1));
    expect(byTestId("worktrees-remove-unused")).toBeNull();
    expect(byTestId("worktrees-changes")).toBeNull();
    expect(byTestId("worktrees-maker")?.textContent).toContain("harness.git.worktrees.makerUnknown");
  });

  it("skips an unused worktree that gained a conversation before the confirmation", async () => {
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [
        { path: "/work/alpha", branch: "main", head: "a", main: true, current: true, changes: 0, managed: false, ownCommits: 0 },
        worktree("/work/alpha/.harness/worktrees/unused", { changes: 0, ownCommits: 0 }),
      ],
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
    await vi.waitFor(() =>
      expect((byTestId("worktrees-remove-unused")!.querySelector("button") as HTMLButtonElement).disabled).toBe(false)
    );
    byTestId("worktrees-remove-unused")!.querySelector("button")!.click();
    fixture.detectChanges();
    api.sessions.mockReturnValue(
      of([{ sessionId: "s9", title: "Started", workspaceId: "ws-unused", createdAt: NOW, updatedAt: NOW }])
    );
    byTestId("worktrees-unused-confirm")!.querySelector("button")!.click();
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(transport["removeWorktree"]).not.toHaveBeenCalled();
  });

  it("draws the groups and rows with the settings kit and names repeated buttons", async () => {
    await vi.waitFor(() => expect(byTestId("worktrees-group-main")).not.toBeNull());
    expect(byTestId("worktrees-group-main")!.tagName.toLowerCase()).toBe("ngx-decaf-harness-settings-card");
    const row = all("worktrees-row")[0];
    expect(row.querySelector('[data-testid="settings-item"]')).not.toBeNull();
    expect(row.querySelector('[data-testid="worktrees-remove"] button')?.getAttribute("aria-label")).toContain("wt/fix");
    expect(row.querySelector('[data-testid="worktrees-copy-path"] button')?.getAttribute("aria-label")).toContain("wt/fix");
  });

  it("removes the owner's own worktree last when no registered workspace is the main checkout", async () => {
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "wt-ws", title: "wt: feature", path: "/work/alpha/.harness/worktrees/feature" }),
          workspaceView({ workspaceId: "made-ws", title: "fix-login", path: "/work/alpha/.harness/worktrees/fix" }),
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
      worktrees: [
        { path: "/work/alpha", branch: "main", head: "a", main: true, current: true, changes: 0, managed: false, ownCommits: 0 },
        worktree("/work/alpha/.harness/worktrees/feature"),
        worktree("/work/alpha/.harness/worktrees/fix"),
      ],
    });
    const calls: string[] = [];
    transport["removeWorktree"].mockImplementation(async (workspaceId: string, path: string) => {
      calls.push(`${workspaceId}:${path.split("/").pop()}`);
      return { ok: true };
    });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("worktrees-group-wt-ws")).not.toBeNull());
    await vi.waitFor(() =>
      expect((byTestId("worktrees-remove-unused")!.querySelector("button") as HTMLButtonElement).disabled).toBe(false)
    );
    byTestId("worktrees-remove-unused")!.querySelector("button")!.click();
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
    const row = all("worktrees-row").find((entry) => entry.getAttribute("data-path")?.endsWith("/feature"))!;
    row.querySelector<HTMLElement>('[data-testid="worktrees-remove"] button')!.click();
    await vi.waitFor(() =>
      expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", "/work/alpha/.harness/worktrees/feature", {})
    );
    expect(presentModalConfirm).toHaveBeenCalledTimes(2);
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmMessage");
    expect(presentModalConfirm.mock.calls[1][0].message).toBe("harness.git.worktrees.removeConfirmWithConversation");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmWithConversation", {
      branch: "wt/feature",
      path: "/work/alpha/.harness/worktrees/feature",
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
    const row = all("worktrees-row").find((entry) => entry.getAttribute("data-path")?.endsWith("/feature"))!;
    row.querySelector<HTMLElement>('[data-testid="worktrees-remove"] button')!.click();
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledOnce());
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.git.worktrees.removeConfirmUnknownConversations");
    expect(instant).toHaveBeenCalledWith("harness.git.worktrees.removeConfirmUnknownConversations", {
      branch: "wt/feature",
      path: "/work/alpha/.harness/worktrees/feature",
    });
    await vi.waitFor(() =>
      expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", "/work/alpha/.harness/worktrees/feature", {})
    );
  });

  it("asks again naming the losses before accepting them, and never forces without that answer", async () => {
    transport["removeWorktree"].mockResolvedValueOnce({
      ok: false,
      error: { code: "worktree-dirty", message: "dirty", losses: ["uncommitted-files", "own-commits"] },
    });
    const dismiss = vi.fn(async () => ({ role: "confirm" }));
    presentModalConfirm.mockImplementation(async () => ({ present: async () => undefined, onDidDismiss: dismiss }));
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    byTestId("worktrees-remove")!.querySelector("button")!.click();
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledTimes(2));
    expect(presentModalConfirm.mock.calls[0][0]).toMatchObject({ role: "delete", buttonColor: "error" });
    expect(presentModalConfirm.mock.calls[0][0].title).toBe("harness.git.worktrees.removeConfirmTitle");
    expect(presentModalConfirm.mock.calls[1][0].title).toBe("harness.git.worktrees.removeLossesTitle");
    await vi.waitFor(() =>
      expect(transport["removeWorktree"]).toHaveBeenLastCalledWith("main", "/work/alpha/.harness/worktrees/fix", {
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
    byTestId("worktrees-remove")!.querySelector("button")!.click();
    await vi.waitFor(() => expect(presentModalConfirm).toHaveBeenCalledTimes(2));
    expect(transport["removeWorktree"]).toHaveBeenCalledTimes(1);
  });

  it("lists the unused ones before removing them", async () => {
    await vi.waitFor(() => expect(all("worktrees-row")).toHaveLength(2));
    // The feature worktree has own commits and the fix one has changes: nothing is unused.
    expect((byTestId("worktrees-remove-unused")!.querySelector("button") as HTMLButtonElement).disabled).toBe(true);
    transport["worktrees"].mockResolvedValue({
      root: "/work/alpha",
      worktrees: [
        { path: "/work/alpha", branch: "main", head: "a", main: true, current: true, changes: 0, managed: false, ownCommits: 0 },
        worktree("/work/alpha/.harness/worktrees/unused", { changes: 0, ownCommits: 0 }),
      ],
    });
    api.sessions.mockReturnValue(of([]));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect((byTestId("worktrees-remove-unused")!.querySelector("button") as HTMLButtonElement).disabled).toBe(false)
    );
    byTestId("worktrees-remove-unused")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(byTestId("worktrees-unused-modal")).not.toBeNull();
    expect(byTestId("worktrees-unused-list")?.textContent).toContain("/work/alpha/.harness/worktrees/unused");
    transport["removeWorktree"] = vi.fn(async () => ({ ok: true }));
    byTestId("worktrees-unused-confirm")!.querySelector("button")!.click();
    await vi.waitFor(() =>
      expect(transport["removeWorktree"]).toHaveBeenCalledWith("main", "/work/alpha/.harness/worktrees/unused", {})
    );
  });

  it("shows the empty state", async () => {
    transport["worktrees"].mockResolvedValue({ root: "/work/alpha", worktrees: [] });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("worktrees-empty")).not.toBeNull());
  });

  it("shows the failure with Retry and reads again", async () => {
    api.workspaceBaseline.mockReturnValueOnce(throwError(() => new Error("offline")));
    api.sessions.mockReturnValueOnce(throwError(() => new Error("offline")));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("worktrees-error")).not.toBeNull());
    byTestId("worktrees-retry")!.querySelector("button")!.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("worktrees-error")).toBeNull());
    expect(all("worktrees-row")).toHaveLength(2);
    expect(en.harness.git.worktrees.removeLossesMessage).toContain("{losses}");
  });
});
