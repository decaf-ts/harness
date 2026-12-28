/**
 * @module harness-files/ui/services/tabs.spec
 * @summary The side request of a file tab asks the shell for the room beside the tree.
 */
import { describe, expect, it } from "vitest";
import { rightPanelRequest } from "@decaf-ts/harness-side-panel/ui/shell";
import { FILES_TABS } from "./tabs";

describe("FILES_TABS", () => {
  it("asks the panel for 640 px when a file opens beside the tree, and for none in a tab", () => {
    FILES_TABS.openFile("src/a.ts", true);
    expect(rightPanelRequest()?.instance).toMatchObject({
      key: "src/a.ts",
      side: "right",
      minWidth: 640,
    });
    FILES_TABS.openFile("src/b.ts", false);
    expect(rightPanelRequest()?.instance?.side).toBeUndefined();
    expect(rightPanelRequest()?.instance?.minWidth).toBeUndefined();
  });
});
