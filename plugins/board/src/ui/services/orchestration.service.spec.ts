/**
 * @module harness-board/ui/services/orchestration.service.spec
 * @summary The creator and isolation registrations of the orchestration page, the team choice and the approval question.
 */
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HARNESS_WORKSPACE_PAGE,
  currentNewSessionCreator,
  currentNewSessionIsolation,
  registerNewSessionIsolation,
} from "@decaf-ts/harness-core/ui/common";
import type { HarnessSession, HarnessWorkspacePage } from "@decaf-ts/harness-core/ui/common";
import { DcfButtonComponent } from "@decaf-ts/for-angular";
import { HarnessError } from "@decaf-ts/harness/shared";
import { createFakeHarnessApi, harnessTestProviders } from "@harness/testing/harness-ui-testing";
import { OrchestrationHeadingHandler } from "../handlers/orchestration-heading.handler";
import { DcfHarnessBoardOrchestrationService } from "./orchestration.service";

function leadSession(overrides: Partial<HarnessSession> = {}): HarnessSession {
  return {
    sessionId: "s-1",
    title: "Lead",
    model: "m-1",
    status: "active",
    workspaceId: "ws-1",
    orchestration: { teamId: "team-1", worktrees: true },
    ...overrides,
  } as HarnessSession;
}

