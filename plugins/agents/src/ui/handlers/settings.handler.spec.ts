/**
 * @module harness-agents/ui/handlers/settings.handler.spec
 * @summary The handler of the Limits cards converts the values of the form by table: a number becomes
 * a number, a switch becomes `true` or `false` (also from the text `"true"`) and the other choices
 * travel as text.
 */
import { EnvironmentInjector, runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HARNESS_UI_API_BASE } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENTS_TRANSPORT } from "../transport/agents.transport";
import { AgentsSettingsHandler } from "./settings.handler";

const API = { baseUrl: "http://x", token: undefined };
let transport: {
  settings: ReturnType<typeof vi.fn>;
  saveSettings: ReturnType<typeof vi.fn>;
};
let handler: AgentsSettingsHandler;

beforeEach(() => {
  transport = {
    settings: vi.fn(async () => ({ id: "agents" })),
    saveSettings: vi.fn(async (patch: Record<string, unknown>) => ({ id: "agents", ...patch })),
  };
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: HARNESS_UI_API_BASE, useValue: API.baseUrl },
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  handler = runInInjectionContext(TestBed.inject(EnvironmentInjector), () => new AgentsSettingsHandler());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("AgentsSettingsHandler", () => {
  it("sends a switch as true or false and a number as a number", async () => {
    await handler.save(API as never, {
      id: "agents",
      worktrees: "true",
      tasksAtOnce: "4",
      reviewRounds: "",
      talk: "team",
      stallMinutes: "20",
      protectedBranches: "main, master",
      followPullRequests: "ask",
      pullRequestSeconds: "45",
    });
    expect(transport.saveSettings).toHaveBeenLastCalledWith({
      worktrees: true,
      tasksAtOnce: 4,
      talk: "team",
      stallMinutes: 20,
      protectedBranches: "main, master",
      followPullRequests: "ask",
      pullRequestSeconds: 45,
    });

    await handler.save(API as never, { worktrees: false, tasksAtOnce: 6 });
    expect(transport.saveSettings).toHaveBeenLastCalledWith({ worktrees: false, tasksAtOnce: 6 });

    await handler.save(API as never, { worktrees: "false" });
    expect(transport.saveSettings).toHaveBeenLastCalledWith({ worktrees: false });
  });

  it("asks for the permission only when it is turned on", async () => {
    const requestPermission = vi.fn(async () => "granted");
    vi.stubGlobal("Notification", { permission: "default", requestPermission });
    transport.settings.mockResolvedValue({ id: "agents", taskNotices: false });
    await handler.load(API as never);
    await handler.save(API as never, { taskNotices: "true" });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await handler.save(API as never, { taskNotices: "true" });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await handler.save(API as never, { taskNotices: false });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await handler.save(API as never, { taskNotices: "true" });
    expect(requestPermission).toHaveBeenCalledTimes(2);

    transport.settings.mockResolvedValue({ id: "agents", taskNotices: true });
    await handler.load(API as never);
    await handler.save(API as never, { taskNotices: "true" });
    expect(requestPermission).toHaveBeenCalledTimes(2);
    await handler.save(API as never, { worktrees: true });
    expect(requestPermission).toHaveBeenCalledTimes(2);
  });

  it("shows a toast and keeps the switch on when the browser refuses or has no Notification", async () => {
    vi.stubGlobal("Notification", {
      permission: "default",
      requestPermission: vi.fn(async () => "denied"),
    });
    const notify = vi.fn();
    handler.notify = notify as unknown as AgentsSettingsHandler["notify"];
    await handler.save(API as never, { taskNotices: "true" });
    expect(notify).toHaveBeenCalledWith({ kind: "failed", text: "agents.settings.taskNotices.refused" });
    expect(transport.saveSettings).toHaveBeenLastCalledWith({ taskNotices: true });

    vi.stubGlobal("Notification", undefined);
    await handler.save(API as never, { taskNotices: false });
    transport.saveSettings.mockClear();
    notify.mockClear();
    await handler.save(API as never, { taskNotices: "true" });
    expect(notify).toHaveBeenCalledWith({ kind: "failed", text: "agents.settings.taskNotices.refused" });
    expect(transport.saveSettings).toHaveBeenLastCalledWith({ taskNotices: true });
  });
});
