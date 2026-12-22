import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootBrowser, browserHome } from "./browser-plugin-support";
import { putJson, request, serverUrl } from "./server-support";

const home = browserHome();
const root = join(home, "data");

jest.setTimeout(90_000);

afterAll(() => removeDir(home));

// Kept apart from the other suites: the model services of a process stay bound to its first storage.
describe("harness server integration: browser settings across a restart", () => {
  it("[C4] returns the saved settings after the server restarts", async () => {
    const first = await bootBrowser({ alias: "browser-restart", root });
    try {
      const saved = await putJson(`${serverUrl(first)}/browser/settings`, { settings: { headless: false } });
      expect([saved.status, saved.body.settings.headless]).toEqual([200, false]);
    } finally {
      await first.close();
    }

    const rows = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.parentPath.includes("harness_browser_settings"))
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"));
    expect(rows.some((row) => /"headless":\s*false/.test(row))).toBe(true);

    const second = await bootBrowser({ alias: "browser-restart", root });
    try {
      const { body } = await request(`${serverUrl(second)}/browser/settings`);
      expect(body.settings).toEqual({ ...body.defaults, headless: false });
    } finally {
      await second.close();
    }
  });
});
