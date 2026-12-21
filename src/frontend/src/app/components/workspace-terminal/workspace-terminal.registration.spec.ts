import { describe, expect, it } from "vitest";
import { rightPanelEntries } from "../../plugins/right-panel.registration";
import "../../components/workspace-panel-stubs/workspace-panel-stubs.registration";
import {
  TERMINAL_PANEL_ENTRY,
  TERMINAL_PANEL_ID,
  TERMINAL_PANEL_ORDER,
  WorkspaceTerminalComponent,
} from "./workspace-terminal.registration";

describe("workspace terminal registration", () => {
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
      component: WorkspaceTerminalComponent,
      hostInputs: ["sessionId", "apiBaseUrl"],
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