describe("DcfHarnessBoardOrchestrationService", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let service: DcfHarnessBoardOrchestrationService;
  let page: {
    activeSessionId: ReturnType<typeof signal<string | null>>;
    sessions: ReturnType<typeof signal<HarnessSession[]>>;
    activeWorkspaceId: ReturnType<typeof signal<string | null>>;
    workspaces: ReturnType<typeof signal<never[]>>;
    draftSessionId: ReturnType<typeof signal<string | null>>;
    newSessionIsolationAvailable: ReturnType<typeof signal<boolean>>;
    newSessionIsolate: ReturnType<typeof signal<boolean>>;
    newSessionIsolating: ReturnType<typeof signal<boolean>>;
    setNewSessionIsolate: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    selectWorkspace: ReturnType<typeof vi.fn>;
    newSession: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.clear();
    api = createFakeHarnessApi();
    api.hierarchies.mockReturnValue(of([{ id: "team-1", name: "Team one" } as never]));
    api.createOrchestration.mockReturnValue(of(leadSession()));
    page = {
      activeSessionId: signal<string | null>(null),
      sessions: signal<HarnessSession[]>([]),
      activeWorkspaceId: signal<string | null>("ws-1"),
      workspaces: signal([]),
      draftSessionId: signal<string | null>(null),
      newSessionIsolationAvailable: signal(false),
      newSessionIsolate: signal(false),
      newSessionIsolating: signal(false),
      setNewSessionIsolate: vi.fn(),
      refresh: vi.fn(async () => undefined),
      selectWorkspace: vi.fn(async () => undefined),
      newSession: vi.fn(async () => undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...harnessTestProviders(api),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page as unknown as HarnessWorkspacePage },
      ],
    });
    vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    service = TestBed.inject(DcfHarnessBoardOrchestrationService);
  });

  afterEach(() => {
    service?.leave();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  async function ready(): Promise<void> {
    service.enter();
    await vi.waitFor(() => expect(service.teamsRead()).toBe(true));
  }

  it("creates with the team and the box on", async () => {
    await ready();
    service.pickTeam("team-1");
    const isolation = currentNewSessionIsolation()!;
    await isolation.inspect("ws-1");
    await isolation.isolate("ws-1");

    const creator = currentNewSessionCreator()!;
    const created = await creator({ sessionId: "s-1", workspaceId: "ws-1" });

    expect(created.sessionId).toBe("s-1");
    expect(api.createOrchestration).toHaveBeenCalledWith({
      sessionId: "s-1",
      workspaceId: "ws-1",
      teamId: "team-1",
      worktrees: true,
    });
    expect(page.refresh).toHaveBeenCalledTimes(1);
  });

  it("with the box off it says so", async () => {
    const wrapped = {
      inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })),
      isolate: vi.fn(async () => "ws-2"),
    };
    const disposeWrapped = registerNewSessionIsolation(wrapped);
    try {
      api.agentsSettings.mockReturnValue(of({ worktrees: false }));
      await ready();
      const isolation = currentNewSessionIsolation()!;
      expect(await isolation.inspect("ws-1")).toEqual({
        available: true,
        defaultEnabled: false,
      });
      service.pickTeam("team-1");
      await currentNewSessionCreator()!({ sessionId: "s-1", workspaceId: "ws-1" });
      expect(api.createOrchestration).toHaveBeenCalledWith({
        sessionId: "s-1",
        workspaceId: "ws-1",
        teamId: "team-1",
        worktrees: false,
      });
    } finally {
      service.leave();
      disposeWrapped();
    }
  });

  it("asks for a team before sending", async () => {
    await ready();
    const creator = currentNewSessionCreator()!;
    const error = await creator({ sessionId: "s-1", workspaceId: "ws-1" }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).message).toContain("harness.board.topbar.chooseTeam");
    expect((error as HarnessError).code).toBe(400);
    expect(api.createOrchestration).not.toHaveBeenCalled();
  });

  it("takes both registrations back when it leaves", async () => {
    await ready();
    expect(currentNewSessionCreator()).not.toBeNull();
    expect(currentNewSessionIsolation()).not.toBeNull();
    service.pickTeam("team-1");
    api.createOrchestration.mockReturnValueOnce(throwError(() => ({ status: 401, error: "Approval required" })));
    api.approvalAccess.mockReturnValue(of({ secret: "pin", pinLength: 4 }));
    const pending = currentNewSessionCreator()!({ sessionId: "s-1", workspaceId: "ws-1" });
    const rejected = pending.catch((error: unknown) => error);
    await vi.waitFor(() => expect(service.approval.prompt()).not.toBeNull());

    service.leave();

    expect(currentNewSessionCreator()).toBeNull();
    expect(currentNewSessionIsolation()).toBeNull();
    const error = await rejected;
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(401);
  });

  it("an open orchestration shows its team and cannot change it", async () => {
    await ready();
    page.activeSessionId.set("s-1");
    page.sessions.set([leadSession({ orchestration: { teamId: "team-open", worktrees: false } })]);
    expect(service.open()?.sessionId).toBe("s-1");
    expect(service.team()).toBe("team-open");

    service.pickTeam("team-other");

    expect(service.team()).toBe("team-open");
    expect(localStorage.getItem("dcf-harness-orchestration-team:ws-1")).toBeNull();
  });

  it("a request that failed with the box on does not pass it to the next one", async () => {
    await ready();
    service.pickTeam("team-1");
    const isolation = currentNewSessionIsolation()!;
    await isolation.inspect("ws-1");
    await isolation.isolate("ws-1");
    api.createOrchestration.mockReturnValueOnce(throwError(() => ({ status: 500, error: "boom" })));
    const creator = currentNewSessionCreator()!;

    const failed = await creator({ sessionId: "s-1", workspaceId: "ws-1" }).catch((reason: unknown) => reason);
    expect(failed).toBeInstanceOf(HarnessError);
    expect((failed as HarnessError).message).toContain("boom");
    expect((failed as HarnessError).code).toBe(500);
    await creator({ sessionId: "s-2", workspaceId: "ws-1" });

    expect(api.createOrchestration).toHaveBeenCalledTimes(2);
    expect(api.createOrchestration).toHaveBeenLastCalledWith({
      sessionId: "s-2",
      workspaceId: "ws-1",
      teamId: "team-1",
      worktrees: false,
    });
  });

  it("a wide lead asks for the PIN, and the message goes after it", async () => {
    await ready();
    service.pickTeam("team-1");
    api.createOrchestration
      .mockReturnValueOnce(throwError(() => ({ status: 401, error: "Approval required" })))
      .mockReturnValueOnce(of(leadSession()));
    api.approvalAccess.mockReturnValue(of({ secret: "pin", pinLength: 4 }));
    const pending = currentNewSessionCreator()!({ sessionId: "s-1", workspaceId: "ws-1" });

    await vi.waitFor(() => expect(service.approval.prompt()).toEqual({ secret: "pin", pinLength: 4 }));
    service.approval.submit("1234");

    const created = await pending;
    expect(created.sessionId).toBe("s-1");
    expect(api.createOrchestration).toHaveBeenCalledTimes(2);
    expect(api.createOrchestration.mock.calls[1][1]).toEqual({ pin: "1234" });
  });

  it("asks for the PIN again after leaving and coming back", async () => {
    await ready();
    service.pickTeam("team-1");
    api.approvalAccess.mockReturnValue(of({ secret: "pin", pinLength: 4 }));
    api.createOrchestration
      .mockReturnValueOnce(throwError(() => ({ status: 401, error: "Approval required" })))
      .mockReturnValueOnce(of(leadSession()));
    const first = currentNewSessionCreator()!({ sessionId: "s-1", workspaceId: "ws-1" });
    await vi.waitFor(() => expect(service.approval.prompt()).toEqual({ secret: "pin", pinLength: 4 }));
    service.approval.submit("1234");
    await first;
    service.leave();

    await ready();
    service.pickTeam("team-1");
    api.createOrchestration
      .mockReturnValueOnce(throwError(() => ({ status: 401, error: "Approval required" })))
      .mockReturnValueOnce(of(leadSession({ sessionId: "s-2" })));
    const second = currentNewSessionCreator()!({ sessionId: "s-2", workspaceId: "ws-1" });
    const secondFailed = second.catch((error: unknown) => error);

    await vi.waitFor(() => expect(service.approval.prompt()).toEqual({ secret: "pin", pinLength: 4 }));
    service.approval.submit("5678");
    const created = await secondFailed;
    expect(created).toMatchObject({ sessionId: "s-2" });
  });

  it("stops the effects of the bar when the page is left", async () => {
    await ready();
    const fixture = TestBed.createComponent(DcfButtonComponent);
    const button = fixture.componentInstance;
    await new OrchestrationHeadingHandler().render(button, "left");
    TestBed.tick();
    expect(button.disabled()).toBe(true);

    service.leave();
    page.activeSessionId.set("s-1");
    page.sessions.set([leadSession()]);
    TestBed.tick();
    await Promise.resolve();
    TestBed.tick();

    expect(button.disabled()).toBe(true);
    fixture.destroy();
  });

  it("giving up the question refuses the message", async () => {
    await ready();
    service.pickTeam("team-1");
    api.createOrchestration.mockReturnValue(throwError(() => ({ status: 401, error: "Approval required" })));
    api.approvalAccess.mockReturnValue(of({ secret: "token" }));
    const pending = currentNewSessionCreator()!({ sessionId: "s-1", workspaceId: "ws-1" });
    const rejected = pending.catch((error: unknown) => error);

    await vi.waitFor(() => expect(service.approval.prompt()).toEqual({ secret: "token", pinLength: 0 }));
    service.cancel();

    const error = await rejected;
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).message).toContain("Approval required");
    expect((error as HarnessError).code).toBe(401);
  });
});
