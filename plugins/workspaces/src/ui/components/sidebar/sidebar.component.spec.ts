/**
 * @module harness-workspaces/ui/components/sidebar/sidebar.component.spec
 * @description Coverage for the Workspace sidebar: the three actions it registers while mounted,
 * the sidebar method each one calls and their removal on destroy; the page service receiving the
 * chosen conversation, workspace, new session and archived conversation; `init` running once; and
 * `sessionsRead()` reading the list again.
 */
import { ElementRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter, Router } from "@angular/router";
import { TranslateModule } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { HARNESS_SHORTCUTS, HarnessUiApi, setActivePlugins, type HarnessShortcuts } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "../../services/workspace.service";
import type { HarnessSession, WorkspaceSummary } from "@decaf-ts/harness-core/ui/common";
import { menuActions } from "../actions/actions.registry";
import { DcfHarnessWorkspacesListComponent } from "../list/list.component";
import { DcfHarnessWorkspacesSidebarComponent } from "./sidebar.component";

interface PageStub {
  workspaces: ReturnType<typeof signal<WorkspaceSummary[]>>;
  sessionsRead: ReturnType<typeof signal<number>>;
  keepSession: ReturnType<typeof vi.fn<(session: HarnessSession) => void>>;
  routeWorkspaceOrEmpty: () => string;
  activeWorkspaceId: ReturnType<typeof signal<string | null>>;
  activeSessionId: ReturnType<typeof signal<string | null>>;
  init: ReturnType<typeof vi.fn>;
  newSession: ReturnType<typeof vi.fn>;
  openSession: ReturnType<typeof vi.fn>;
  selectWorkspace: ReturnType<typeof vi.fn>;
  forgetArchivedSession: ReturnType<typeof vi.fn>;
  forgetDeletedSession: ReturnType<typeof vi.fn>;
}

function pageStub(): PageStub {
  return {
    workspaces: signal<WorkspaceSummary[]>([]),
    sessionsRead: signal(0),
    keepSession: vi.fn(),
    routeWorkspaceOrEmpty: () => "ws-route",
    activeWorkspaceId: signal<string | null>("ws-1"),
    activeSessionId: signal<string | null>(null),
    init: vi.fn(() => Promise.resolve()),
    newSession: vi.fn(() => Promise.resolve()),
    openSession: vi.fn(() => Promise.resolve()),
    selectWorkspace: vi.fn(() => Promise.resolve()),
    forgetArchivedSession: vi.fn(),
    forgetDeletedSession: vi.fn(),
  };
}

const sessionsPage = vi.fn(({ workspace }: { workspace: string }) =>
  of({ rows: [{ sessionId: "s1", title: "One", model: "m", workspaceId: workspace, createdAt: 1, updatedAt: 1 }], total: 1, pinned: [] })
);

function configure(page: PageStub, shortcuts?: Partial<HarnessShortcuts>): void {
  const mediaDark = signal(false);
  TestBed.configureTestingModule({
    imports: [DcfHarnessWorkspacesSidebarComponent, TranslateModule.forRoot()],
    providers: [
      provideRouter([]),
      { provide: WorkspaceService, useValue: page },
      { provide: HarnessUiApi, useValue: { workspaces: () => of([]), sessionsPage, agentConversations: () => of([]) } },
      ...(shortcuts ? [{ provide: HARNESS_SHORTCUTS, useValue: shortcuts }] : []),
      {
        provide: NgxMediaService,
        useValue: {
          isDarkModeSignal: mediaDark,
          toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
            host.nativeElement.classList.toggle(name, enabled),
        },
      },
    ],
  });
}

describe("WorkspaceSidebarHostComponent", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("adds three actions when created, each calls the sidebar, and removes them when destroyed", () => {
    configure(pageStub());
    expect(menuActions().map((action) => action.id)).toEqual(["home"]);

    const fixture = TestBed.createComponent(DcfHarnessWorkspacesSidebarComponent);
    fixture.detectChanges();
    expect(menuActions().map((action) => action.id)).toEqual(["home", "search", "refresh", "new-session"]);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="workspace-sidebar-host"]')
    ).not.toBeNull();

    const sidebar = fixture.componentInstance;
    const toggle = vi.spyOn(sidebar, "toggleSearch");
    const refresh = vi.spyOn(sidebar, "refresh");
    const newSession = vi.spyOn(sidebar, "newSession");
    const run = (id: string): void => menuActions().find((action) => action.id === id)!.handler!();

    run("search");
    run("refresh");
    run("new-session");
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(newSession).toHaveBeenCalledTimes(1);

    fixture.destroy();
    expect(menuActions().map((action) => action.id)).toEqual(["home"]);
  });
});

