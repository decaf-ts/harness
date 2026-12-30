/**
 * @module app/pages/workspace/WorkspacePage.spec
 * @summary The regions of the application that each routed page fills.
 */
import { getModelUiSlots } from "@decaf-ts/harness-core/ui/slots";
import { describe, expect, it } from "vitest";
import { HomePage } from "../home/HomePage";
import { SettingsPage } from "../settings/SettingsPage";
import { WorkspacePage } from "./WorkspacePage";

describe("regions of the routed pages", () => {
  it.each([
    [HomePage, []],
    [SettingsPage, []],
    [WorkspacePage, ["top", "left", "actions", "footer", "right"]],
  ] as const)("%o", (page, regions) => {
    expect(getModelUiSlots(page).map((entry) => entry.slot)).toEqual(regions);
  });
});
