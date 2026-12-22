import { describe, expect, it, vi } from "vitest";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { WorkspaceService } from "@harness/ui";
import {
  HarnessPreferencesService,
  HarnessRightPanelComponent,
  rightPanelEntries,
} from "@harness/ui";
import "./panel-stubs.registration";
import {
  TERMINAL_PANEL_ENTRY,
  TERMINAL_PANEL_ID,
  TERMINAL_PANEL_ORDER,
  TerminalComponent,
} from "./terminal-panel.registration";

vi.mock("@xterm/xterm", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));
vi.mock("@xterm/addon-fit", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));

const STATE = {
  type: "state",
  info: { sessionId: "pty-1", type: "shell", status: { kind: "running", state: "running" } },
  writable: true,
};

function installFetch(handler: (url: string) => Response): void {
  Object.defineProperty(globalThis, "fetch", {
    value: vi.fn(async (input: RequestInfo | URL) => handler(String(input))),
    configurable: true,
    writable: true,
  });
}

function fakeResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function configureTestBed(providers: unknown[]): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideRouter([]), ...(providers as [])],
  });
}

describe("workspace terminal registration", () => {
  it("C1 the terminal card mounts the terminal panel with the emulator", async () => {
    configureTestBed([
      {
        provide: WorkspaceService,
        useValue: {
          activeSessionId: signal<string | null>(null),
          activeWorkspaceId: signal<string | null>(null),
          activeWorkspace: signal<{
            workspaceId: string;
            title: string;
            path: string;
          } | null>(null),
        },
      },
      {
        provide: HarnessPreferencesService,
        useValue: { workspace: signal({ defaultEditor: "" }) },
      },
    ]);
    installFetch((url) => {
      if (url.includes("/close")) return fakeResponse(STATE);
      return fakeResponse({ ...STATE, type: "snapshot", sequence: 0, lines: ["prompt$"] });
    });
    const fixture = TestBed.createComponent(HarnessRightPanelComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const card = el.querySelector(
      '[data-testid="harness-right-panel-card-terminal.panel"]'
    ) as HTMLButtonElement | null;
    expect(card).not.toBeNull();
    card?.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector("ngx-decaf-terminal")).not.toBeNull();
    });
    expect(
      el.querySelector("ngx-decaf-terminal ngx-decaf-terminal-emulator")
    ).not.toBeNull();
    expect(el.querySelector("ngx-decaf-harness-right-panel-stub")).toBeNull();
    expect(el.querySelector('[data-testid="harness-right-panel-stub"]')).toBeNull();
    fixture.destroy();
  });

  it("C2 registers terminal.panel and drops the stub.terminal placeholder", () => {
    const terminalEntries = rightPanelEntries().filter(
      (entry) =>
        entry.id === TERMINAL_PANEL_ID ||
        entry.id === "stub.terminal" ||
        entry.id === "terminal"
    );
    expect(terminalEntries).toHaveLength(1);
    expect(terminalEntries[0]).toMatchObject({
      id: "terminal.panel",
      labelKey: "harness.workspace.rightPanel.terminal.label",
      descriptionKey: "harness.workspace.rightPanel.terminal.description",
      icon: "terminal-2",
      order: 30,
      component: TerminalComponent,
      hostInputs: ["sessionId", "apiBaseUrl", "apiToken"],
    });
    expect(TERMINAL_PANEL_ENTRY.id).toBe(TERMINAL_PANEL_ID);
    expect(TERMINAL_PANEL_ENTRY.order).toBe(TERMINAL_PANEL_ORDER);
    expect(
      rightPanelEntries().some(
        (entry) => entry.id === "stub.terminal" || entry.id === "terminal"
      )
    ).toBe(false);
  });
});