describe("HarnessWorkspaceSidebarComponent", () => {
  let page: PageStub;

  beforeEach(() => {
    page = pageStub();
    configure(page);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    setActivePlugins(null);
  });

  const mount = () => {
    const fixture = TestBed.createComponent(DcfHarnessWorkspacesSidebarComponent);
    fixture.detectChanges();
    return fixture;
  };

  const listOf = (fixture: ReturnType<typeof mount>): DcfHarnessWorkspacesListComponent =>
    fixture.debugElement.query(By.directive(DcfHarnessWorkspacesListComponent)).componentInstance;

  it("the button opens the page of the workspace, and is absent while the plugin is off", () => {
    setActivePlugins(null);
    const fixture = mount();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    const host = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '[data-testid="sessions-list-orchestration"]'
    );
    expect(host).not.toBeNull();
    (host!.matches("button") ? host : host!.querySelector("button"))!.click();
    expect(navigate).toHaveBeenCalledWith(["/orchestration", "ws-1"]);

    setActivePlugins(["workspaces"]);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="sessions-list-orchestration"]')
    ).toBeNull();
  });

  it("calls init once and sends the chosen conversation, workspace, new session and archived conversation to the page service", () => {
    const fixture = mount();
    expect(page.init).toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    expect(page.init).toHaveBeenCalledTimes(1);

    const list = listOf(fixture);
    list.sessionSelected.emit({ sessionId: "s1", workspaceId: "ws-2" });
    expect(page.openSession).toHaveBeenLastCalledWith("s1", undefined, "ws-2");
    // The page has its title and model at once, with no request.
    expect(page.keepSession).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ sessionId: "s1", title: "One", model: "m" }));
    list.sessionSelected.emit({ sessionId: "s2" });
    expect(page.openSession).toHaveBeenLastCalledWith("s2", undefined, "ws-1");

    list.workspaceSelected.emit({ workspaceId: "ws-2" });
    expect(page.selectWorkspace).toHaveBeenCalledWith("ws-2");
    list.workspaceSelected.emit({});
    expect(page.selectWorkspace).toHaveBeenCalledTimes(1);

    list.newSession.emit({});
    expect(page.newSession).toHaveBeenCalledTimes(1);

    list.sessionArchived.emit({ sessionId: "s3" });
    expect(page.forgetArchivedSession).toHaveBeenCalledWith("s3");

    list.sessionDeleted.emit({ sessionId: "s4" });
    expect(page.forgetDeletedSession).toHaveBeenCalledWith("s4");
  });

  it("runs the search and new-conversation shortcuts through the registry", () => {
    TestBed.resetTestingModule();
    configure(page, {
      matches: (id: string, event: KeyboardEvent) =>
        (id === "workspace.search" && event.code === "KeyK") ||
        (id === "workspace.newConversation" && event.code === "KeyN"),
    });
    const fixture = mount();
    const sidebar = fixture.componentInstance;
    const toggleSearch = vi.spyOn(sidebar, "toggleSearch");
    const search = new KeyboardEvent("keydown", { code: "KeyK", ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(search);
    expect(search.defaultPrevented).toBe(true);
    expect(toggleSearch).toHaveBeenCalledOnce();
    const create = new KeyboardEvent("keydown", { code: "KeyN", ctrlKey: true, altKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(create);
    expect(create.defaultPrevented).toBe(true);
    expect(page.newSession).toHaveBeenCalledOnce();
  });

  it("reads the workspace of the address while the page has none open, never all of them", () => {
    page.activeWorkspaceId.set(null);
    sessionsPage.mockClear();
    mount();
    expect(sessionsPage.mock.calls.map(([query]) => query.workspace)).toEqual(["ws-route"]);
  });

  it("reads the list again when the open conversations were read again, and not when it is made", async () => {
    const fixture = mount();
    const list = listOf(fixture);
    const refresh = vi.spyOn(list, "refresh");
    fixture.detectChanges();
    expect(refresh).not.toHaveBeenCalled();

    page.sessionsRead.set(1);
    fixture.detectChanges();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
