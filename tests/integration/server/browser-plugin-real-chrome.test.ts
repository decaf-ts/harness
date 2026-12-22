import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { HarnessServer } from "../../../src/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import { bootBrowser, browserHome, libService, openStream } from "./browser-plugin-support";
import { postJson, putJson, serverUrl } from "./server-support";

const home = browserHome();

jest.setTimeout(120_000);

const PAGE = `<!doctype html><title>Shop</title><h1>Shop</h1><button onclick="this.textContent='Sold'">Buy</button>
<img alt="pic" width="80" height="60" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAACAkQBADs=">`;

/** Runs only where the discovery finds a browser; it never downloads one. */
describe("harness server integration: real browser", () => {
  let server: HarnessServer;
  let site: Server;
  let base = "";
  let siteUrl = "";
  let found = false;

  beforeAll(async () => {
    site = createServer((_request, response) => {
      response.setHeader("content-type", "text/html");
      response.end(PAGE);
    });
    await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
    siteUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
    server = await bootBrowser({ alias: "browser-real" });
    base = `${serverUrl(server)}/browser`;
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

    const stream = await openStream(`${base}/view/real/stream?sessionId=${sessionId}`);
    try {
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
    const stream = await openStream(`${base}/view/own/stream`);
    try {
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
});
