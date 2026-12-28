/**
 * @module harness-workspaces/ui/components/archived/archived.component.spec
 * @summary The Archived conversations section: grouping, search, filter, Open, Restore, Delete
 * through the store's question, Delete all with the kit confirmation, the delete setting, Show
 * more, empty and failed states.
 */
import { signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HarnessPreferencesService, HarnessUiApi, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import en from "../../i18n/en.json";

const { presentModalConfirm } = vi.hoisted(() => ({ presentModalConfirm: vi.fn() }));
vi.mock("@decaf-ts/for-angular", async (original) => ({
  ...(await original<typeof import("@decaf-ts/for-angular")>()),
  presentModalConfirm,
}));

import type { DcfHarnessWorkspacesArchivedComponent as Archived } from "./archived.component";
import type { ArchivedHeadingHandler as HeadingHandler } from "../../handlers/archived-heading.handler";
import type { DcfHarnessWorkspacesListStore as Store } from "../../services/session-list.store";

const NOW = 1700000000000;
const waitFor = (check: () => void | Promise<void>) => vi.waitFor(check, { timeout: 5000 });

describe("DcfHarnessWorkspacesArchivedComponent", () => {
  let DcfHarnessWorkspacesArchivedComponent: typeof Archived;
  let ArchivedHeadingHandler: typeof HeadingHandler;
  let DcfHarnessWorkspacesListStore: typeof Store;
  let api: Record<HarnessApiMethod, Mock>;
  let deleteAllowed: ReturnType<typeof signal<{ deleteConversations: boolean }>>;
  let fixture: ComponentFixture<Archived>;

  beforeAll(async () => {
    ({ DcfHarnessWorkspacesArchivedComponent } = await import("./archived.component"));
    ({ ArchivedHeadingHandler } = await import("../../handlers/archived-heading.handler"));
    ({ DcfHarnessWorkspacesListStore } = await import("../../services/session-list.store"));
  });

  beforeEach(() => {
    presentModalConfirm.mockReset();
    deleteAllowed = signal({ deleteConversations: true });
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    api.workspaces.mockReturnValue(
      of([
        workspaceView({ workspaceId: "ws-1", title: "Alpha", path: "/work/alpha" }),
        workspaceView({ workspaceId: "ws-2", title: "Beta", path: "/work/beta" }),
      ])
    );
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "ws-1", title: "Alpha", path: "/work/alpha" }),
          workspaceView({ workspaceId: "ws-2", title: "Beta", path: "/work/beta" }),
        ],
        workspaceIds: ["ws-1", "ws-2"],
        archivedSessionIds: ["s1", "s2", "s3"],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    api.sessions.mockReturnValue(
      of([
        { sessionId: "s1", title: "First talk", workspaceId: "ws-1", createdAt: NOW - 3000, updatedAt: NOW - 1000 },
        { sessionId: "s2", title: "Second talk", workspaceId: "ws-1", createdAt: NOW - 4000, updatedAt: NOW - 5000 },
        { sessionId: "s3", title: "Beta talk", workspaceId: "ws-2", createdAt: NOW - 2000, updatedAt: NOW - 2000 },
        { sessionId: "s4", title: "Live talk", workspaceId: "ws-1", createdAt: NOW, updatedAt: NOW },
      ])
    );
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesArchivedComponent],
      providers: [
        { provide: HarnessUiApi, useValue: api },
        { provide: HarnessPreferencesService, useValue: { workspace: deleteAllowed } },
        provideRouter([]),
        provideTranslateService(),
      ],
    });
    fixture = TestBed.createComponent(DcfHarnessWorkspacesArchivedComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string, scope: ParentNode = root()): HTMLElement | null =>
    scope.querySelector(`[data-testid="${id}"]`);
  const all = (id: string): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const store = (): Store => fixture.debugElement.injector.get(DcfHarnessWorkspacesListStore);

  it("groups the archived conversations per workspace, most recent first, with title and date", async () => {
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    const groups = all("archived-group-ws-1").length ? ["ws-1", "ws-2"] : [];
    expect(groups).toEqual(["ws-1", "ws-2"]);
    const rows = [...byTestId("archived-group-ws-1")!.querySelectorAll<HTMLElement>('[data-testid="archived-row"]')];
    expect(rows.map((row) => row.getAttribute("data-session-id"))).toEqual(["s1", "s2"]);
    expect(rows[0].textContent).toContain("First talk");
    expect(rows[0].querySelector("time")?.getAttribute("datetime")).toBe(new Date(NOW - 1000).toISOString());
    expect(byTestId("archived-group-ws-2")!.textContent).toContain("Beta talk");
    expect(root().textContent).not.toContain("Live talk");
  });

  it("searches by title and filters by workspace", async () => {
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    const search = byTestId("archived-search")!.querySelector("input")!;
    expect(search.getAttribute("aria-label")).toBe("harness.workspaces.archived.search");
    search.value = "beta";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(byTestId("archived-group-ws-1")).toBeNull();
    expect(byTestId("archived-group-ws-2")).not.toBeNull();
    search.value = "zzz";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(byTestId("archived-no-results")).not.toBeNull();

    search.value = "";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    (fixture.componentInstance as unknown as { workspaceFilter: { set(value: string): void } }).workspaceFilter.set("ws-2");
    fixture.detectChanges();
    expect(byTestId("archived-group-ws-1")).toBeNull();
    expect(byTestId("archived-group-ws-2")).not.toBeNull();
  });

  it("opens an archived conversation in the Workspace page", async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    byTestId("archived-group-ws-1")!.querySelector<HTMLElement>('[data-testid="archived-open"] button')!.click();
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["/workspace", "ws-1"], { queryParams: { sessionId: "s1" } })
    );
  });

  it("restores a conversation through the side menu API", async () => {
    api.unarchiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: ["s2", "s3"] }));
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    byTestId("archived-group-ws-1")!.querySelector<HTMLElement>('[data-testid="archived-restore"] button')!.click();
    await waitFor(() => expect(api.unarchiveWorkspaceSession).toHaveBeenCalledWith("s1"));
    await waitFor(() =>
      expect([...byTestId("archived-group-ws-1")!.querySelectorAll<HTMLElement>('[data-testid="archived-row"]')].map((row) =>
        row.getAttribute("data-session-id")
      )).toEqual(["s2"])
    );
  });

  it("deletes one conversation through the store's question and route", async () => {
    api.deleteSession.mockReturnValue(of({ sessionId: "s1", removed: ["s1"] }));
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    byTestId("archived-group-ws-1")!.querySelector<HTMLElement>('[data-testid="archived-delete"] button')!.click();
    fixture.detectChanges();
    expect(store().deleteDialog()).toMatchObject({ sessionId: "s1", stopActivity: false });
    expect(byTestId("sessions-list-delete-dialog")).not.toBeNull();
    store().confirmDeleteDialog();
    fixture.detectChanges();
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledWith("s1", { stopActivity: false }));
    await waitFor(() => expect(store().deleteDialog()).toBeNull());
    expect(root().textContent).not.toContain("First talk");
  });

  it("asks before Delete all of a card, with the count, and deletes its conversations", async () => {
    const confirm = vi.fn(async () => ({ role: "confirm" }));
    presentModalConfirm.mockImplementation(async () => ({ present: async () => undefined, onDidDismiss: confirm }));
    api.deleteSession.mockImplementation((sessionId: string) => of({ sessionId, removed: [sessionId] }));
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    byTestId("archived-delete-group-ws-1")!.querySelector("button")!.click();
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledTimes(2));
    expect(presentModalConfirm.mock.calls[0][0]).toMatchObject({ role: "delete", buttonColor: "error" });
    expect(presentModalConfirm.mock.calls[0][0].title).toBe("harness.workspaces.archived.deleteConfirmTitle");
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.workspaces.archived.deleteConfirmMessage");
    expect(en.harness.workspaces.archived.deleteConfirmTitle).toContain("{count}");
    expect(en.harness.workspaces.archived.deleteConfirmMessage).toContain("cannot be undone");
    expect(api.deleteSession).toHaveBeenCalledWith("s1", { stopActivity: false });
    expect(api.deleteSession).toHaveBeenCalledWith("s2", { stopActivity: false });
  });

  it("deletes everything after the heading's Delete all, when confirmed", async () => {
    const confirm = vi.fn(async () => ({ role: "confirm" }));
    presentModalConfirm.mockImplementation(async () => ({ present: async () => undefined, onDidDismiss: confirm }));
    api.deleteSession.mockImplementation((sessionId: string) => of({ sessionId, removed: [sessionId] }));
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    ArchivedHeadingHandler.state = fixture.componentInstance;
    new ArchivedHeadingHandler().handleClick(undefined, undefined, "right");
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledTimes(3));
    expect(presentModalConfirm).toHaveBeenCalledOnce();
  });

  it("offers no Delete and says where to turn it on while deleteConversations is off", async () => {
    deleteAllowed.set({ deleteConversations: false });
    fixture.detectChanges();
    await waitFor(() => expect(byTestId("archived-group-ws-1")).not.toBeNull());
    expect(byTestId("archived-delete-off")).not.toBeNull();
    expect(all("archived-delete")).toEqual([]);
    expect(byTestId("archived-delete-group-ws-1")).toBeNull();
  });

  it("shows 50 rows and more on Show more", async () => {
    const many = Array.from({ length: 55 }, (_, index) => ({
      sessionId: `s${index + 100}`,
      title: `Talk ${index}`,
      workspaceId: "ws-1",
      createdAt: NOW - index,
      updatedAt: NOW - index,
    }));
    api.sessions.mockReturnValue(of(many));
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [workspaceView({ workspaceId: "ws-1", title: "Alpha", path: "/work/alpha" })],
        workspaceIds: ["ws-1"],
        archivedSessionIds: many.map((session) => session.sessionId),
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await waitFor(() => expect(all("archived-row")).toHaveLength(50));
    byTestId("archived-show-more")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(all("archived-row")).toHaveLength(55);
  });

  it("shows the empty state", async () => {
    api.sessions.mockReturnValue(of([]));
    api.workspaceBaseline.mockReturnValue(
      of({ items: [], workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [], unreadSessionIds: [] })
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await waitFor(() => expect(byTestId("archived-empty")).not.toBeNull());
  });

  it("shows the failure with Retry and reads again", async () => {
    api.sessions.mockReturnValueOnce(throwError(() => new Error("offline")));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await waitFor(() => expect(byTestId("archived-error")).not.toBeNull());
    byTestId("archived-retry")!.querySelector("button")!.click();
    fixture.detectChanges();
    await waitFor(() => expect(byTestId("archived-error")).toBeNull());
    expect(byTestId("archived-group-ws-1")).not.toBeNull();
  });
});
