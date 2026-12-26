import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import { bootBrowser, browserHome, libService, openInstall } from "./browser-plugin-support";
import { postJson, request, serverUrl } from "./server-support";
import { afterAll, describe, expect, it, vi } from "vitest";

const home = browserHome();
const wanted = process.env["BROWSER_REAL_INSTALL"] === "1";

vi.setConfig({ testTimeout: 660_000, hookTimeout: 660_000 });

/** Downloads the real build. It needs the network and about 800 MB, so it runs only on request. */
(wanted ? describe : describe.skip)("harness server integration: real browser install", () => {
  let server: HarnessServer;
  afterAll(async () => {
    await server?.close();
    await removeDir(home);
  });

  it("[C50] downloads the portable browser, and the discovery finds it", async () => {
    server = await bootBrowser({ alias: "browser-real-install" });
    const root = serverUrl(server);
    const base = `${root}/browser`;
    const install = await libService("harness-browser-install");
    // This host may have a browser already, and a test never opens the password dialog.
    install.configure({
      ...install.options,
      chrome: { resolve: async () => ({}), invalidate: () => undefined },
      privilege: { run: async () => "declined" },
    });
    expect((await postJson(`${base}/chrome/install`, {})).status).toBe(202);
    const stream = openInstall(root);
    try {
      const deadline = Date.now() + 600_000;
      let state = "";
      while (!["ready", "failed", "idle"].includes(state) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        state = (stream.pieces.at(-1) as any)?.state ?? "";
      }
      expect(state).toBe("ready");
      (await libService("harness-browser-chrome")).invalidate();
      expect((await request(`${base}/chrome/status`)).body).toMatchObject({ chrome: { source: "externals" } });
    } finally {
      stream.close();
    }
  });
});
