/**
 * @module tests/unit/frontend/harness-ui/sessions-list-host-layout.test
 * @description Guards the flex chain that lets the workspace sessions list scroll inside the
 * bounded sidebar instead of overflowing under the main navigation.
 * @summary The sidebar root caps its height (`max-h-[calc(100dvh_-_25rem)]` in
 * `harnessWorkspaceSidebarTheme.root`), and the sessions list scrolls in its own
 * `overflow-y-auto` container. A block-level host element between them defaults to
 * `min-height: auto` and refuses to shrink below its content, so the list never scrolls and
 * the rows paint over the navigation. The host must be a shrinkable column flex container.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
const SCSS = readFileSync(
  resolve(
    ROOT,
    "plugins/workspaces/src/ui/components/harness-workspace-sessions-list/harness-workspace-sessions-list.component.scss"
  ),
  "utf8"
);

function hostRule(source: string): string {
  const match = /:host\s*\{([^}]*)\}/.exec(source);
  return match ? match[1] : "";
}

describe("workspace sessions list host layout", () => {
  it("declares a shrinkable column flex host so the bounded sidebar can cap it", () => {
    const rule = hostRule(SCSS);
    expect(rule).toMatch(/display\s*:\s*flex/);
    expect(rule).toMatch(/flex-direction\s*:\s*column/);
    expect(rule).toMatch(/min-height\s*:\s*0/);
  });
});
