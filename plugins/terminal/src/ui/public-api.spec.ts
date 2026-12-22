import { describe, expect, it } from "vitest";
import * as entry from "./public-api";
import type {
  TerminalPtyAckFrame,
  TerminalPtyClientOptions,
  TerminalPtyInfo,
  TerminalPtyOutputFrame,
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
  TerminalPtyStatus,
  TerminalPtyTransport,
} from "./public-api";

/** Type-only names: the spec typecheck fails when the entry stops exporting one of them. */
type EntryTypes = [
  TerminalPtyAckFrame,
  TerminalPtyClientOptions,
  TerminalPtyInfo,
  TerminalPtyOutputFrame,
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
  TerminalPtyStatus,
  TerminalPtyTransport,
];

describe("@decaf-ts/harness-terminal/ui", () => {
  it("exports the component, the transport API, the client and the settings models", () => {
    const typeNames: EntryTypes["length"] = 8;
    expect(typeNames).toBe(8);
    expect(Object.keys(entry).sort()).toEqual([
      "HarnessTerminalClientError",
      "HarnessTerminalHttpError",
      "TERMINAL_INTERACTION_KINDS",
      "TERMINAL_INTERACTION_STATUSES",
      "TERMINAL_PTY_TRANSPORT",
      "TERMINAL_SETTINGS_PANEL_ID",
      "TerminalComponent",
      "TerminalInteraction",
      "TerminalPtyClient",
      "TerminalSettings",
      "isTerminalInteractionKind",
      "isTerminalInteractionStatus",
      "provideTerminalPtyTransport",
    ]);
  });
});
