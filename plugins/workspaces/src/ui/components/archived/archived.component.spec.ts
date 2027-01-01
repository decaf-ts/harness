/**
 * @module harness-workspaces/ui/components/archived/archived.component.spec
 * @summary The archived conversations by workspace, over a server that gives the totals and then the pages: closed at
 * first, 10, Show more and the scroll, two groups open at once, the search and the filter, what changes while paging, the
 * failures, the menu, Delete all and the focus.
 */
import { signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { getNgxToast } from "@decaf-ts/for-angular";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import type { HarnessNotice } from "@decaf-ts/harness/shared";
import {
  HARNESS_WORKSPACE_NOTICES,
  HarnessPreferencesService,
  HarnessUiApi,
  setActivePlugins,
} from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { stubInView } from "@harness/testing/in-view";

import type { DcfHarnessWorkspacesArchivedComponent as Archived } from "./archived.component";

const NOW = 1700000000000;
interface Row {
  sessionId: string;
  title: string;
  workspaceId?: string;
  createdAt: number;
  updatedAt: number;
}
const talk = (index: number, over: Partial<Row> = {}): Row => ({
  sessionId: `s${index}`,
  title: `Talk ${index}`,
  workspaceId: "ws-1",
  createdAt: NOW - index * 1000,
  updatedAt: NOW - index * 1000,
  ...over,
});
interface Query {
  page: number;
  limit: number;
  workspace?: string;
  search?: string;
}

describe("DcfHarnessWorkspacesArchivedComponent", () => {
  let Component: typeof Archived;
  let api: Record<HarnessApiMethod, Mock>;
  let deleteAllowed: ReturnType<typeof signal<{ deleteConversations: boolean }>>;
  let fixture: ComponentFixture<Archived>;
  let tell: (notice: HarnessNotice) => void;
  let see: (element: Element | null) => void;
  let toast: { success: Mock; error: Mock };
  let presentModalConfirm: Mock;
  /** What the server has now, the most recent first. */
  let stored: Row[];

  const workspaceOf = (row: Row): string => row.workspaceId ?? "none";
  const matches = (row: Row, search = ""): boolean => row.title.toLowerCase().includes(search.toLowerCase());
  const TITLES: Record<string, string> = { "ws-1": "Alpha", "ws-2": "Beta" };
  /** Answers as the server does: filter, count and page over everything stored. */
  const answer = ({ page, limit, workspace, search }: Query) => {
    const rows = stored.filter((row) => (!workspace || workspaceOf(row) === workspace) && matches(row, search));
    return of({ rows: rows.slice((page - 1) * limit, page * limit), total: rows.length });
  };
  const groups = (search?: string) =>
    of(
      [...new Set(stored.map(workspaceOf))].map((workspace) => ({
        workspace,
        ...(TITLES[workspace] ? { title: TITLES[workspace] } : {}),
        total: stored.filter((row) => workspaceOf(row) === workspace && matches(row, search)).length,
      }))
    );
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byId = (id: string, scope: ParentNode = root()): HTMLElement | null => scope.querySelector(`[data-testid="${id}"]`);
  const group = (workspace: string): HTMLElement => byId(`archived-group-${workspace}`)!;
  const toggle = (workspace: string): HTMLButtonElement => byId("archived-toggle", group(workspace))!.querySelector("button")!;
  const drawn = (scope: ParentNode = root()): string[] =>
    [...scope.querySelectorAll('[data-testid="archived-row"]')].map((row) => row.getAttribute("data-session-id")!);
  const ids = (workspace: string, count = Infinity): string[] =>
    stored.filter((row) => workspaceOf(row) === workspace).slice(0, count).map(({ sessionId }) => sessionId);
  const asked = (): [string | undefined, number, number][] =>
    api.archivedSessions.mock.calls.map(([query]) => [query.workspace, query.page, query.limit]);
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(
      () => {
        fixture.detectChanges();
        check();
      },
      { timeout: 5000 }
    );
  /** Brings the end of a group into view, as the scroll does. */
  const reach = (workspace: string): void => {
    fixture.detectChanges();
    see(group(workspace));
  };
  const expand = async (workspace: string): Promise<void> => {
    toggle(workspace).click();
    reach(workspace);
    await until(() => expect(drawn(group(workspace)).length).toBeGreaterThan(0));
  };
  const showMore = (workspace: string): void => byId("archived-show-more", group(workspace))!.querySelector("button")!.click();
  const choose = async (sessionId: string, item: string): Promise<void> => {
    root()
      .querySelector<HTMLElement>(`[data-session-id="${sessionId}"] [data-testid="archived-menu-button"] button`)!
      .click();
    await until(() => expect(document.querySelector(`[data-testid="archived-menu-${sessionId}-${item}"]`)).not.toBeNull());
    document.querySelector<HTMLElement>(`[data-testid="archived-menu-${sessionId}-${item}"]`)!.click();
    fixture.detectChanges();
  };
  const answers = (role: string): void => {
    presentModalConfirm.mockImplementation(async () => ({
      present: async () => undefined,
      onDidDismiss: async () => ({ role }),
    }));
  };
  const open = async (rows: Row[]): Promise<Archived> => {
    stored = rows;
    fixture = TestBed.createComponent(Component);
    document.body.appendChild(fixture.nativeElement);
    await until(() => expect(api.archivedGroups).toHaveBeenCalled());
    return fixture.componentInstance;
  };
  /** `count` conversations of each workspace, mixed by date as in the server. */
  const both = (count: number): Row[] =>
    Array.from({ length: count * 2 }, (_, index) => talk(index, { workspaceId: index % 2 ? "ws-2" : "ws-1" }));

  beforeAll(async () => {
    ({ DcfHarnessWorkspacesArchivedComponent: Component } = await import("./archived.component"));
  });

  beforeEach(async () => {
    // The question is spied instead of mocking the shared module: the modules of a run are shared
    // between the spec files of a worker, and a module mock would reach the specs that run later.
    presentModalConfirm = vi.spyOn(await import("@decaf-ts/for-angular"), "presentModalConfirm") as unknown as Mock;
    presentModalConfirm.mockReset();
    see = stubInView();
    toast = {
      success: vi.spyOn(getNgxToast(), "success").mockResolvedValue(undefined as never) as unknown as Mock,
      error: vi.spyOn(getNgxToast(), "error").mockResolvedValue(undefined as never) as unknown as Mock,
    };
    deleteAllowed = signal({ deleteConversations: true });
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    api.archivedGroups.mockImplementation(groups);
    api.archivedSessions.mockImplementation(answer);
    api.archivedSessionIds.mockImplementation((workspace?: string) =>
      of({ ids: stored.filter((row) => !workspace || workspaceOf(row) === workspace).map(({ sessionId }) => sessionId) })
    );
    api.deleteSession.mockImplementation((sessionId: string) => {
      stored = stored.filter((row) => row.sessionId !== sessionId);
      return of({ sessionId, removed: [sessionId] });
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: HarnessUiApi, useValue: api },
        { provide: HarnessPreferencesService, useValue: { workspace: deleteAllowed } },
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: {
            onNotice: (listener: (notice: HarnessNotice) => void) => ((tell = listener), () => undefined),
            onConnected: () => () => undefined,
          },
        },
        provideRouter([]),
        provideTranslateService(),
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  it("shows only the names and the totals at first: no conversation is asked, nor the lists of the menu", async () => {
    const section = await open([...both(30), talk(500, { workspaceId: undefined })]);
    await until(() => expect(root().querySelectorAll("ngx-decaf-harness-settings-card")).toHaveLength(3));
    expect(toggle("ws-1").textContent).toContain("Alpha");
    expect(toggle("none").textContent).toContain("harness.workspaces.archived.noWorkspace");
    expect(section.store.total()).toBe(61);
    expect(drawn()).toEqual([]);
    expect(api.archivedSessions).not.toHaveBeenCalled();
    expect(api.sessions).not.toHaveBeenCalled();
    expect(api.workspaceBaseline).not.toHaveBeenCalled();
    // The name is in the card, not over it.
    expect(byId("settings-card-title")).toBeNull();
  });

  it("opens and closes a group from its first row, a button that says its state and what it controls", async () => {
    await open([talk(1), talk(2, { workspaceId: "ws-2" })]);
    await until(() => expect(group("ws-1")).not.toBeNull());
    expect(toggle("ws-1").getAttribute("aria-expanded")).toBe("false");
    const region = document.getElementById(toggle("ws-1").getAttribute("aria-controls")!)!;
    expect(group("ws-1").contains(region)).toBe(true);
    expect(region.hidden).toBe(true);
    await expand("ws-1");
    expect(toggle("ws-1").getAttribute("aria-expanded")).toBe("true");
    expect(region.hidden).toBe(false);
    expect(drawn()).toEqual(["s1"]);
    expect(root().querySelector("time")!.getAttribute("datetime")).toBe(new Date(NOW - 1000).toISOString());
    toggle("ws-1").click();
    await until(() => expect(drawn()).toEqual([]));
  });

  it("reads 10, asks no more until Show more, and from there the scroll asks: each row once, in order", async () => {
    await open(Array.from({ length: 150 }, (_, index) => talk(index)));
    await until(() => expect(group("ws-1")).not.toBeNull());
    await expand("ws-1");
    expect(drawn()).toEqual(ids("ws-1", 10));
    reach("ws-1");
    expect(asked()).toEqual([["ws-1", 1, 10]]);
    showMore("ws-1");
    await until(() => expect(drawn()).toEqual(ids("ws-1", 60)));
    // The button is gone, and the focus it had is in the last row there was.
    expect(byId("archived-show-more")).toBeNull();
    expect(document.activeElement?.closest("[data-session-id]")?.getAttribute("data-session-id")).toBe(ids("ws-1", 10).at(-1));
    reach("ws-1");
    await until(() => expect(drawn()).toEqual(ids("ws-1", 120)));
    reach("ws-1");
    await until(() => expect(drawn()).toEqual(ids("ws-1")));
    reach("ws-1");
    expect(asked()).toEqual([["ws-1", 1, 10], ["ws-1", 1, 60], ["ws-1", 2, 60], ["ws-1", 3, 60]]);
  });

  it("keeps two open groups apart: the end of each one asks only for its own next page", async () => {
    await open(both(150));
    await until(() => expect(group("ws-2")).not.toBeNull());
    for (const workspace of ["ws-1", "ws-2"]) {
      await expand(workspace);
      showMore(workspace);
      await until(() => expect(drawn(group(workspace))).toHaveLength(60));
    }
    reach("ws-2");
    await until(() => expect(drawn(group("ws-2"))).toHaveLength(120));
    expect(drawn(group("ws-1"))).toHaveLength(60);
    reach("ws-1");
    reach("ws-2");
    await until(() => expect(drawn(group("ws-2"))).toEqual(ids("ws-2")));
    await until(() => expect(drawn(group("ws-1"))).toEqual(ids("ws-1", 120)));
    reach("ws-1");
    await until(() => expect(drawn(group("ws-1"))).toEqual(ids("ws-1")));
  });

  it("has the server search, shows the groups found open, and finds a row never read", async () => {
    const section = await open([
      ...Array.from({ length: 130 }, (_, index) => talk(index)),
      talk(500, { title: "Needle", workspaceId: "ws-2" }),
    ]);
    await until(() => expect(group("ws-1")).not.toBeNull());
    await expand("ws-1");
    section.store.search.set("needle");
    await until(() => expect(byId("archived-group-ws-1")).toBeNull());
    expect(toggle("ws-2").getAttribute("aria-expanded")).toBe("true");
    reach("ws-2");
    await until(() => expect(drawn()).toEqual(["s500"]));
    expect(section.store.total()).toBe(1);
    // The filter still offers the workspace the search left with none.
    expect(section.workspaceOptions().map(({ value }) => value)).toEqual(["all", "ws-1", "ws-2"]);
    section.store.search.set("nothing like it");
    await until(() => expect(byId("archived-no-results")).not.toBeNull());
    expect(byId("archived-no-results")!.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    // Without the search the groups are as the person left them.
    section.store.search.set("");
    await until(() => expect(toggle("ws-1").getAttribute("aria-expanded")).toBe("true"));
    expect(toggle("ws-2").getAttribute("aria-expanded")).toBe("false");
  });

  it("shows only the chosen workspace, open, and it can still be closed", async () => {
    const section = await open(both(3));
    await until(() => expect(group("ws-2")).not.toBeNull());
    section.store.workspace.set("ws-2");
    await until(() => expect(byId("archived-group-ws-1")).toBeNull());
    reach("ws-2");
    await until(() => expect(drawn()).toEqual(ids("ws-2")));
    expect(section.store.total()).toBe(3);
    toggle("ws-2").click();
    await until(() => expect(drawn()).toEqual([]));
  });

  it("neither skips nor repeats a row when one leaves or arrives between two pages", async () => {
    await open(Array.from({ length: 130 }, (_, index) => talk(index)));
    await until(() => expect(group("ws-1")).not.toBeNull());
    await expand("ws-1");
    showMore("ws-1");
    await until(() => expect(drawn()).toHaveLength(60));
    // Restored in another tab, with its notice.
    stored = stored.filter(({ sessionId }) => sessionId !== "s5");
    tell({ type: "session-created", sessionId: "s5" });
    await until(() => expect(drawn()).toEqual(ids("ws-1", 60)));
    // Archived in another tab, and its notice is not here yet when the scroll asks for the page.
    stored = [talk(-1), ...stored];
    reach("ws-1");
    await until(() => expect(drawn()).toHaveLength(120));
    await until(() => expect(drawn()).toEqual(ids("ws-1", 120)));
    reach("ws-1");
    await until(() => expect(drawn()).toEqual(ids("ws-1")));
  });

  it("follows a conversation archived elsewhere in the total of a closed group, with one read for many notices", async () => {
    const section = await open([talk(1)]);
    await until(() => expect(section.store.total()).toBe(1));
    stored = [talk(2, { workspaceId: "ws-2" }), talk(3), ...stored];
    for (const sessionId of ["s2", "s3"]) tell({ type: "session-removed", sessionId });
    await until(() => expect(section.store.total()).toBe(3));
    expect(group("ws-2")).not.toBeNull();
    expect(api.archivedGroups).toHaveBeenCalledTimes(2);
    expect(api.archivedSessions).not.toHaveBeenCalled();
  });

  it("keeps the rows when a page fails, asks nothing more by itself, and Retry reads it", async () => {
    await open(Array.from({ length: 150 }, (_, index) => talk(index)));
    await until(() => expect(group("ws-1")).not.toBeNull());
    await expand("ws-1");
    showMore("ws-1");
    await until(() => expect(drawn()).toHaveLength(60));
    api.archivedSessions.mockImplementation(() => throwError(() => new Error("offline")));
    reach("ws-1");
    await until(() => expect(byId("archived-more-error")).not.toBeNull());
    expect(drawn()).toHaveLength(60);
    const before = asked().length;
    reach("ws-1");
    expect(asked()).toHaveLength(before);
    api.archivedSessions.mockImplementation(answer);
    byId("archived-more-retry")!.querySelector("button")!.click();
    await until(() => expect(drawn()).toHaveLength(120));
    expect(byId("archived-more-error")).toBeNull();
  });

  it("shows the failure of the totals in the card, and Retry reads them", async () => {
    api.archivedGroups.mockImplementationOnce(() => throwError(() => new Error("offline")));
    await open([talk(1)]);
    await until(() => expect(byId("settings-card-error")).not.toBeNull());
    byId("settings-card-retry")!.querySelector("button")!.click();
    await until(() => expect(byId("archived-group-ws-1")).not.toBeNull());
    expect(byId("settings-card-error")).toBeNull();
  });

  it("shows the empty state in the card, and no Delete all", async () => {
    const section = await open([]);
    await until(() => expect(byId("archived-empty")).not.toBeNull());
    expect(byId("archived-empty")!.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    expect(section.canDeleteAll()).toBe(false);
  });

  it("opens a conversation, and says so when it has no workspace", async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    await open([talk(1), talk(2, { workspaceId: undefined })]);
    await until(() => expect(group("none")).not.toBeNull());
    await expand("ws-1");
    await expand("none");
    await choose("s1", "open");
    expect(navigate).toHaveBeenCalledWith(["/workspace", "ws-1"], { queryParams: { sessionId: "s1" } });
    await choose("s2", "open");
    expect(toast.error).toHaveBeenCalledWith("harness.sessionsList.session.noWorkspace");
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("restores a conversation: it leaves, the total follows and the next row takes the focus", async () => {
    const section = await open([talk(1), talk(2), talk(3)]);
    await until(() => expect(group("ws-1")).not.toBeNull());
    await expand("ws-1");
    api.unarchiveWorkspaceSession.mockImplementation((sessionId: string) => {
      stored = stored.filter((row) => row.sessionId !== sessionId);
      return of({ archivedSessionIds: stored.map((row) => row.sessionId) });
    });
    await choose("s2", "restore");
    await until(() => expect(drawn()).toEqual(["s1", "s3"]));
    expect(section.store.total()).toBe(2);
    await until(() =>
      expect(document.activeElement?.closest("[data-session-id]")?.getAttribute("data-session-id")).toBe("s3")
    );
  });

  it("deletes one conversation through the question of the store", async () => {
    const section = await open([talk(1), talk(2)]);
    await until(() => expect(group("ws-1")).not.toBeNull());
    await expand("ws-1");
    await choose("s1", "delete");
    expect(section.store.deleteDialog()).toMatchObject({ sessionId: "s1", stopActivity: false });
    expect(byId("sessions-list-delete-dialog")).not.toBeNull();
    section.store.confirmDeleteDialog();
    await until(() => expect(drawn()).toEqual(["s2"]));
    expect(api.deleteSession).toHaveBeenCalledWith("s1", { stopActivity: false });
  });

  it("deletes all of them, also the ones never read, and asks with the real number", async () => {
    answers("confirm");
    const section = await open(both(44));
    await until(() => expect(group("ws-1")).not.toBeNull());
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    await section.deleteAll();
    expect(instant).toHaveBeenCalledWith("harness.workspaces.archived.deleteConfirmMessage", { count: 88 });
    expect(api.deleteSession).toHaveBeenCalledTimes(88);
    expect(api.deleteSession).toHaveBeenCalledWith("s87", { archivedOnly: true });
    expect(instant).toHaveBeenCalledWith("harness.workspaces.archived.deleteSummary", { deleted: 88, left: 0 });
    await until(() => expect(byId("archived-empty")).not.toBeNull());
  });

  it("deletes all of the chosen workspace, whatever the search, and then shows every workspace again", async () => {
    answers("confirm");
    const section = await open([talk(1), talk(2), talk(3, { workspaceId: "ws-2" })]);
    section.store.workspace.set("ws-1");
    section.store.search.set("talk 1");
    await until(() => expect(section.store.total()).toBe(1));
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    await section.deleteAll();
    expect(instant).toHaveBeenCalledWith("harness.workspaces.archived.deleteConfirmMessageOf", { count: 2, name: "Alpha" });
    expect(api.deleteSession.mock.calls.map(([id]) => id)).toEqual(["s1", "s2"]);
    await until(() => expect(section.store.workspace()).toBe("all"));
  });

  it("goes on after a refusal, says how many were left, and deletes nothing when the question is refused", async () => {
    const section = await open([talk(1), talk(2)]);
    await until(() => expect(group("ws-1")).not.toBeNull());
    answers("cancel");
    await section.deleteAll();
    expect(api.deleteSession).not.toHaveBeenCalled();
    answers("confirm");
    const remove = api.deleteSession.getMockImplementation()!;
    // Restored after the question: the server refuses it.
    api.deleteSession.mockImplementation((id: string, options: unknown) =>
      id === "s1" ? throwError(() => ({ status: 409 })) : remove(id, options)
    );
    const instant = vi.spyOn(TestBed.inject(TranslateService), "instant");
    await section.deleteAll();
    expect(instant).toHaveBeenCalledWith("harness.workspaces.archived.deleteSummary", { deleted: 1, left: 1 });
    expect(toast.error).toHaveBeenCalled();
  });

  it("draws no Delete while deleting is off, and sends nobody to another page for it", async () => {
    deleteAllowed.set({ deleteConversations: false });
    const section = await open([talk(1)]);
    await until(() => expect(group("ws-1")).not.toBeNull());
    await expand("ws-1");
    expect(byId("archived-list")!.hasAttribute("data-delete-off")).toBe(true);
    expect(section.canDeleteAll()).toBe(false);
    root().querySelector<HTMLElement>('[data-testid="archived-menu-button"] button')!.click();
    await until(() => expect(document.querySelector('[data-testid="archived-menu-s1-restore"]')).not.toBeNull());
    expect(document.querySelector('[data-testid="archived-menu-s1-delete"]')).toBeNull();
    deleteAllowed.set({ deleteConversations: true });
    await until(() => expect(byId("archived-list")!.hasAttribute("data-delete-off")).toBe(false));
  });
});
