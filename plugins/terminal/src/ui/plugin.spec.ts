import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { HARNESS_UI_API_BASE, WorkspaceService, rightPanelEntries, rightPanelGuests, setActivePlugins } from "@harness/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TerminalInfo, TerminalStreamOptions } from "../shared/live";
import { TERMINAL_PANEL_ID, resetTerminalTabs } from "./panel/terminal-tabs";
import { TerminalPlugin } from "./plugin";
import { resetTerminalConnections } from "./transport/terminal-live.connection";
import { TERMINAL_PTY_TRANSPORT } from "./transport/terminal-pty.transport";

describe("TerminalPlugin", () => {
  afterEach(() => {
    setActivePlugins(null);
    resetTerminalConnections();
    resetTerminalTabs();
  });

  it("holds the stream and the tabs of the server only while it is on", async () => {
    const agent = { id: "agent-1", kind: "agent", title: "build", sessionId: "s1", workspaceId: "w1" } as TerminalInfo;
    const signals: AbortSignal[] = [];
    const server = {
      stream: vi.fn((_client: string, options: TerminalStreamOptions) => {
        signals.push(options.signal!);
        queueMicrotask(() => {
          options.onEvent({ type: "ready", client: "c" });
          options.onEvent({ type: "list", limit: 3, sessionId: "s1", workspaceId: "w1", terminals: [agent] });
        });
        return new Promise<void>((resolve) => options.signal!.addEventListener("abort", () => resolve()));
      }),
      watch: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: WorkspaceService, useValue: { activeSessionId: signal("s1"), activeWorkspaceId: signal("w1") } },
        { provide: TERMINAL_PTY_TRANSPORT, useValue: server },
        provideHarnessPlugins([new TerminalPlugin(), new WorkspacesPlugin()]),
      ],
    });
    const turn = async (...ids: string[]) => {
      setActivePlugins(["workspaces", ...ids]);
      for (let step = 0; step < 3; step += 1) {
        TestBed.tick();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };
    const guests = () => (rightPanelGuests()[TERMINAL_PANEL_ID] ?? []).map(({ key }) => key);
    const opens = () => rightPanelEntries().some(({ id, loadComponent }) => id === TERMINAL_PANEL_ID && !!loadComponent);

    await turn("terminal");
    expect([opens(), guests()]).toEqual([true, ["agent-1"]]);
    await turn();
    expect([opens(), guests()]).toEqual([false, []]);
    expect(signals.map(({ aborted }) => aborted)).toEqual([true]);
    await turn("terminal");
    expect([opens(), guests()]).toEqual([true, ["agent-1"]]);
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
  });
});
