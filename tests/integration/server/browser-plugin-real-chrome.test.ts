import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import { bootBrowser, browserHome, libService, openView } from "./browser-plugin-support";
import { postJson, putJson, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const home = browserHome();

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const PAGE = `<!doctype html><title>Shop</title><h1>Shop</h1><button onclick="this.textContent='Sold'">Buy</button>
<img alt="pic" width="80" height="60" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAACAkQBADs=">`;

/** Every way a page opens a window: a script, a link, a form, and the ones the base element targets. */
const WINDOWS = `<!doctype html><base target="_blank"><title>Windows</title>
<form id="get" action="/form"><input name="q" value="1"></form><form id="post" method="post" action="/posted"></form>
<a id="link" href="/link">link</a><a id="ctrl" href="/ctrl">ctrl</a><iframe srcdoc="<a id=in target=_blank href='/inner'>x</a>"></iframe>`;

/** Runs only where the discovery finds a browser; it never downloads one. */
describe("harness server integration: real browser", () => {
  let server: HarnessServer;
  let site: Server;
  let base = "";
  let root = "";
  let siteUrl = "";
  let found = false;
  const requests: string[] = [];

  beforeAll(async () => {
    site = createServer((request, response) => {
      requests.push(String(request.url));
      response.setHeader("content-type", "text/html");
      response.end(request.url === "/windows" ? WINDOWS : PAGE);
    });
    await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
    siteUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
    server = await bootBrowser({ alias: "browser-real" });
    base = `${serverUrl(server)}/browser`;
    root = serverUrl(server);
    // A container without user namespaces cannot run the Chromium sandbox; the page is our own.
    await putJson(`${base}/settings`, { settings: { approvalMode: "off", noSandbox: Boolean(process.env.CI) } });
    const status = await (await fetch(`${base}/chrome/status`)).json();
    found = status.state === "ready";
    if (!found) process.stdout.write("No browser on this host: the real browser checks are skipped\n");
  });
  afterAll(async () => {
    await server?.close();
    await new Promise((resolve) => site.close(resolve));
    await removeDir(home);
  });

  it("[C16] observes and drives a page, and shows it to a viewer", async () => {
    if (!found) return;
    const tools = await libService("harness-tools");
    const sessions = await libService("harness-sessions");
    const { sessionId } = await sessions.createSession({});
    const run = async (name: string, args: object) => {
      const [result] = await tools.execute(sessionId, [{ id: `${name}-${Date.now()}`, name, args }]);
      expect([name, result.isError ?? false, result.isError ? result.content : ""]).toEqual([name, false, ""]);
      return result;
    };
    const started = await run("browser_start", { url: siteUrl });
    const { observation } = started.meta.browserContext;
    expect(observation).toMatchObject({ version: 1, mode: "full", url: siteUrl, title: "Shop" });
    expect(observation.domId).toMatch(/^dom\d+$/);
    expect(observation.output).toMatch(/\[view:[a-j]+\]<img/);
    const [, button] = /\[(\d+)\]<button/.exec(observation.output)!;

    const stream = openView(root, "real", sessionId);
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const open = { t: "open", url: "", w: 640, h: 480, dpr: 1 };
      expect((await postJson(`${base}/view/real/open`, open)).status).toBe(200);
      expect(await stream.until("state")).toMatchObject({ url: siteUrl, title: "Shop" });
      const frame = await stream.until("frame");
      expect(Buffer.from(frame["jpeg"], "base64").subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));

      const clicked = await run("browser_click", { elementIndex: Number(button), expectText: "Sold" });
      expect(clicked.meta.browserContext.observation.output).toContain("Sold");
      expect(await stream.until("agent", (event) => event["busy"] === false)).toBeDefined();
    } finally {
      stream.close();
    }
    const recalled = await run("browser_recall", {});
    expect(recalled.content).toContain(siteUrl);
  });

  it("[C30] opens a page of its own for a viewer without a session", async () => {
    if (!found) return;
    const stream = openView(root, "own");
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const open = { t: "open", url: siteUrl.replace("127.0.0.1", "localhost"), w: 640, h: 480, dpr: 1 };
      expect((await postJson(`${base}/view/own/open`, open)).status).toBe(200);
      expect(await stream.until("state", (event) => event["title"] === "Shop")).toMatchObject({
        canBack: expect.any(Boolean),
      });
      expect(await stream.until("frame", (event) => event["w"] === 640)).toMatchObject({ h: 480 });
      const harness = { t: "nav", url: `${base}/settings` };
      expect((await postJson(`${base}/view/own/nav`, harness)).status).toBe(423);
    } finally {
      stream.close();
    }
  });

  it("[C43] sends no request for a window before the URL policy, and closes the browser with the view", async () => {
    if (!found) return;
    const views = await libService("harness-browser-views");
    // The page of the previous test still waits for its viewer.
    for (const { viewId } of views.snapshot()) await views.close(viewId);
    // The site stands for the harness: an address no view may reach.
    const refused = openView(root, "windows");
    const options = (views.registry as unknown as { options: { harnessPort?: () => number | undefined } }).options;
    const serverPort = options.harnessPort;
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const open = { t: "open", url: `${siteUrl}windows`, w: 640, h: 480, dpr: 1 };
      expect((await postJson(`${base}/view/windows/open`, open)).status).toBe(200);
      await refused.until("state", (event) => event["title"] === "Windows");
      const entry = views.registry.entries.get("windows");
      const { manager } = views.registry;
      options.harnessPort = () => Number(new URL(siteUrl).port);
      const { page } = entry.view.tab;
      const ways: [string, string][] = [
        ["form", "document.getElementById('get').submit()"],
        ["posted", "document.getElementById('post').submit()"],
        ["link", "document.getElementById('link').click()"],
        [
          "ctrl",
          "document.getElementById('ctrl').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))",
        ],
        ["inner", "document.querySelector('iframe').contentDocument.getElementById('in').click()"],
      ];
      for (const [name, script] of ways) {
        // A refused navigation leaves an error page: each way starts from the page again.
        options.harnessPort = () => undefined;
        await page.goto(`${siteUrl}windows`, { waitUntil: "domcontentloaded" });
        options.harnessPort = () => Number(new URL(siteUrl).port);
        requests.length = 0;
        const errors = refused.pieces.filter((event: any) => event.t === "error").length;
        await page.page.evaluate(script);
        await new Promise((resolve) => setTimeout(resolve, 700));
        // A link inside a frame stays in its frame, which the policy does not cover.
        const reached = requests.filter((url) => !url.includes("favicon") && url !== "/inner");
        expect([name, reached, manager.listTabs().length]).toEqual([name, [], 1]);
        if (name !== "inner") {
          expect([name, refused.pieces.filter((event: any) => event.t === "error").length > errors]).toEqual([
            name,
            true,
          ]);
        }
      }
      await views.close("windows");
      expect([manager.isStarted(), views.registry.manager]).toEqual([false, undefined]);
    } finally {
      options.harnessPort = serverPort;
      refused.close();
    }
  });
});
