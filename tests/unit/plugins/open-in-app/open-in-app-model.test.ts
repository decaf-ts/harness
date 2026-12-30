/**
 * @module tests/unit/plugins/open-in-app/open-in-app-model.test
 * @description Pure open-in-app client model proofs (C22).
 */
import {
  formatLaunchFailure,
  kindFallbackIcon,
  orderMenuApps,
  resolveMainTarget,
} from "../../../../plugins/open-in-app/src/ui/helpers/apps";
import type { OpenInApp } from "../../../../plugins/open-in-app/src/shared/contracts.js";
import { describe, test, expect } from "vitest";

const apps: OpenInApp[] = [
  { id: "zed.desktop", name: "Zed", kind: "editor", icon: "/open-in-app/apps/zed.desktop/icon" },
  { id: "kitty.desktop", name: "kitty", kind: "terminal", icon: null },
  { id: "files.desktop", name: "Files", kind: "file-manager", icon: null },
  { id: "acme-editor.desktop", name: "Acme Editor", kind: "editor", icon: null },
  { id: "gnome-terminal.desktop", name: "GNOME Terminal", kind: "terminal", icon: null },
];

describe("open-in-app client model", () => {
  test("C22 main action and menu model cover arbitrary discovered apps", () => {
    expect(orderMenuApps(apps).map((app) => app.id)).toEqual([
      "files.desktop",
      "gnome-terminal.desktop",
      "kitty.desktop",
      "acme-editor.desktop",
      "zed.desktop",
    ]);
    expect(resolveMainTarget(apps, "acme-editor.desktop")?.id).toBe(
      "acme-editor.desktop"
    );
    expect(resolveMainTarget(apps, "zed.desktop")?.id).toBe("zed.desktop");
    expect(resolveMainTarget(apps, null)?.id).toBe("files.desktop");
    expect(resolveMainTarget(apps, "gone.desktop")?.id).toBe("files.desktop");
    expect(
      resolveMainTarget(
        apps.filter((app) => app.kind !== "file-manager"),
        null
      )
    ).toBeNull();
    expect(resolveMainTarget([], "zed.desktop")).toBeNull();
    expect(kindFallbackIcon("file-manager")).toBe("folder-open");
    expect(kindFallbackIcon("terminal")).toBe("terminal");
    expect(kindFallbackIcon("editor")).toBe("code");
    expect(formatLaunchFailure("Acme Editor", "spawn acme ENOENT")).toBe(
      "Failed to launch Acme Editor: spawn acme ENOENT"
    );
    expect(
      formatLaunchFailure(
        "Acme Editor",
        "Failed to launch Acme Editor: spawn acme ENOENT"
      )
    ).toBe("Failed to launch Acme Editor: spawn acme ENOENT");
  });
});
