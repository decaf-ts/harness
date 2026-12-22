import { pendingRightPanelRequest } from "@harness/ui";
import { GIT_PANEL_HOST } from "./git.registration";

describe("git panel registration", () => {
  it("a file tab says its whole path on hover", () => {
    GIT_PANEL_HOST.openFile?.("src/deep/a.ts");
    expect(pendingRightPanelRequest()?.instance).toMatchObject({ title: "a.ts", tooltip: "src/deep/a.ts" });
  });

  it("C26 a diff opens in the lower pane", () => {
    const ref = { kind: "worktree" as const, path: "src/a.ts", staged: false };
    GIT_PANEL_HOST.openDiff?.("w1", ref);
    const first = pendingRightPanelRequest();
    expect(first?.id).toBe("git.diff");
    expect(first?.data).toEqual({ diff: ref, workspaceId: "w1" });
    expect(first?.instance).toMatchObject({ title: "a.ts", tooltip: "src/a.ts", side: "down" });
    GIT_PANEL_HOST.openDiff?.("w1", ref);
    expect(pendingRightPanelRequest()?.instance?.key).toBe(first?.instance?.key);
  });
});
