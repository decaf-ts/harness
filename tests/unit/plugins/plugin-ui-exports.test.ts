/**
 * @module harness/tests/unit/plugins/plugin-ui-exports.test
 * @summary SAA-3566 (D-P6-F) unit coverage: each first-party plugin's `./ui`
 * entry must export the class the server catalog names as `component`, and that
 * class must carry the expected `@panel` contribution id. This is the contract
 * the client relies on when it resolves a panel from the plugin's served
 * `./ui` module.
 */

import "reflect-metadata";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import { FilesSettings } from "@decaf-ts/harness-files/ui";
import { GenuiSettings } from "@decaf-ts/harness-genui/ui";
import { MemorySettings } from "@decaf-ts/harness-memory/ui";
import { ModlensSettings } from "@decaf-ts/harness-modlens/ui";
import { TerminalSettings } from "@decaf-ts/harness-terminal/ui";
import { WorkflowSettings } from "@decaf-ts/harness-workflow/ui";
import { describe, it, expect } from "vitest";

interface UiExportCase {
  plugin: string;
  className: string;
  ctor: { name: string };
  panelId: string;
  slot?: string;
}

const CASES: UiExportCase[] = [
  {
    plugin: "@decaf-ts/harness-files",
    className: "FilesSettings",
    ctor: FilesSettings,
    panelId: "files.settings",
  },
  {
    plugin: "@decaf-ts/harness-genui",
    className: "GenuiSettings",
    ctor: GenuiSettings,
    panelId: "genui.settings",
    slot: "sidebar.settings",
  },
  {
    plugin: "@decaf-ts/harness-memory",
    className: "MemorySettings",
    ctor: MemorySettings,
    panelId: "memory.settings",
    slot: "sidebar.settings",
  },
  {
    plugin: "@decaf-ts/harness-modlens",
    className: "ModlensSettings",
    ctor: ModlensSettings,
    panelId: "modlens.settings",
    slot: "sidebar.settings",
  },
  {
    plugin: "@decaf-ts/harness-terminal",
    className: "TerminalSettings",
    ctor: TerminalSettings,
    panelId: "terminal.settings",
  },
  {
    plugin: "@decaf-ts/harness-workflow",
    className: "WorkflowSettings",
    ctor: WorkflowSettings,
    panelId: "workflow.settings",
  },
];

describe("first-party plugin ./ui settings exports", () => {
  it.each(CASES)(
    "$plugin ./ui exports $className carrying @panel $panelId",
    ({ className, ctor, panelId, slot = "sidebar" }) => {
      expect(typeof ctor).toBe("function");
      expect(ctor.name).toBe(className);

      const panels = getPluginContributions(
        ctor as unknown as object,
        "panel",
      );
      const match = panels.find((entry) => entry.id === panelId);
      expect(match).toBeDefined();
      expect(match?.id).toBe(panelId);
      expect(match?.slot).toBe(slot);
      expect(match?.component ?? className).toBe(className);
    },
  );
});
