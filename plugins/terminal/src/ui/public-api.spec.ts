import { describe, expect, it } from "vitest";
import * as entry from "./public-api";
import type {
  TerminalInfo,
  TerminalPinScope,
  TerminalPtyClientOptions,
  TerminalPtyTransport,
  TerminalSettingsData,
  TerminalStreamEvent,
} from "./public-api";

/** Type-only names: the spec typecheck fails when the entry stops exporting one of them. */
type EntryTypes = [
  TerminalInfo,
  TerminalPinScope,
  TerminalPtyClientOptions,
  TerminalPtyTransport,
  TerminalSettingsData,
  TerminalStreamEvent,
];

describe("@decaf-ts/harness-terminal/ui", () => {
  it("exports the component, the transport API, the client and the settings models", () => {
    const typeNames: EntryTypes["length"] = 6;
    expect(typeNames).toBe(6);
    expect(Object.keys(entry).sort()).toEqual([
      "DEFAULT_TERMINAL_SETTINGS",
      "DcfHarnessTerminalPanelService",
      "HarnessTerminalClientError",
      "HarnessTerminalHttpError",
      "TERMINAL_INTERACTION_KINDS",
      "TERMINAL_INTERACTION_STATUSES",
      "TERMINAL_PANEL_HOOKS",
      "TERMINAL_PANEL_ID",
      "TERMINAL_PTY_TRANSPORT",
      "TERMINAL_SETTINGS_PANEL_ID",
      "TerminalComponent",
      "TerminalInteraction",
      "TerminalPtyClient",
      "TerminalSettings",
      "closeTerminal",
      "isTerminalInteractionKind",
      "isTerminalInteractionStatus",
      "provideTerminalPtyTransport",
      "terminalSettingsFromValues",
    ]);
  });
});
