import { describe, expect, it, vi } from "vitest";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { WorkspaceService } from "@harness/ui";
import {
  HarnessPreferencesService,
  DcfHarnessRightPanelStateService,
  HarnessRightPanelComponent,
  rightPanelEntries,
} from "@harness/ui";
import "./panel-stubs.registration";
import {
  TERMINAL_PANEL_ENTRY,
  TERMINAL_PANEL_ID,
  TERMINAL_PANEL_ORDER,
} from "./terminal-panel.registration";
import { TerminalComponent } from "@decaf-ts/harness-terminal/ui";

vi.mock("@xterm/xterm", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));
vi.mock("@xterm/addon-fit", async () => await import("../../../../../plugins/terminal/src/ui/testing/xterm.stub"));

function installFetch(): void {
  Object.defineProperty(globalThis, "fetch", {
    value: vi.fn(() => new Promise<Response>(() => undefined)),
    configurable: true,
    writable: true,
  });
}

function configureTestBed(providers: unknown[]): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideRouter([]), ...(providers as [])],
  });
}

describe("workspace terminal registration", () => {
  it("C1 the terminal card mounts the terminal panel", async () => {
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
    installFetch();
    const fixture = TestBed.createComponent(HarnessRightPanelComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // The panel shows its launcher once the person opens it.
    const store = TestBed.inject(DcfHarnessRightPanelStateService);
    store.patch(store.key(), { open: true });
    TestBed.tick();
    fixture.detectChanges();
    const card = el.querySelector(
      '[data-testid="harness-right-panel-card-terminal.panel"]'
    ) as HTMLButtonElement | null;
    expect(card).not.toBeNull();
    card?.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector("ngx-decaf-terminal")).not.toBeNull();
    }, 15_000);
    expect(el.querySelector("ngx-decaf-harness-right-panel-stub")).toBeNull();
    expect(el.querySelector('[data-testid="harness-right-panel-stub"]')).toBeNull();
    fixture.destroy();
  });

  it("C2 registers terminal.panel and drops the stub.terminal placeholder", async () => {
    expect(await TERMINAL_PANEL_ENTRY.loadComponent!()).toBe(TerminalComponent);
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
      hostInputs: [
        "sessionId",
        "workspaceId",
        "apiBaseUrl",
        "apiToken",
        "savedState",
        "saveState",
        "instanceKey",
      ],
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
