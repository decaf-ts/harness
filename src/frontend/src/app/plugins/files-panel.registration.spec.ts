import { describe, expect, it } from "vitest";
import { rightPanelEntries } from "@harness/ui";
import "./panel-stubs.registration";
import {
  FILES_PANEL_ENTRY,
  FILES_PANEL_ID,
  FILES_PANEL_ORDER,
} from "./files-panel.registration";
import { HarnessWorkspaceFilesTab } from "@decaf-ts/harness-files/ui";

describe("workspace files panel registration", () => {
  it("C35 the right panel lists the files plugin instead of its stub", async () => {
    expect(await FILES_PANEL_ENTRY.loadComponent!()).toBe(HarnessWorkspaceFilesTab);
    const filesEntries = rightPanelEntries().filter(
      (entry) => entry.id === FILES_PANEL_ID || entry.id === "stub.files"
    );
    expect(filesEntries).toHaveLength(1);
    expect(filesEntries[0]).toMatchObject({
      id: "files.panel",
      labelKey: "harness.workspace.rightPanel.files.label",
      descriptionKey: "harness.workspace.rightPanel.files.description",
      icon: "folder-open",
      order: 20,
      shortcut: "Mod+P",
    });
    expect(FILES_PANEL_ENTRY.id).toBe(FILES_PANEL_ID);
    expect(FILES_PANEL_ENTRY.order).toBe(FILES_PANEL_ORDER);
    expect(
      rightPanelEntries().some((entry) => entry.id === "stub.files")
    ).toBe(false);
  });
});
