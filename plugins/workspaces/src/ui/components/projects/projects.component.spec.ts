/**
 * @module harness-workspaces/ui/components/projects/projects.component.spec
 * @summary The Projects section: the registered workspaces, its search, order, row menu, rename,
 * remove confirmation, empty and failed states.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import en from "../../i18n/en.json";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HarnessUiApi, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";

const { presentModalConfirm } = vi.hoisted(() => ({ presentModalConfirm: vi.fn() }));
vi.mock("@decaf-ts/for-angular", async (original) => ({
  ...(await original<typeof import("@decaf-ts/for-angular")>()),
  presentModalConfirm,
}));

import type { DcfHarnessWorkspacesProjectsComponent as Projects } from "./projects.component";
import type { ProjectsHeadingHandler as HeadingHandler } from "../../handlers/projects-heading.handler";

describe("DcfHarnessWorkspacesProjectsComponent", () => {
  let DcfHarnessWorkspacesProjectsComponent: typeof Projects;
  let ProjectsHeadingHandler: typeof HeadingHandler;
  let api: Record<HarnessApiMethod, Mock> & { deleteWorkspace: Mock };
  let fixture: ComponentFixture<Projects>;

  beforeAll(async () => {
    ({ DcfHarnessWorkspacesProjectsComponent } = await import("./projects.component"));
    ({ ProjectsHeadingHandler } = await import("../../handlers/projects-heading.handler"));
  });

  beforeEach(() => {
    presentModalConfirm.mockReset();
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation)) as Record<HarnessApiMethod, Mock> & {
      deleteWorkspace: Mock;
    };
    api.deleteWorkspace = vi.fn(() => of({ deleted: true }));
    api.workspaceBranch.mockImplementation((workspaceId: string) => of({ branch: `branch-${workspaceId}` }));
    api.workspaceBaseline.mockReturnValue(
      of({
        items: [
          workspaceView({ workspaceId: "a", title: "Alpha", path: "/work/alpha", sessionIds: ["s1", "s2"], updatedAt: "2026-12-20T10:00:00.000Z" }),
          workspaceView({ workspaceId: "b", title: "Beta", path: "/work/beta-very-long-folder-name-that-is-cut-in-the-middle", sessionIds: ["s3"], updatedAt: "2026-12-27T10:00:00.000Z" }),
        ],
        workspaceIds: ["a", "b"],
        archivedSessionIds: ["s2"],
        pinnedSessionIds: [],
        unreadSessionIds: [],
      })
    );
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesProjectsComponent],
      providers: [
        { provide: HarnessUiApi, useValue: api },
        provideRouter([]),
        provideTranslateService(),
      ],
    });
    fixture = TestBed.createComponent(DcfHarnessWorkspacesProjectsComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  const byTestId = (id: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);
  const rows = (): string[] =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll("[data-testid^=projects-row-]")].map((row) =>
      row.getAttribute("data-testid")!.replace("projects-row-", "")
    );

  it("lists the workspaces by last activity, with folder, branch and conversation numbers", async () => {
    await vi.waitFor(() => expect(rows()).toEqual(["b", "a"]));
    expect(byTestId("projects-path-b")?.getAttribute("title")).toBe("/work/beta-very-long-folder-name-that-is-cut-in-the-middle");
    expect(byTestId("projects-path-b")?.textContent).toContain("…");
    await vi.waitFor(() => expect(byTestId("projects-branch-a")?.textContent).toContain("branch-a"));
    const instance = fixture.componentInstance as unknown as {
      counts(ws: unknown): { active: number; archived: number };
      workspaces(): { workspaceId: string }[];
    };
    const ws = (id: string) => instance.workspaces().find((entry) => entry.workspaceId === id);
    expect(instance.counts(ws("a"))).toEqual({ active: 1, archived: 1 });
    expect(instance.counts(ws("b"))).toEqual({ active: 1, archived: 0 });
    expect(byTestId("projects-active-a")?.textContent).toContain("harness.workspaces.projects.active");
  });

  it("searches by name or folder and orders by name", async () => {
    const search = byTestId("projects-search")!.querySelector("input")!;
    expect(search.getAttribute("aria-label")).toBe("harness.workspaces.projects.search");
    search.value = "beta";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(rows()).toEqual(["b"]);
    search.value = "/work/alpha";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(rows()).toEqual(["a"]);
    search.value = "zzz";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(rows()).toEqual([]);
    expect(byTestId("projects-no-results")).not.toBeNull();
  });

  it("orders by name when chosen", async () => {
    await vi.waitFor(() => expect(rows()).toEqual(["b", "a"]));
    (fixture.componentInstance as unknown as { sort: { set(value: string): void } }).sort.set("name");
    fixture.detectChanges();
    expect(rows()).toEqual(["a", "b"]);
  });

  it("opens the row menu and opens the workspace or a new conversation", async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    byTestId("projects-menu-button-a")!.querySelector("button")!.click();
    fixture.detectChanges();
    const menu = () => document.querySelector<HTMLElement>('[data-testid="projects-menu-a-open"]');
    await vi.waitFor(() => expect(menu()).not.toBeNull());
    menu()!.click();
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["/workspace", "a"], { queryParams: { sessionId: "s1" } })
    );
  });

  it("renames a workspace from the modal and keeps the refusal inside it", async () => {
    const ws = (fixture.componentInstance as unknown as { workspaces(): { workspaceId: string; title: string; path: string; sessionIds: string[]; createdAt: string; updatedAt: string }[] }).workspaces()[0];
    api.renameWorkspace.mockReturnValueOnce(throwError(() => new Error("name taken")));
    (fixture.componentInstance as unknown as { openRename(ws: unknown): void }).openRename(ws);
    fixture.detectChanges();
    expect(byTestId("projects-rename-modal")).not.toBeNull();
    (fixture.componentInstance as unknown as { renameValue: { set(value: string): void } }).renameValue.set("Taken");
    (fixture.componentInstance as unknown as { submitRename(): void }).submitRename();
    await vi.waitFor(() => expect(byTestId("projects-rename-error")?.textContent).toContain("name taken"));
    expect(api.renameWorkspace).toHaveBeenCalledWith(ws.workspaceId, "Taken");

    api.renameWorkspace.mockReturnValueOnce(of({ workspace: { ...ws, title: "Renamed" } }));
    (fixture.componentInstance as unknown as { submitRename(): void }).submitRename();
    await vi.waitFor(() => expect(byTestId("projects-rename-error")).toBeNull());
    expect(fixture.nativeElement.textContent).toContain("Renamed");
  });

  it("asks before removing a workspace and deletes it on confirm", async () => {
    presentModalConfirm.mockResolvedValue({
      present: async () => undefined,
      onDidDismiss: async () => ({ role: "confirm" }),
    });
    (fixture.componentInstance as unknown as { requestRemove(ws: unknown): Promise<void> })
      .requestRemove((fixture.componentInstance as unknown as { workspaces(): unknown[] }).workspaces()[0]);
    await vi.waitFor(() => expect(api.deleteWorkspace).toHaveBeenCalledWith("a"));
    expect(presentModalConfirm.mock.calls[0][0]).toMatchObject({ role: "delete", buttonColor: "error" });
    expect(presentModalConfirm.mock.calls[0][0].message).toBe("harness.workspaces.projects.removeMessage");
    expect(en.harness.workspaces.projects.removeMessage).toContain("The folder and its files stay");
    expect(en.harness.workspaces.projects.removeMessage).toContain("conversations");
    expect(rows()).toEqual(["b"]);
  });

  it("opens the New workspace dialog from the heading handler", () => {
    ProjectsHeadingHandler.state = fixture.componentInstance;
    new ProjectsHeadingHandler().handleClick(undefined, undefined, "right");
    fixture.detectChanges();
    expect(byTestId("new-workspace-form")).not.toBeNull();
  });

  it("shows the empty state", async () => {
    api.workspaceBaseline.mockReturnValueOnce(
      of({ items: [], workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [], unreadSessionIds: [] })
    );
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("projects-empty")).not.toBeNull());
  });

  it("shows the failure with Retry and reads again", async () => {
    api.workspaceBaseline.mockReturnValueOnce(throwError(() => new Error("offline")));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("projects-error")).not.toBeNull());
    byTestId("projects-retry")!.querySelector("button")!.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(byTestId("projects-error")).toBeNull());
    expect(rows()).toEqual(["b", "a"]);
  });
});
