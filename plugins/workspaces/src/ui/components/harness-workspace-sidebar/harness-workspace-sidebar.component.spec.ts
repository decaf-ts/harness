/**
 * @module harness-workspaces/ui/components/harness-workspace-sidebar
 * @description Coverage for the Workspace sidebar: the page service receives the chosen
 * conversation, workspace, new session and archived conversation; `init` runs once; and a
 * change of `sessions()` reads the list again.
 */
import { ElementRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { TranslateModule } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { HarnessUiApi, WorkspaceService } from "@harness/ui";
import type { HarnessSession, WorkspaceSummary } from "@harness/ui";
import { HarnessWorkspaceSessionsList } from "../harness-workspace-sessions-list/harness-workspace-sessions-list.component";
import { HarnessWorkspaceSidebarComponent } from "./harness-workspace-sidebar.component";

describe("HarnessWorkspaceSidebarComponent", () => {
  const mediaDark = signal(false);
  let page: {
    workspaces: ReturnType<typeof signal<WorkspaceSummary[]>>;
    sessions: ReturnType<typeof signal<HarnessSession[]>>;
    activeWorkspaceId: ReturnType<typeof signal<string | null>>;
    activeSessionId: ReturnType<typeof signal<string | null>>;
    init: ReturnType<typeof vi.fn>;
    newSession: ReturnType<typeof vi.fn>;
    openSession: ReturnType<typeof vi.fn>;
    selectWorkspace: ReturnType<typeof vi.fn>;
    forgetArchivedSession: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    page = {
      workspaces: signal<WorkspaceSummary[]>([]),
      sessions: signal<HarnessSession[]>([]),
      activeWorkspaceId: signal<string | null>("ws-1"),
      activeSessionId: signal<string | null>(null),
      init: vi.fn(() => Promise.resolve()),
      newSession: vi.fn(() => Promise.resolve()),
      openSession: vi.fn(() => Promise.resolve()),
      selectWorkspace: vi.fn(() => Promise.resolve()),
      forgetArchivedSession: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [HarnessWorkspaceSidebarComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: WorkspaceService, useValue: page },
        { provide: HarnessUiApi, useValue: { workspaces: () => of([]), sessions: () => of([]) } },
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
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const mount = () => {
    const fixture = TestBed.createComponent(HarnessWorkspaceSidebarComponent);
    fixture.detectChanges();
    return fixture;
  };

  const listOf = (fixture: ReturnType<typeof mount>): HarnessWorkspaceSessionsList =>
    fixture.debugElement.query(By.directive(HarnessWorkspaceSessionsList)).componentInstance;

  it("calls init once and sends the chosen conversation, workspace, new session and archived conversation to the page service", () => {
    const fixture = mount();
    expect(page.init).toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    expect(page.init).toHaveBeenCalledTimes(1);

    const list = listOf(fixture);
    list.sessionSelected.emit({ sessionId: "s1", workspaceId: "ws-2" });
    expect(page.openSession).toHaveBeenLastCalledWith("s1", undefined, "ws-2");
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
  });

  it("reads the list again when sessions() changes", async () => {
    const fixture = mount();
    const list = listOf(fixture);
    const refresh = vi.spyOn(list, "refresh");

    page.sessions.set([]);
    fixture.detectChanges();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
