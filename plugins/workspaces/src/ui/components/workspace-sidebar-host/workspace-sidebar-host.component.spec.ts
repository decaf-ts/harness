/**
 * @module harness-workspaces/ui/components/workspace-sidebar-host
 * @description Coverage for the host of the Workspace page left slot: the three actions it
 * registers while mounted, the sidebar method each one calls, and the removal of the actions on
 * destroy.
 */
import { ElementRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { TranslateModule } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { HarnessUiApi, WorkspaceService } from "@harness/ui";
import { HarnessWorkspaceSidebarComponent } from "../harness-workspace-sidebar/harness-workspace-sidebar.component";
import { menuActions } from "../actions/actions.registry";
import { WorkspaceSidebarHostComponent } from "./workspace-sidebar-host.component";

describe("WorkspaceSidebarHostComponent", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("adds three actions when created, each calls the sidebar, and removes them when destroyed", () => {
    const mediaDark = signal(false);
    const page = {
      workspaces: signal([]),
      sessions: signal([]),
      activeWorkspaceId: signal<string | null>("ws-1"),
      activeSessionId: signal<string | null>(null),
      init: vi.fn(() => Promise.resolve()),
      newSession: vi.fn(() => Promise.resolve()),
      openSession: vi.fn(() => Promise.resolve()),
      selectWorkspace: vi.fn(() => Promise.resolve()),
      forgetArchivedSession: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [WorkspaceSidebarHostComponent, TranslateModule.forRoot()],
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
    expect(menuActions().map((action) => action.id)).toEqual(["home"]);

    const fixture = TestBed.createComponent(WorkspaceSidebarHostComponent);
    fixture.detectChanges();
    expect(menuActions().map((action) => action.id)).toEqual(["home", "search", "refresh", "new-session"]);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="workspace-sidebar-host"]')
    ).not.toBeNull();

    const sidebar: HarnessWorkspaceSidebarComponent = fixture.debugElement.query(
      By.directive(HarnessWorkspaceSidebarComponent)
    ).componentInstance;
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
