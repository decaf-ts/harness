/**
 * @module app/pages/workspace/WorkspacePageModel.spec
 * @summary The regions of the application that each routed page fills.
 */
import { getModelUiSlots } from "@decaf-ts/harness-core/ui/slots";
import { describe, expect, it } from "vitest";
import { HomePageModel } from "../home/HomePageModel";
import { SettingsPageModel } from "../settings/SettingsPageModel";
import { WorkspacePageModel } from "./WorkspacePageModel";

describe("regions of the routed pages", () => {
  it.each([
    [HomePageModel, []],
    [SettingsPageModel, []],
    [WorkspacePageModel, ["top", "left", "actions", "footer", "right"]],
  ] as const)("%o", (page, regions) => {
    expect(getModelUiSlots(page).map((entry) => entry.slot)).toEqual(regions);
  });
});
