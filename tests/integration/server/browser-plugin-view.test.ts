import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootBrowser,
  browserHome,
  libService,
  openView,
  pretendHost,
  type ItemReader,
} from "./browser-plugin-support";
import { boundPort, postJson, request, serverUrl } from "./server-support";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { CONNECTION_TYPE } from "../../../src/shared/updates";
import {
  BROWSER_INSTALL_UPDATES,
  BROWSER_VIEW_UPDATES,
} from "../../../plugins/browser/src/shared/constants";
import { browserViewId } from "../../../plugins/browser/src/shared/view-source";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const home = browserHome();

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

/** A manager whose pages are pretended: enough of a browser for the transport to be exercised. */
function pretendedManager() {
  let counter = 0;
  const createSession = () => {
    const handlers = new Map<string, ((payload: unknown) => void)[]>();
    return {
      on: (event: string, handler: (payload: unknown) => void) =>
        handlers.set(event, [...(handlers.get(event) ?? []), handler]),
      off: () => undefined,
      detach: async () => undefined,
      send: async (method: string) => {
        if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "main" } } };
        if (method === "Page.captureScreenshot") return { data: "/9j/still" };
        if (method === "Page.getNavigationHistory") return { currentIndex: 0, entries: [{}] };
        return {};
      },
    };
  };
  const tabs = new Map<string, any>();
  return {
    newTab: async () => {
      let url = "about:blank";
      const id = `tab${counter++}`;
      const page = {
        url: () => url,
        title: async () => "Pretended page",
        goto: async (next: string) => void (url = next),
        mainFrame: () => page,
        on: () => undefined,
        off: () => undefined,
      };
      const tab = { id, page, cdpSession: createSession() };
      tabs.set(id, tab);
      return tab;
    },
    closeTab: async (id: string) => void tabs.delete(id),
    cleanup: async () => tabs.clear(),
  };
}

describe("harness server integration: browser views", () => {
  let server: HarnessServer;
  let base = "";
  let root = "";
  let upgrades = 0;

  beforeAll(async () => {
    server = await bootBrowser({ alias: "browser-views" });
    root = serverUrl(server);
    base = `${root}/browser/view`;
    server.app.getHttpServer().on("upgrade", (incoming: { url?: string }) => {
      if (incoming.url?.startsWith("/updates")) upgrades += 1;
    });
    await pretendHost(join(home, "externals"), ["/usr/bin/google-chrome"]);
    const views = await libService("harness-browser-views");
    views.registry.options.createManager = pretendedManager;
  });
  afterAll(async () => {
    await server?.close();
    await removeDir(home);
  });

  const open = (viewId: string, url = "http://127.0.0.1:9/") =>
    postJson(`${base}/${viewId}/open`, { t: "open", url, w: 800, h: 600, dpr: 1 });

  it("[C29] streams the events of a view, registered before its first command", async () => {
    const view = openView(root, "v1");
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const answer = await open("v1");
      expect([answer.status, answer.body]).toEqual([200, { ok: true }]);
      expect(await view.until("state")).toMatchObject({
        t: "state",
        title: "Pretended page",
        loading: false,
        canBack: false,
      });
      expect(await view.until("tabs")).toEqual({ t: "tabs", tabs: [] });
      expect(await view.until("frame")).toEqual({ t: "frame", seq: 1, w: 800, h: 600, jpeg: "/9j/still" });
      expect(view.pieces.every((piece: any) => typeof piece.t === "string")).toBe(true);
    } finally {
      view.close();
    }
  });

  it("[C34] answers 404 without a view and 422 on a malformed body", async () => {
    expect((await postJson(`${base}/nobody/back`, { t: "back" })).status).toBe(404);
    const view = openView(root, "a");
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect((await postJson(`${base}/a/open`, { t: "open" })).status).toBe(422);
      expect((await postJson(`${base}/a/explode`, { t: "explode" })).status).toBe(422);
    } finally {
      view.close();
    }
  });

  it("[C47] keeps the harness itself out of reach of a view, at the open, in the first command and after it returns", async () => {
    const harness = `http://localhost:${boundPort(server)}/browser/settings`;
    const harnessClosed = (reader: ItemReader): Promise<any> =>
      reader.until("error", (piece: any) => piece?.message === "harness");

    const view = openView(root, "v2");
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await open("v2");
      const { status, body } = await postJson(`${base}/v2/nav`, { t: "nav", url: harness });
      expect([status, body.reason]).toEqual([423, "harness"]);
      expect(await harnessClosed(view)).toMatchObject({ code: "url-blocked", message: "harness" });
    } finally {
      view.close();
    }

    // The very first command of a view is held to the same rule, with no page opened yet.
    const first = openView(root, "v3");
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const nav = await postJson(`${base}/v3/nav`, { t: "nav", url: harness });
      expect([nav.status, nav.body.reason]).toEqual([423, "harness"]);
    } finally {
      first.close();
    }

    // Opening straight at the harness address is refused too.
    const opening = openView(root, "v4");
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const answer = await postJson(`${base}/v4/open`, {
        t: "open",
        url: harness,
        w: 800,
        h: 600,
        dpr: 1,
      });
      expect([answer.status, answer.body.reason]).toEqual([423, "harness"]);
    } finally {
      opening.close();
    }

    // After its viewer returns, the port comes from the new command again.
    const before = openView(root, "v5");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await open("v5")).status).toBe(200);
    before.close();
    const back = openView(root, "v5");
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const { status, body } = await postJson(`${base}/v5/nav`, { t: "nav", url: harness });
      expect([status, body.reason]).toEqual([423, "harness"]);
    } finally {
      back.close();
    }
  });

  it("C52 the old stream route is gone, and one WebSocket carries the view and install items of a tab", async () => {
    expect((await request(`${root}/browser/view/v1/stream`)).status).toBe(404);
    const before = upgrades;
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.WEBSOCKET, { baseUrl: root });
    const got: string[] = [];
    const stopView = adapter.item(BROWSER_VIEW_UPDATES, browserViewId("multi"), (piece) => {
      if (piece !== undefined) got.push("view");
    });
    const stopInstall = adapter.item(BROWSER_INSTALL_UPDATES, "all", (piece) => {
      if (piece !== undefined) got.push("install");
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(got).toContain("install");
      expect((await open("multi")).status).toBe(200);
      for (let step = 0; step < 200 && !got.includes("view"); step += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(got).toContain("view");
      expect(upgrades - before).toBe(1);
    } finally {
      stopView();
      stopInstall();
    }
  });
});
