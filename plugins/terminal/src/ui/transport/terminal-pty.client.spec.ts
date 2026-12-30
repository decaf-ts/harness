import { describe, expect, it } from "vitest";
import { terminalSettingsFromValues } from "./terminal-pty.client";

describe("settings form patch", () => {
  it("sends only what the user changed, the plugin switch included", () => {
    const loaded = { enabled: true, fontSize: 12, shell: "", agentTools: false, approvalEnabled: true };
    expect(
      terminalSettingsFromValues(
        { enabled: "false", fontSize: "12", shell: "", agentTools: "false", approvalEnabled: true },
        loaded
      )
    ).toEqual({ enabled: false });
  });
});
