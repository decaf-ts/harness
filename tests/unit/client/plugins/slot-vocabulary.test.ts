import {
  PLUGIN_SLOT_VOCABULARY_VERSION,
  PLUGIN_V1_SLOTS,
  isPluginV1Slot,
  pluginSlotMatches,
  pluginSlotRoot,
} from "../../../../src/client/app/plugins/slot-vocabulary";

describe("client plugin slot vocabulary", () => {
  it("freezes exactly the five v1 root slots", () => {
    expect([...PLUGIN_V1_SLOTS]).toEqual([
      "sidebar",
      "dock",
      "chat-region",
      "pages",
      "desktop.overlay",
    ]);
    expect(PLUGIN_SLOT_VOCABULARY_VERSION).toBe(1);
  });

  it("recognizes only exact v1 roots", () => {
    for (const slot of PLUGIN_V1_SLOTS) {
      expect(isPluginV1Slot(slot)).toBe(true);
    }
    for (const slot of [
      "sidebar.right",
      "sidebar.",
      "chat",
      "desktop",
      "overlay",
      "pages.foo",
      "",
    ]) {
      expect(isPluginV1Slot(slot)).toBe(false);
    }
  });

  it("resolves exact roots and dotted descendants to their v1 root", () => {
    expect(pluginSlotRoot("sidebar")).toBe("sidebar");
    expect(pluginSlotRoot("sidebar.right.pane.tab")).toBe("sidebar");
    expect(pluginSlotRoot("dock.footer")).toBe("dock");
    expect(pluginSlotRoot("chat-region.above")).toBe("chat-region");
    expect(pluginSlotRoot("pages.settings.sidebar")).toBe("pages");
    expect(pluginSlotRoot("desktop.overlay.pet")).toBe("desktop.overlay");
  });

  it("never resolves an unknown root", () => {
    for (const slot of [
      "sidebarx",
      "sidebarx.right",
      "dockyard",
      "chat-regionx",
      "pagesx",
      "desktop.overlays",
      "desktop",
      "overlay",
      "",
    ]) {
      expect(pluginSlotRoot(slot)).toBeUndefined();
    }
  });

  it("matches an outlet to itself and its dotted descendants only", () => {
    expect(pluginSlotMatches("sidebar", "sidebar")).toBe(true);
    expect(pluginSlotMatches("sidebar.right", "sidebar")).toBe(true);
    expect(pluginSlotMatches("sidebar.right.pane", "sidebar")).toBe(true);

    expect(pluginSlotMatches("desktop.overlay", "desktop.overlay")).toBe(true);
    expect(pluginSlotMatches("desktop.overlay.pet", "desktop.overlay")).toBe(
      true,
    );

    // Prefix-but-not-dotted and sibling roots never match.
    expect(pluginSlotMatches("sidebarx", "sidebar")).toBe(false);
    expect(pluginSlotMatches("sidebarx.right", "sidebar")).toBe(false);
    expect(pluginSlotMatches("dock", "sidebar")).toBe(false);
    expect(pluginSlotMatches("desktop", "desktop.overlay")).toBe(false);
    expect(pluginSlotMatches("desktop.overlays", "desktop.overlay")).toBe(false);
  });

  it("does not let a descendant outlet mount a parent or sibling root", () => {
    // An outlet scoped to `sidebar.right` must not capture plain `sidebar`.
    expect(pluginSlotMatches("sidebar", "sidebar.right")).toBe(false);
    expect(pluginSlotMatches("sidebar.left", "sidebar.right")).toBe(false);
  });
});
