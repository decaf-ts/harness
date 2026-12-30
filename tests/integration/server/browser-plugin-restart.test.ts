import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootBrowser, browserHome, libService } from "./browser-plugin-support";
import { putJson, request, serverUrl } from "./server-support";
import { afterAll, describe, expect, it, vi } from "vitest";

const home = browserHome();
const root = join(home, "data");

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

afterAll(() => removeDir(home));

// Kept apart from the other suites: the model services of a process stay bound to its first storage.
describe("harness server integration: browser settings across a restart", () => {
  it("[C4] returns the saved settings and the open tabs after the server restarts", async () => {
    const first = await bootBrowser({ alias: "browser-restart", root });
    try {
      const saved = await putJson(`${serverUrl(first)}/browser/settings`, { settings: { headless: false } });
      expect([saved.status, saved.body.settings.headless]).toEqual([200, false]);
      const times = { openedAt: 1, usedAt: 2, selectedAt: 3 };
      const tab = { id: "kept", sessionId: "s1", url: "https://u:p@site.test/a", title: "A", ...times };
      await (await libService("harness-browser-tabs")).save(tab);
    } finally {
      await first.close();
    }

    const rows = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.parentPath.includes("harness_browser_settings"))
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"));
    expect(rows.some((row) => /"headless":\s*false/.test(row))).toBe(true);

    const second = await bootBrowser({ alias: "browser-restart", root });
    try {
      // Read from the service: a route that outlives a disable is not mounted on a second boot in one
      // process (BUG-23-12-2026-13).
      const settings = await libService("harness-browser-settings");
      expect(await settings.get()).toMatchObject({ headless: false, enabled: true, viewportWidth: 1280 });
      const listed = await request(`${serverUrl(second)}/browser/sessions/s1/tabs`);
      expect(listed.body.tabs).toEqual([
        { id: "kept", url: "https://site.test/a", title: "A", active: true, stopped: true },
      ]);
    } finally {
      await second.close();
    }
  });
});
