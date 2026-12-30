/**
 * @module harness/tests/unit/structure/settings-manifests.test
 * @description `decaf.plugin.settings` of package.json repeats the `@panel` of the settings model: the server
 * reads it while the plugin is off.
 */
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import { GenuiSettings } from "../../../plugins/gen-ui/src/shared/models/GenuiSettings";
import { MemorySettings } from "../../../plugins/memory/src/shared/models/MemorySettings";
import { ModlensSettings } from "../../../plugins/modlens/src/shared/models/ModlensSettings";
import { SidePanelSettings } from "../../../plugins/side-panel/src/shared/models/SidePanelSettings";
import { WorkflowPreferences } from "../../../plugins/workflow/src/shared/models/WorkflowPreferences";
import { describe, it, expect } from "vitest";

describe("settings declared in package.json", () => {
  it.each([
    ["gen-ui", GenuiSettings],
    ["memory", MemorySettings],
    ["modlens", ModlensSettings],
    ["side-panel", SidePanelSettings],
    ["workflow", WorkflowPreferences],
  ])("%s repeats the @panel of its model", (folder, model) => {
    const { decaf } = JSON.parse(readFileSync(join(process.cwd(), "plugins", folder, "package.json"), "utf8"));
    const panel = getPluginContributions(model, "panel")[0] as any;
    const { id, title, description, order } = panel;
    expect(decaf.plugin.settings).toEqual({ id, title, description, order });
    expect(decaf.plugin.capabilities).toContain("panels");
  });
});
